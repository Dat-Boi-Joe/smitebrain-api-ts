/**
 * Automatic retry and aborting. Waits are recorded instead of waited for: the
 * tests replace `setTimeout` and answer through a fake `fetch`, except where
 * the point is a real connection.
 */
import { createServer } from "node:net";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { type RetryPolicy, SmiteBrainClient } from "../src/index.js";
import { fixture, fixtureBytes, PROBLEM_JSON, rejection, serve } from "./support.js";

const RATE_LIMITED = JSON.stringify({
  title: "Rate limit reached",
  code: "rate_limited",
  detail: "Too many requests.",
  retryable: true,
});
const STATS_PENDING = JSON.stringify({
  title: "Stats are not ready",
  code: "stats_pending",
  retryable: true,
});
const INTERNAL = JSON.stringify({ title: "Internal error", code: "internal", retryable: false });
const ICON_URL = "https://api.smitebrain.com/v1/media/gods/icons/achilles.png";
const ETAG = '"3bdea5f0eae64e87867a420489e670e69fe9e29147341e6d944395862b86d1b2"';

type Answer = Response | Error;
const answer = (status: number, body: string | null = null, headers = {}) =>
  new Response(body, { status, headers: { "content-type": PROBLEM_JSON, ...headers } });
const rateLimited = (seconds: string) => answer(429, RATE_LIMITED, { "retry-after": seconds });
const manifest = () => answer(200, fixture("manifest"));
const dropped = () => new TypeError("fetch failed", { cause: new Error("other side closed") });

/** A client whose requests get `answers` in turn, the last one again and again. */
function clientFor(retry: RetryPolicy | undefined, ...answers: (() => Answer)[]) {
  const sent: { url: string; headers: Headers }[] = [];
  const client = new SmiteBrainClient({
    retry,
    fetch: async (url, init) => {
      const next = answers[Math.min(sent.length, answers.length - 1)]?.();
      sent.push({ url, headers: new Headers(init.headers) });
      if (next instanceof Response) return next;
      throw next;
    },
  });
  return { client, sent };
}

describe("waiting", () => {
  const waits: number[] = [];
  beforeEach(() => {
    waits.length = 0;
    vi.stubGlobal("setTimeout", (callback: () => void, ms: number) => {
      waits.push(ms);
      return setImmediate(callback);
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test("is off by default", async () => {
    const { client, sent } = clientFor(undefined, () => rateLimited("2"), manifest);
    await expect(client.manifest()).rejects.toMatchObject({
      code: "rate_limited",
      retryAfterMs: 2000,
    });
    expect(sent).toHaveLength(1);
    expect(waits).toEqual([]);
  });

  test("takes exactly as long as Retry-After asks", async () => {
    const { client, sent } = clientFor({ maxAttempts: 3 }, () => rateLimited("2"), manifest);
    expect((await client.manifest()).data.currentPatch).toBe("ob50");
    expect(sent).toHaveLength(2);
    expect(waits).toEqual([2000]);
  });

  test("ends with the last error once the attempts run out", async () => {
    const { client, sent } = clientFor({ maxAttempts: 3 }, () => rateLimited("1"));
    await expect(client.manifest()).rejects.toMatchObject({
      status: 429,
      detail: "Too many requests.",
    });
    expect(sent).toHaveLength(3);
    expect(waits).toEqual([1000, 1000]);
  });

  test("backs off from 500 ms, doubling, without Retry-After", async () => {
    const { client } = clientFor({ maxAttempts: 4 }, () => answer(503, STATS_PENDING));
    await expect(client.manifest()).rejects.toMatchObject({ code: "stats_pending" });
    expect(waits).toEqual([500, 1000, 2000]);
  });

  test("shortens a backoff to the longest wait, 60 seconds by default", async () => {
    const custom = clientFor({ maxAttempts: 4, backoffMs: 1000, maxWaitMs: 1500 }, () =>
      answer(503),
    );
    await rejection(custom.client.manifest());
    expect(waits.splice(0)).toEqual([1000, 1500, 1500]);
    const standard = clientFor({ maxAttempts: 3, backoffMs: 50_000 }, () => answer(503));
    await rejection(standard.client.manifest());
    expect(waits).toEqual([50_000, 60_000]);
  });

  test("gives up on a Retry-After longer than the longest wait, but not on one as long", async () => {
    const longer = clientFor({ maxAttempts: 3 }, () => rateLimited("61"), manifest);
    await expect(longer.client.manifest()).rejects.toMatchObject({ retryAfterMs: 61_000 });
    expect(longer.sent).toHaveLength(1);
    const equal = clientFor({ maxAttempts: 3 }, () => rateLimited("60"), manifest);
    await equal.client.manifest();
    expect(waits).toEqual([60_000]);
  });

  test("splits a wait longer than setTimeout can take", async () => {
    const month = 30 * 24 * 60 * 60;
    const { client } = clientFor(
      { maxAttempts: 2, maxWaitMs: month * 1000 },
      () => rateLimited(String(month)),
      manifest,
    );
    await client.manifest();
    expect(waits).toEqual([2 ** 31 - 1, month * 1000 - (2 ** 31 - 1)]);
  });

  test.each([0, 1])("a policy of %i attempts sends one request", async (maxAttempts) => {
    const { client, sent } = clientFor({ maxAttempts }, () => rateLimited("1"), manifest);
    await rejection(client.manifest());
    expect(sent).toHaveLength(1);
  });

  test.each<[string, () => Answer]>([
    ["a gateway page", () => answer(502, "<html>Bad gateway</html>")],
    ["a 429 without a problem body", () => answer(429, "error code: 1015")],
    ["a 429 that is not flagged retryable", () => answer(429, '{"code":"rate_limited"}')],
    ["a dropped connection", dropped],
    ["a timeout", () => new DOMException("timed out", "TimeoutError")],
  ])("%s is retried", async (_, failure) => {
    const { client, sent } = clientFor({ maxAttempts: 2 }, failure, manifest);
    await client.manifest();
    expect(sent).toHaveLength(2);
  });

  test.each<[string, () => Answer, object]>([
    ["not found", () => answer(404, fixture("error.not-found")), { code: "not_found" }],
    [
      "an invalid parameter",
      () => answer(400, fixture("error.invalid-parameter")),
      { code: "invalid_parameter" },
    ],
    [
      "an expired pin",
      () => answer(410, fixture("error.release-expired")),
      { code: "release_expired" },
    ],
    ["an internal error", () => answer(500, INTERNAL), { code: "internal" }],
    ["a 503 flagged not retryable", () => answer(503, INTERNAL), { status: 503 }],
    ["a bare 500", () => answer(500, "oops"), { status: 500 }],
    ["a body that is not JSON", () => answer(200, "<html>"), { kind: "decode" }],
    ["a body of the wrong shape", () => answer(200, "{}"), { kind: "decode" }],
    ["an abort inside fetch", () => new DOMException("stopped", "AbortError"), { kind: "abort" }],
  ])("%s is not retried", async (_, failure, expected) => {
    const { client, sent } = clientFor({ maxAttempts: 5 }, failure);
    await expect(client.manifest()).rejects.toMatchObject(expected);
    expect(sent).toHaveLength(1);
    expect(waits).toEqual([]);
  });

  test("an unusable URL is not retried", async () => {
    const { client, sent } = clientFor({ maxAttempts: 3 }, manifest);
    await expect(client.media("/v1/media/x.png")).rejects.toMatchObject({
      reason: "invalid-request",
    });
    expect(sent).toEqual([]);
    expect(waits).toEqual([]);
  });

  test("a conditional call keeps its ETag", async () => {
    const { client, sent } = clientFor(
      { maxAttempts: 2 },
      () => rateLimited("1"),
      () => answer(304, null, { etag: ETAG }),
    );
    expect(await client.manifest({ ifNoneMatch: ETAG })).toMatchObject({
      modified: false,
      etag: ETAG,
    });
    expect(sent.map((request) => request.headers.get("if-none-match"))).toEqual([ETAG, ETAG]);
  });

  test("media and the API catalogue are retried too", async () => {
    const icon = fixtureBytes("media-icon.synthetic.png");
    const media = clientFor(
      { maxAttempts: 2 },
      () => rateLimited("2"),
      () => new Response(new Uint8Array(icon)),
    );
    expect(Buffer.from((await media.client.media(ICON_URL)).bytes).equals(icon)).toBe(true);
    expect(media.sent.map((request) => request.url)).toEqual([ICON_URL, ICON_URL]);
    const catalog = clientFor(
      { maxAttempts: 2 },
      () => answer(503),
      () => answer(200, fixture("api-catalog")),
    );
    await catalog.client.apiCatalog();
    expect(waits).toEqual([2000, 500]);
  });

  test.each([429, 503])("a feedback report is sent once, even after a %i", async (status) => {
    const { client, sent } = clientFor({ maxAttempts: 5 }, () =>
      answer(status, RATE_LIMITED, { "retry-after": "0" }),
    );
    await expect(client.feedback({ category: "other", summary: "hello" })).rejects.toMatchObject({
      status,
    });
    expect(sent).toHaveLength(1);
  });

  test("a feedback report is sent once over a dropped connection", async () => {
    const { client, sent } = clientFor({ maxAttempts: 5 }, dropped);
    await expect(client.feedback({ category: "other", summary: "hello" })).rejects.toMatchObject({
      kind: "transport",
    });
    expect(sent).toHaveLength(1);
  });
});

test.each([
  { maxAttempts: -1 },
  { maxAttempts: 1.5 },
  { maxAttempts: 2, backoffMs: Number.NaN },
  { maxAttempts: 2, maxWaitMs: -1 },
])("a policy that makes no sense is refused: %j", (retry) => {
  expect(() => new SmiteBrainClient({ retry })).toThrow(RangeError);
});

describe("over real connections", () => {
  test("a dropped connection is retried up to the maximum", async () => {
    let connections = 0;
    const listener = createServer((socket) => {
      connections++;
      socket.destroy();
    });
    await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
    const address = listener.address();
    const client = new SmiteBrainClient({
      baseUrl: `http://127.0.0.1:${typeof address === "object" ? address?.port : 0}`,
      retry: { maxAttempts: 3, backoffMs: 1 },
    });
    await expect(client.manifest()).rejects.toMatchObject({
      kind: "transport",
      reason: "connection",
    });
    listener.close();
    expect(connections).toBe(3);
  });

  test("a body that breaks off is retried", async () => {
    const server = await serve((_, response) => {
      if (server.received.length > 1) return { body: fixture("manifest") };
      response.writeHead(200, { "content-length": "5000" });
      response.write('{"data":');
      setImmediate(() => response.destroy());
      return undefined;
    });
    await server.client({ retry: { maxAttempts: 2, backoffMs: 1 } }).manifest();
    expect(server.received).toHaveLength(2);
  });

  test("a redirect loop is not retried", async () => {
    let first = 0;
    const server = await serve((request) => {
      if (request.url === "/v1") first++;
      return { status: 302, headers: { location: "/loop" } };
    });
    await expect(
      server.client({ retry: { maxAttempts: 3, backoffMs: 1 } }).manifest(),
    ).rejects.toMatchObject({ reason: "redirect" });
    expect(first).toBe(1);
  });

  /** The wrapper the README suggests for a timeout per attempt. */
  test("a custom fetch can time out one attempt, which is then retried", async () => {
    const server = await serve(() =>
      server.received.length > 1 ? { body: fixture("manifest") } : undefined,
    );
    const client = server.client({
      retry: { maxAttempts: 2, backoffMs: 1 },
      fetch: (url, init) => {
        const timeout = AbortSignal.timeout(100);
        return fetch(url, {
          ...init,
          signal: init.signal ? AbortSignal.any([init.signal, timeout]) : timeout,
        });
      },
    });
    await client.manifest({ signal: new AbortController().signal });
    expect(server.received).toHaveLength(2);
  });
});

describe("aborting", () => {
  const retry = { maxAttempts: 5, backoffMs: 60_000 };

  test("before the call sends nothing", async () => {
    const { client, sent } = clientFor(retry, manifest);
    const reason = new Error("not needed");
    const error = await rejection(client.manifest({ signal: AbortSignal.abort(reason) }));
    expect(error).toMatchObject({ name: "AbortError", kind: "abort", cause: reason });
    expect(sent).toEqual([]);
  });

  test("while the server is thinking ends the call, without a retry", async () => {
    const controller = new AbortController();
    const server = await serve(() => {
      controller.abort();
      return undefined;
    });
    for (const call of [
      () => server.client({ retry }).manifest({ signal: controller.signal }),
      () => server.client({ retry }).gods({ signal: controller.signal, ifNoneMatch: ETAG }),
    ]) {
      await expect(call()).rejects.toMatchObject({ kind: "abort" });
    }
    expect(server.received).toHaveLength(1);
  });

  test.each([200, 404])("while the body of a %i is read is an abort", async (status) => {
    const controller = new AbortController();
    const server = await serve((_, response) => {
      response.writeHead(status, { "content-length": "5000" });
      response.write("{");
      setTimeout(() => controller.abort(), 20);
      return undefined;
    });
    const call = server.client({ retry }).manifest({ signal: controller.signal });
    await expect(call).rejects.toMatchObject({ kind: "abort" });
    expect(server.received).toHaveLength(1);
  });

  test("while waiting to retry ends the wait", async () => {
    const { client, sent } = clientFor(retry, () => rateLimited("60"));
    const controller = new AbortController();
    const started = performance.now();
    setTimeout(() => controller.abort(), 20);
    await expect(client.manifest({ signal: controller.signal })).rejects.toMatchObject({
      kind: "abort",
    });
    expect(performance.now() - started).toBeLessThan(5000);
    expect(sent).toHaveLength(1);
  });

  test("by a timeout signal keeps the reason and is not retried", async () => {
    const server = await serve(() => undefined);
    const call = server.client({ retry }).manifest({ signal: AbortSignal.timeout(50) });
    await expect(call).rejects.toMatchObject({ kind: "abort", cause: { name: "TimeoutError" } });
    expect(server.received).toHaveLength(1);
  });

  test("works for feedback and media", async () => {
    const { client, sent } = clientFor(retry, manifest);
    const signal = AbortSignal.abort();
    await expect(
      client.feedback({ category: "other", summary: "x" }, { signal }),
    ).rejects.toMatchObject({ kind: "abort" });
    await expect(client.media(ICON_URL, { signal })).rejects.toMatchObject({ kind: "abort" });
    await expect(client.apiCatalog({ signal })).rejects.toMatchObject({ kind: "abort" });
    expect(sent).toEqual([]);
  });

  test("leaves no listener on the signal after a wait", async () => {
    const { client } = clientFor({ maxAttempts: 2, backoffMs: 1 }, () => answer(503), manifest);
    const { signal } = new AbortController();
    const added = vi.spyOn(signal, "addEventListener");
    const removed = vi.spyOn(signal, "removeEventListener");
    await client.manifest({ signal });
    expect(added).toHaveBeenCalledTimes(1);
    expect(removed).toHaveBeenCalledTimes(1);
  });
});
