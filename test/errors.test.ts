/**
 * Errors through the public client. The `error.*` fixtures are recorded. Codes
 * that could not be recorded without breaking or overloading the API use the
 * examples from its OpenAPI document and errors page: see `DOCUMENTED`.
 */
import { createServer } from "node:net";
import { describe, expect, test } from "vitest";
import {
  ApiError,
  type ClientError,
  DecodeError,
  SmiteBrainClient,
  SmiteBrainError,
  TransportError,
} from "../src/index.js";
import { fixture, PROBLEM_JSON, type Reply, rejection, serve } from "./support.js";

const docs = "https://api.smitebrain.com/docs/errors.md";
/** Hand-written bodies, copied from the API's documentation. */
const DOCUMENTED = {
  method_not_allowed: {
    title: "Method not allowed",
    status: 405,
    code: "method_not_allowed",
    detail: "Use GET, HEAD, OPTIONS.",
    retryable: false,
    type: `${docs}#method-not-allowed`,
  },
  rate_limited: {
    title: "Rate limit reached",
    status: 429,
    code: "rate_limited",
    detail: "Too many requests. Retry in 60 seconds.",
    retryable: true,
    type: `${docs}#rate-limited`,
  },
  internal: {
    title: "Internal error",
    status: 500,
    code: "internal",
    detail: "The API couldn't read the publication.",
    retryable: false,
    type: `${docs}#internal`,
  },
  stats_pending: {
    title: "Stats are not ready",
    status: 503,
    code: "stats_pending",
    detail: "Next patch stats aren't ready. Try window=previous-patch.",
    invalidParams: [{ name: "window", reason: "invalid", allowed: ["previous-patch", "7d"] }],
    retryable: true,
    type: `${docs}#stats-pending`,
  },
  builds_pending: {
    title: "Recent builds are not ready",
    status: 503,
    code: "builds_pending",
    detail: "Recent builds haven't been published yet.",
    retryable: true,
    type: `${docs}#builds-pending`,
  },
};

const problem = (status: number, body: string | object, headers = {}): Reply => ({
  status,
  headers: { "content-type": PROBLEM_JSON, "cache-control": "no-store", ...headers },
  body: typeof body === "string" ? body : JSON.stringify(body),
});

async function apiErrorFrom(reply: Reply): Promise<ApiError> {
  const error = await rejection((await serve(reply)).client().godStats("master"));
  if (!(error instanceof ApiError)) throw new Error("expected an ApiError", { cause: error });
  return error;
}

describe("every documented code", () => {
  test.each([
    ["missing_parameter", 400, "error.missing-parameter"],
    ["missing_parameter", 400, "error.matchups-400"],
    ["invalid_parameter", 400, "error.invalid-parameter"],
    ["unknown_parameter", 400, "error.unknown-parameter"],
    ["not_found", 404, "error.not-found"],
    ["unknown_release", 404, "error.unknown-release"],
    ["release_expired", 410, "error.release-expired"],
  ])("%s (recorded: %s %s)", async (code, status, name) => {
    const sent = JSON.parse(fixture(name)) as Record<string, unknown>;
    expect(await apiErrorFrom(problem(status, fixture(name)))).toMatchObject({
      kind: "api",
      code,
      status,
      title: sent.title,
      detail: sent.detail,
      retryable: false,
      problemType: sent.type,
      retryAfterMs: null,
    });
  });

  test.each(Object.values(DOCUMENTED))("$code (documented)", async (body) => {
    const { type, invalidParams: _, ...fields } = { invalidParams: [], ...body };
    expect(await apiErrorFrom(problem(body.status, body))).toMatchObject({
      ...fields,
      problemType: type,
    });
  });
});

describe("what an API error carries", () => {
  test("the rejected parameters", async () => {
    const invalid = await apiErrorFrom(problem(400, fixture("error.invalid-parameter")));
    expect(invalid.invalidParams).toEqual([
      {
        name: "rank",
        reason: "invalid",
        allowed: ["obsidian", "master", "demigod"],
        expected: null,
        accepted: null,
      },
    ]);
    const unknown = await apiErrorFrom(problem(400, fixture("error.unknown-parameter")));
    expect(unknown.invalidParams[0]).toMatchObject({
      name: "bogus",
      reason: "unknown",
      allowed: null,
    });
    expect(unknown.invalidParams[0]?.accepted).toContain("minGames");
  });

  test("suggestions, plain and ambiguous", async () => {
    const plain = await apiErrorFrom(problem(404, fixture("error.not-found-suggestions")));
    expect(plain.suggestions).toEqual([
      {
        id: "god_18",
        slug: "achilles",
        name: "Achilles",
        type: null,
        tier: null,
        summary: null,
        god: null,
      },
    ]);
    // Synthetic: no ambiguous answer was recorded.
    const suggestion = {
      id: "aspect_7",
      slug: "a",
      name: "A",
      type: "rune",
      tier: 3,
      summary: "s",
      god: "god_18",
    };
    const ambiguous = await apiErrorFrom(
      problem(404, { code: "not_found", suggestions: [suggestion] }),
    );
    expect(ambiguous.suggestions).toEqual([suggestion]);
  });

  test("a code and a reason this version does not know", async () => {
    const error = await apiErrorFrom(
      problem(400, {
        code: "ambiguous_name",
        title: "Ambiguous name",
        detail: "3 match.",
        invalidParams: [{ name: "limit", reason: "deprecated" }],
        extra: {},
      }),
    );
    expect(error).toMatchObject({
      code: "ambiguous_name",
      title: "Ambiguous name",
      detail: "3 match.",
    });
    expect(error.invalidParams[0]?.reason).toBe("deprecated");
  });

  test("the HTTP status, whatever the body says", async () => {
    expect(await apiErrorFrom(problem(503, DOCUMENTED.internal))).toMatchObject({
      status: 503,
      code: "internal",
    });
  });

  test("a message for people", async () => {
    const error = await apiErrorFrom(problem(400, fixture("error.invalid-parameter")));
    expect(error.message).toMatch(
      /Invalid parameter \(HTTP 400, invalid_parameter\): Invalid rank\. Use obsidian/,
    );
    expect((await apiErrorFrom({ status: 502 })).message).toMatch(/Bad Gateway \(HTTP 502\)$/);
  });
});

describe("Retry-After", () => {
  test.each([
    ["37", 37_000],
    ["0", 0],
    ["Wed, 21 Oct 2026 07:28:00 GMT", null],
    ["-5", null],
    ["1.5", null],
    ["soon", null],
  ])("%s", async (value, expected) => {
    const error = await apiErrorFrom(
      problem(429, DOCUMENTED.rate_limited, { "retry-after": value }),
    );
    expect(error).toMatchObject({ code: "rate_limited", retryAfterMs: expected });
  });
});

describe("a non-success answer without a problem body", () => {
  test.each([
    [429, "error code: 1015", "rate_limited", "Too Many Requests", true],
    [500, "", "", "Internal Server Error", false],
    [502, "<html>Bad gateway</html>", "", "Bad Gateway", true],
    [503, "", "", "Service Unavailable", true],
    [504, "", "", "Gateway Timeout", true],
    [403, '{"error":"forbidden","status":"nope"}', "", "Forbidden", false],
    [400, '{"code":7}', "", "Bad Request", false],
    [599, "", "", "HTTP error", false],
  ])("%i %s", async (status, body, code, title, retryable) => {
    expect(await apiErrorFrom({ status, body })).toMatchObject({
      status,
      code,
      title,
      retryable,
      detail: "",
      invalidParams: [],
      suggestions: [],
      problemType: null,
    });
  });

  test("a body that breaks off still leaves the status", async () => {
    const server = await serve((_, response) => {
      response.writeHead(404, { "content-length": "1000" });
      response.write('{"code":');
      setImmediate(() => response.destroy());
      return undefined;
    });
    await expect(server.client().manifest()).rejects.toMatchObject({
      kind: "api",
      status: 404,
      code: "",
    });
  });
});

test("an error on a conditional call is the same API error", async () => {
  const server = await serve(problem(410, fixture("error.release-expired")));
  const call = server
    .client()
    .gods({ release: "r1700000000-0000000000000000", ifNoneMatch: '"abc"' });
  await expect(call).rejects.toMatchObject({ code: "release_expired", status: 410 });
});

test("a 304 nobody asked for is an API error, as in the Rust crate", async () => {
  const server = await serve({ status: 304 });
  await expect(server.client().manifest()).rejects.toMatchObject({ kind: "api", status: 304 });
  await expect(server.client().manifest({ ifNoneMatch: null })).rejects.toMatchObject({
    status: 304,
  });
});

describe("transport errors", () => {
  test("a refused connection", async () => {
    const listener = createServer();
    await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
    const address = listener.address();
    await new Promise((resolve) => listener.close(resolve));
    const port = typeof address === "object" ? address?.port : 0;
    const error = await rejection(
      new SmiteBrainClient({ baseUrl: `http://127.0.0.1:${port}` }).manifest(),
    );
    expect(error).toBeInstanceOf(TransportError);
    expect(error).toMatchObject({ kind: "transport", reason: "connection" });
    expect((error as Error).message).toContain("ECONNREFUSED");
    expect((error as Error).cause).toBeInstanceOf(TypeError);
  });

  test("a body that breaks off", async () => {
    const server = await serve((_, response) => {
      response.writeHead(200, { "content-length": "5000" });
      response.write('{"data":');
      setImmediate(() => response.destroy());
      return undefined;
    });
    await expect(server.client().manifest()).rejects.toMatchObject({
      kind: "transport",
      reason: "body",
    });
  });

  test("a redirect loop", async () => {
    const server = await serve({ status: 302, headers: { location: "/v1" } });
    await expect(server.client().manifest()).rejects.toMatchObject({
      kind: "transport",
      reason: "redirect",
    });
  });

  test.each(["not a url", "ftp://example.com", "http://user:secret@127.0.0.1:9"])(
    "a base URL that cannot be used: %s",
    async (baseUrl) => {
      const call = new SmiteBrainClient({ baseUrl }).manifest();
      await expect(call).rejects.toMatchObject({ kind: "transport", reason: "invalid-request" });
    },
  );

  test("an ETag a header cannot carry", async () => {
    const server = await serve({});
    const call = server.client().manifest({ ifNoneMatch: "a\nb" });
    await expect(call).rejects.toMatchObject({ kind: "transport", reason: "invalid-request" });
    expect(server.received).toEqual([]);
  });
});

test.each([
  ["HTML", "<html>maintenance</html>"],
  ["nothing", ""],
  ["bytes that are not UTF-8", new Uint8Array([0x22, 0xff, 0x22])],
])("a success that is %s is a decode error", async (_, body) => {
  const error = await rejection((await serve({ body })).client().manifest());
  expect(error).toBeInstanceOf(DecodeError);
  expect(error).toBeInstanceOf(SmiteBrainError);
  expect(error).toMatchObject({ path: "", message: expect.stringContaining("not JSON") });
});

test("errors narrow by kind", async () => {
  const error = (await rejection(
    (await serve(problem(404, fixture("error.not-found")))).client().god("god_999999"),
  )) as ClientError;
  switch (error.kind) {
    case "api":
      expect(error.code).toBe("not_found");
      break;
    default:
      expect.unreachable();
  }
});
