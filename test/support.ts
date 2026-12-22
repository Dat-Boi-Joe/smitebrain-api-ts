import { readFileSync } from "node:fs";
import { createServer, type IncomingHttpHeaders, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { onTestFinished } from "vitest";
import { type ClientOptions, SmiteBrainClient } from "../src/index.js";

export const RELEASE = "r1797556484-e85ff0bde96f4bb4";
/** An `ETag` that matches no recording. */
export const STALE_ETAG = '"0000000000000000000000000000000000000000000000000000000000000000"';
export const PROBLEM_JSON = "application/problem+json; charset=utf-8";

const FIXTURES = new URL("./fixtures/", import.meta.url);

export function fixture(name: string): string {
  return readFileSync(new URL(`${name}.json`, FIXTURES), "utf8");
}

export function fixtureBytes(name: string): Buffer {
  return readFileSync(new URL(name, FIXTURES));
}

const recordedHeaders = JSON.parse(fixture("headers")) as Record<string, Record<string, string>>;

/**
 * The headers the API sent with a recording. The manifest, the god catalogue
 * and the home were recorded without theirs, so those get plausible ones.
 */
export function headersOf(name: string): Record<string, string> {
  return {
    "content-type": "application/json; charset=utf-8",
    "cache-control": name === "manifest" ? "no-cache" : "public, max-age=300",
    etag: `"${name}"`,
    "ratelimit-policy": name === "gods.trimmed" ? "120;w=60, 30;w=60" : "120;w=60",
    ...recordedHeaders[name.replace(".trimmed", "")],
  };
}

export interface Received {
  method: string;
  /** The path and query string, exactly as they were sent. */
  url: string;
  headers: IncomingHttpHeaders;
  body: string;
}

export interface Reply {
  status?: number;
  headers?: Record<string, string>;
  body?: string | Uint8Array;
}

export interface MockServer {
  url: string;
  received: Received[];
  /** A client that talks to this server. */
  client(options?: ClientOptions): SmiteBrainClient;
}

/** A local HTTP server for one test. `reply` may also answer through the raw response. */
export async function serve(
  reply: Reply | ((request: Received, response: ServerResponse) => Reply | undefined),
): Promise<MockServer> {
  const received: Received[] = [];
  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const entry = {
      method: request.method ?? "",
      url: request.url ?? "",
      headers: request.headers,
      body: Buffer.concat(chunks).toString(),
    };
    received.push(entry);
    const answer = typeof reply === "function" ? reply(entry, response) : reply;
    if (answer === undefined) return;
    response.writeHead(answer.status ?? 200, answer.headers);
    response.end(answer.body);
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
  });
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    url,
    received,
    client: (options) => new SmiteBrainClient({ baseUrl: url, ...options }),
  };
}

/** Answers like the API: 304 without a body when `If-None-Match` matches, else the recording. */
export function serveFixture(name: string): Promise<MockServer> {
  const headers = headersOf(name);
  const body = fixture(name);
  return serve((request) =>
    request.headers["if-none-match"] === headers.etag
      ? { status: 304, headers }
      : { headers, body },
  );
}

/** The error a promise rejects with. */
export async function rejection(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return error;
  }
  throw new Error("expected the call to fail");
}

/** Replace one value deep inside a recording, to test shapes that were not recorded. */
export function patched(name: string, edit: (body: Json) => void): string {
  const body = JSON.parse(fixture(name)) as Json;
  edit(body);
  return JSON.stringify(body);
}

/** Loosely typed JSON, for editing recordings in tests only. */
// biome-ignore lint/suspicious/noExplicitAny: tests reach into recorded JSON freely
export type Json = any;
