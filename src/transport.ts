import { DecodeFailure, type Decoder } from "./decode.js";
import { AbortError, apiError, DecodeError, problemBody, TransportError } from "./errors.js";

/** The part of the standard `fetch` this package uses. */
export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

/** One request, ready to send as often as the retry policy allows. */
export interface OutgoingRequest {
  readonly url: string;
  readonly method: "GET" | "POST";
  readonly headers: Readonly<Record<string, string>>;
  readonly body?: string;
}

/** Send a request once. Resolves for every status; only the headers have been read. */
export async function send(
  fetch: FetchLike,
  request: OutgoingRequest,
  signal: AbortSignal | undefined,
): Promise<Response> {
  if (signal?.aborted) throw new AbortError(signal.reason);
  // Checked here because `fetch` rejects a bad URL or header with the same
  // `TypeError` as a failed connection, and only the latter is worth retrying.
  const url = usableUrl(request.url);
  let headers: Headers;
  try {
    headers = new Headers(request.headers);
  } catch (cause) {
    throw new TransportError("invalid-request", cause);
  }
  try {
    return await fetch(url, {
      method: request.method,
      headers,
      ...(request.body !== undefined && { body: request.body }),
      ...(signal !== undefined && { signal }),
    });
  } catch (cause) {
    throw failure(cause, signal, "connection");
  }
}

function usableUrl(text: string): string {
  let url: URL;
  try {
    url = new URL(text);
  } catch (cause) {
    throw new TransportError("invalid-request", cause);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new TransportError("invalid-request", new TypeError(`not an HTTP URL: ${text}`));
  }
  if (url.username !== "" || url.password !== "") {
    throw new TransportError(
      "invalid-request",
      new TypeError("fetch does not accept a URL that contains credentials"),
    );
  }
  return url.href;
}

/** Read a whole body. */
export async function readBytes(
  response: Response,
  signal: AbortSignal | undefined,
): Promise<Uint8Array> {
  try {
    return new Uint8Array(await response.arrayBuffer());
  } catch (cause) {
    throw failure(cause, signal, "body");
  }
}

/** Read a success body as JSON of the expected shape. */
export async function readJson<T>(
  response: Response,
  decoder: Decoder<T>,
  signal: AbortSignal | undefined,
): Promise<T> {
  const bytes = await readBytes(response, signal);
  try {
    return parse(bytes, decoder);
  } catch (cause) {
    if (cause instanceof DecodeFailure) {
      throw new DecodeError(cause.message, cause.path);
    }
    throw new DecodeError("the body is not JSON", "", { cause });
  }
}

/** The error a non-success response stands for. */
export async function readError(
  response: Response,
  signal: AbortSignal | undefined,
): Promise<Error> {
  let problem = null;
  try {
    problem = parse(await readBytes(response, signal), problemBody);
  } catch (error) {
    if (error instanceof AbortError) return error;
    // A body that cannot be read or is not the API's problem shape still
    // leaves the status, which is reported on its own.
  }
  return apiError(response.status, response.headers.get("retry-after"), problem);
}

function parse<T>(bytes: Uint8Array, decoder: Decoder<T>): T {
  return decoder.decode(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes)));
}

/** What a rejection from `fetch`, or from reading its body, means. */
function failure(
  cause: unknown,
  signal: AbortSignal | undefined,
  otherwise: "connection" | "body",
): Error {
  if (signal?.aborted) return new AbortError(signal.reason);
  // A custom `fetch` can abort on its own. That was deliberate too.
  if (nameOf(cause) === "AbortError") return new AbortError(cause);
  if (isTimeout(cause)) return new TransportError("timeout", cause);
  if (isRedirectLoop(cause)) return new TransportError("redirect", cause);
  return new TransportError(otherwise, cause);
}

function nameOf(error: unknown): unknown {
  return (error as { name?: unknown } | null | undefined)?.name;
}

/** `AbortSignal.timeout()` rejects with a `TimeoutError`; Node reports its own by code. */
function isTimeout(error: unknown): boolean {
  if (nameOf(error) === "TimeoutError") return true;
  const cause = (error as { cause?: { code?: unknown } } | null | undefined)?.cause;
  return typeof cause?.code === "string" && /TIMEOUT|TIMEDOUT/.test(cause.code);
}

/** Only Node says so. Browsers report a redirect loop like any network failure. */
function isRedirectLoop(error: unknown): boolean {
  const cause = (error as { cause?: { message?: unknown } } | null | undefined)?.cause;
  return cause?.message === "redirect count exceeded";
}
