/** Client options, media, the API catalogue and feedback. */
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, test, vi } from "vitest";
import {
  checkFeedback,
  DEFAULT_BASE_URL,
  DEFAULT_USER_AGENT,
  type FeedbackReport,
  SmiteBrainClient,
} from "../src/index.js";
import {
  fixture,
  fixtureBytes,
  headersOf,
  PROBLEM_JSON,
  STALE_ETAG,
  serve,
  serveFixture,
} from "./support.js";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("User-Agent", () => {
  const agentFor = async (userAgentSuffix?: string) => {
    const server = await serveFixture("manifest");
    await server.client({ userAgentSuffix }).manifest();
    return server.received[0]?.headers["user-agent"];
  };

  test("names the package, its version and its repository", async () => {
    const { version } = JSON.parse(
      readFileSync(new URL("../package.json", import.meta.url), "utf8"),
    ) as { version: string };
    expect(await agentFor()).toBe(
      `smitebrain-api/${version} (+https://github.com/Dat-Boi-Joe/smitebrain-api-ts)`,
    );
    expect(await agentFor()).toBe(DEFAULT_USER_AGENT);
  });

  test.each([
    ["my-tier-list/1.2 (+https://example.com)", " my-tier-list/1.2 (+https://example.com)"],
    ["   ", ""],
    [" my-app/1.0\r\nX-Injected: yesé ", " my-app/1.0X-Injected: yes"],
  ])("takes the suffix %j", async (suffix, appended) => {
    expect(await agentFor(suffix)).toBe(DEFAULT_USER_AGENT + appended);
  });

  test("is left to the browser in a page", async () => {
    vi.stubGlobal("document", {});
    const fetch = vi.fn(
      async (_url: string, _init: RequestInit) => new Response(fixture("manifest")),
    );
    await new SmiteBrainClient({ fetch, userAgentSuffix: "app" }).manifest();
    expect(new Headers(fetch.mock.calls[0]?.[1].headers).has("user-agent")).toBe(false);
  });
});

describe("where requests go", () => {
  test("the production API by default, through the global fetch", async () => {
    const fetch = vi.fn(async (_url: string) => new Response(fixture("manifest")));
    const client = new SmiteBrainClient();
    vi.stubGlobal("fetch", fetch);
    await client.manifest();
    expect(fetch.mock.calls[0]?.[0]).toBe(`${DEFAULT_BASE_URL}/v1`);
  });

  test("a base URL with a path or trailing slashes", async () => {
    const server = await serveFixture("manifest");
    await new SmiteBrainClient({ baseUrl: `${server.url}/proxy//` }).manifest();
    expect(server.received[0]?.url).toBe("/proxy/v1");
  });
});

describe("media", () => {
  const ICON = fixtureBytes("media-icon.synthetic.png");
  const PATH = "/v1/media/gods/icons/achilles.png";
  const headers = headersOf("media.gods-icons-achilles");
  const etag = headers.etag ?? "";
  const icons = () =>
    serve((request) =>
      request.headers["if-none-match"] === etag
        ? { status: 304, headers }
        : { headers, body: ICON },
    );
  /** Nothing listens on the base URL, so a request built from it would fail. */
  const client = new SmiteBrainClient({ baseUrl: "http://127.0.0.1:9" });

  test("returns the bytes, content type and metadata", async () => {
    const server = await icons();
    const { bytes, ...rest } = await client.media(server.url + PATH);
    expect(Buffer.from(bytes).equals(ICON)).toBe(true);
    expect(rest).toEqual({
      contentType: "image/png",
      etag,
      cacheLifetimeMs: 86_400_000,
      rateLimitPolicy: "120;w=60",
    });
    expect(server.received).toMatchObject([
      { method: "GET", url: PATH, headers: { "user-agent": DEFAULT_USER_AGENT } },
    ]);
  });

  test("requests exactly the URL it was given", async () => {
    const server = await icons();
    await client.media(`${server.url}/v1/media/items/icons/adroit-ring.png?v=2`);
    await client.media(new URL(PATH, server.url));
    expect(server.received.map((request) => request.url)).toEqual([
      "/v1/media/items/icons/adroit-ring.png?v=2",
      PATH,
    ]);
  });

  test("revalidates", async () => {
    const server = await icons();
    expect(await client.media(server.url + PATH, { ifNoneMatch: etag })).toEqual({
      modified: false,
      etag,
      cacheLifetimeMs: 86_400_000,
      rateLimitPolicy: "120;w=60",
    });
    const fresh = await client.media(server.url + PATH, { ifNoneMatch: STALE_ETAG });
    expect(fresh.modified && fresh.bytes.length).toBe(ICON.length);
  });

  test("a missing image is an API error", async () => {
    const server = await serve({
      status: 404,
      headers: { "content-type": PROBLEM_JSON },
      body: '{"code":"not_found"}',
    });
    await expect(client.media(server.url + PATH)).rejects.toMatchObject({
      code: "not_found",
      status: 404,
    });
    await expect(client.media(server.url + PATH, { ifNoneMatch: etag })).rejects.toMatchObject({
      status: 404,
    });
  });

  test("a relative URL is refused, not resolved against the base URL", async () => {
    const server = await icons();
    await expect(server.client().media(PATH)).rejects.toMatchObject({
      kind: "transport",
      reason: "invalid-request",
    });
    expect(server.received).toEqual([]);
  });
});

describe("the API catalogue", () => {
  test("lists links and names no release", async () => {
    const server = await serveFixture("api-catalog");
    const response = await server.client().apiCatalog();
    expect(server.received[0]?.url).toBe("/.well-known/api-catalog");
    expect(response).toEqual({
      data: {
        linkset: [
          {
            anchor: "https://api.smitebrain.com",
            serviceDesc: [{ href: "https://api.smitebrain.com/v1/openapi.json", type: null }],
            serviceDoc: [{ href: "https://api.smitebrain.com/docs", type: null }],
            describedby: [{ href: "https://api.smitebrain.com/llms.txt", type: "text/plain" }],
          },
        ],
      },
      etag: '"api-catalog"',
      cacheLifetimeMs: 300_000,
      rateLimitPolicy: "120;w=60",
    });
  });

  test("revalidates", async () => {
    const server = await serveFixture("api-catalog");
    expect(await server.client().apiCatalog({ ifNoneMatch: '"api-catalog"' })).toMatchObject({
      modified: false,
    });
    expect(await server.client().apiCatalog({ ifNoneMatch: STALE_ETAG })).toMatchObject({
      modified: true,
      data: {},
    });
  });

  test("of the wrong shape is a decode error", async () => {
    const server = await serve({ body: '{"linkset":[{}]}' });
    await expect(server.client().apiCatalog()).rejects.toMatchObject({ path: "linkset[0].anchor" });
  });
});

describe("feedback", () => {
  /** Synthetic receipt: a real report from a test would reach the operators. */
  const accepted = () =>
    serve({
      status: 202,
      headers: { "ratelimit-policy": "120;w=60" },
      body: fixture("feedback-receipt.synthetic"),
    });

  test("sends only what is set", async () => {
    const server = await accepted();
    const receipt = await server.client({ userAgentSuffix: "app/1" }).feedback({
      category: "wrong_data",
      summary: "Win rate looks too high",
      tool: undefined,
    });
    expect(receipt).toEqual({ accepted: true, rateLimitPolicy: "120;w=60" });
    const [request] = server.received;
    expect(request).toMatchObject({
      method: "POST",
      url: "/v1/feedback",
      headers: { "content-type": "application/json", "user-agent": `${DEFAULT_USER_AGENT} app/1` },
    });
    expect(JSON.parse(request?.body ?? "")).toEqual({
      category: "wrong_data",
      summary: "Win rate looks too high",
    });
  });

  test("sends every field", async () => {
    const server = await accepted();
    const report: FeedbackReport = {
      category: "missing_data",
      summary: "Missing patch",
      tool: "get_god_stats",
      route: "/v1/stats/gods",
      details: "Asked for window=ob51 and got nothing.",
    };
    await server.client().feedback(report);
    expect(JSON.parse(server.received[0]?.body ?? "")).toEqual(report);
  });

  test("counts characters, and its limits are inclusive", async () => {
    const server = await accepted();
    await server.client().feedback({
      category: "other",
      summary: "😀".repeat(1000),
      tool: "t".repeat(100),
      route: "r".repeat(100),
      details: "é".repeat(2000),
    });
    expect(server.received).toHaveLength(1);
  });

  test.each<[Partial<FeedbackReport>, object]>([
    [{ summary: "" }, { reason: "empty-summary" }],
    [
      { summary: "x".repeat(1001) },
      { reason: "too-long", field: "summary", max: 1000, length: 1001 },
    ],
    [{ tool: "x".repeat(101) }, { reason: "too-long", field: "tool", max: 100, length: 101 }],
    [{ route: "x".repeat(101) }, { reason: "too-long", field: "route", max: 100, length: 101 }],
    [
      { details: "x".repeat(2001) },
      { reason: "too-long", field: "details", max: 2000, length: 2001 },
    ],
  ])("a report that breaks a limit is never sent (%#)", async (fields, problem) => {
    const server = await accepted();
    const report: FeedbackReport = { category: "other", summary: "ok", ...fields };
    expect(checkFeedback(report)).toEqual(problem);
    await expect(server.client().feedback(report)).rejects.toMatchObject({
      name: "InvalidFeedbackError",
      kind: "invalid-argument",
      problem,
    });
    expect(server.received).toEqual([]);
  });

  test("a refusal is an API error", async () => {
    const server = await serve({ status: 400, body: fixture("error.invalid-parameter") });
    const call = server.client().feedback({ category: "other", summary: "hello" });
    await expect(call).rejects.toMatchObject({
      code: "invalid_parameter",
      invalidParams: [{ name: "rank" }],
    });
  });

  test("a receipt of the wrong shape is a decode error", async () => {
    const server = await serve({ status: 202, body: "{}" });
    const call = server.client().feedback({ category: "other", summary: "hello" });
    await expect(call).rejects.toMatchObject({ kind: "decode", path: "accepted" });
  });
});
