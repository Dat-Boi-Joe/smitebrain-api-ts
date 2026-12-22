import {
  array,
  boolean,
  list,
  nullable,
  object,
  openEnum,
  string,
  uint32,
  withDefault,
} from "./decode.js";
import type { FeedbackProblem } from "./feedback.js";
import type { OpenEnum, RecordType } from "./filters.js";
import { secondsToMs } from "./response.js";

/**
 * The base of every error this package rejects with. Narrow it with
 * `instanceof`, or by `kind` once it is a {@link ClientError}.
 */
export abstract class SmiteBrainError extends Error {
  /** Which family the error belongs to. */
  abstract readonly kind: "api" | "transport" | "decode" | "abort" | "invalid-argument";
}

/**
 * Every error a call can reject with, as a union that narrows by `kind`.
 *
 * - `"api"`: the API answered with a non-success status.
 * - `"transport"`: no usable answer arrived at all.
 * - `"decode"`: a success answer was not the JSON this package expects.
 * - `"abort"`: the caller's `AbortSignal` ended the call.
 * - `"invalid-argument"`: an argument broke one of the API's limits, so nothing was sent.
 */
export type ClientError =
  | ApiError
  | TransportError
  | DecodeError
  | AbortError
  | InvalidFeedbackError
  | InvalidOpponentsError;

/**
 * The stable code the API gives each kind of problem.
 *
 * - `missing_parameter` (400): a required parameter was not sent.
 * - `invalid_parameter` (400): a parameter had a value the API does not
 *   accept. A malformed release ID is reported this way too.
 * - `unknown_parameter` (400): the route does not take a parameter that was sent.
 * - `not_found` (404): no matching route, record, document or image.
 * - `unknown_release` (404): the pinned release is newer than the current one.
 * - `method_not_allowed` (405): the route does not accept the HTTP method.
 * - `release_expired` (410): the pinned release is no longer served.
 * - `rate_limited` (429): too many requests. Wait for `retryAfterMs`.
 * - `internal` (500): the API could not complete the request.
 * - `stats_pending` (503): the stats window has not been published yet.
 * - `builds_pending` (503): recent builds have not been published yet.
 *
 * A code this version does not know is passed through. It is the empty string
 * when the response had no problem body at all.
 */
export type ErrorCode = OpenEnum<
  | "missing_parameter"
  | "invalid_parameter"
  | "unknown_parameter"
  | "not_found"
  | "unknown_release"
  | "method_not_allowed"
  | "release_expired"
  | "rate_limited"
  | "internal"
  | "stats_pending"
  | "builds_pending"
  | ""
>;

/** One request parameter the API rejected. */
export interface InvalidParam {
  /** The parameter's name in the query string, such as `"minGames"`. */
  name: string;
  /** Why it was rejected: not sent, not accepted, not taken by the route, or sent twice. */
  reason: OpenEnum<"missing" | "invalid" | "unknown" | "repeated">;
  /** The values the parameter accepts, when they are a closed list. */
  allowed: string[] | null;
  /** The format or range the value must have, such as `"a whole number from 1 to 500"`. */
  expected: string | null;
  /** For an unknown parameter, the names the route does accept. Empty means it takes none. */
  accepted: string[] | null;
}

/** A catalogue record the API suggests for a name that matched nothing. */
export interface Suggestion {
  /** The record's ID, such as `"god_18"`, `"item_2"` or `"aspect_7"`. */
  id: string;
  /** The record's current URL slug, such as `"achilles"`. */
  slug: string;
  /** The record's display name. */
  name: string;
  /** What kind of record it is. Only sent when the name was ambiguous. */
  type: OpenEnum<RecordType> | null;
  /** The record's shop tier, if it has one. Only sent when the name was ambiguous. */
  tier: number | null;
  /** Short catalogue text. Only sent when the name was ambiguous. */
  summary: string | null;
  /** For an aspect, the ID of its god. Only sent when the name was ambiguous. */
  god: string | null;
}

/** The API's `application/problem+json` body. `code` is what marks a body as one. */
interface Problem {
  code: ErrorCode;
  title: string;
  detail: string;
  retryable: boolean;
  invalidParams: InvalidParam[];
  suggestions: Suggestion[];
  type: string | null;
}

const text = withDefault(string, () => "");

export const problemBody = object<Problem>({
  code: openEnum<ErrorCode>(),
  title: text,
  detail: text,
  retryable: withDefault(boolean, () => false),
  invalidParams: list(
    object<InvalidParam>({
      name: string,
      reason: openEnum<InvalidParam["reason"]>(),
      allowed: nullable(array(string)),
      expected: nullable(string),
      accepted: nullable(array(string)),
    }),
  ),
  suggestions: list(
    object<Suggestion>({
      id: string,
      slug: string,
      name: string,
      type: nullable(openEnum<OpenEnum<RecordType>>()),
      tier: nullable(uint32),
      summary: nullable(string),
      god: nullable(string),
    }),
  ),
  type: nullable(string),
});

/**
 * A non-success answer from the API, rate limiting included. Branch on `code`
 * and show `detail`, which says what went wrong and what to try next.
 *
 * A non-success response without the API's problem body, for example an HTML
 * page from a gateway, is reported too: `title` is the standard name of the
 * status, `problemType` is `null` and `code` is `""`, except that a 429 is
 * always `rate_limited`. `retryable` is then `true` for 429, 502, 503 and 504.
 */
export class ApiError extends SmiteBrainError {
  override readonly name = "ApiError";
  readonly kind = "api";
  /** Which problem this is. Branch on this. */
  readonly code: ErrorCode;
  /** A short title for the problem, such as `"Invalid parameter"`. */
  readonly title: string;
  /** The HTTP status of the response, such as `400`. */
  readonly status: number;
  /** What went wrong and what to try next, in a sentence or two. */
  readonly detail: string;
  /** Whether waiting and sending the same request again can help. */
  readonly retryable: boolean;
  /**
   * The request parameters the API rejected. A `stats_pending` error can name
   * `window` here, with the windows that are ready in `allowed`.
   */
  readonly invalidParams: readonly InvalidParam[];
  /** Catalogue records with names close to one that matched nothing. */
  readonly suggestions: readonly Suggestion[];
  /** A link to the documentation of the problem, or `null` without a problem body. */
  readonly problemType: string | null;
  /**
   * How long the API asked the caller to wait, in milliseconds, from the
   * `Retry-After` header. `null` if it was absent or not a whole number of
   * seconds (the HTTP-date form is not read).
   */
  readonly retryAfterMs: number | null;

  constructor(fields: ApiErrorFields) {
    const { code, title, status, detail } = fields;
    super(
      `the SmiteBrain API answered with an error: ${title} (HTTP ${status}${code && `, ${code}`})${detail && `: ${detail}`}`,
    );
    this.code = code;
    this.title = title;
    this.status = status;
    this.detail = detail;
    this.retryable = fields.retryable;
    this.invalidParams = fields.invalidParams;
    this.suggestions = fields.suggestions;
    this.problemType = fields.problemType;
    this.retryAfterMs = fields.retryAfterMs;
  }
}

/** What an {@link ApiError} is made of. Useful to build one in your own tests. */
export type ApiErrorFields = Pick<
  ApiError,
  | "code"
  | "title"
  | "status"
  | "detail"
  | "retryable"
  | "invalidParams"
  | "suggestions"
  | "problemType"
  | "retryAfterMs"
>;

/** The error for a non-success response. `problem` is `null` if it had no problem body. */
export function apiError(
  status: number,
  retryAfter: string | null,
  problem: Problem | null,
): ApiError {
  const { type, ...fields } = problem ?? withoutProblemBody(status);
  return new ApiError({
    ...fields,
    status,
    problemType: type,
    retryAfterMs: retryAfter === null ? null : secondsToMs(retryAfter.trim()),
  });
}

function withoutProblemBody(status: number): Problem {
  return {
    code: status === 429 ? "rate_limited" : "",
    title: STATUS_NAMES[status] ?? "HTTP error",
    detail: "",
    retryable: status === 429 || status === 502 || status === 503 || status === 504,
    invalidParams: [],
    suggestions: [],
    type: null,
  };
}

/** `Response.statusText` is empty over HTTP/2, so the usual names are kept here. */
const STATUS_NAMES: Readonly<Record<number, string>> = {
  300: "Multiple Choices",
  301: "Moved Permanently",
  302: "Found",
  303: "See Other",
  304: "Not Modified",
  307: "Temporary Redirect",
  308: "Permanent Redirect",
  400: "Bad Request",
  401: "Unauthorized",
  402: "Payment Required",
  403: "Forbidden",
  404: "Not Found",
  405: "Method Not Allowed",
  406: "Not Acceptable",
  407: "Proxy Authentication Required",
  408: "Request Timeout",
  409: "Conflict",
  410: "Gone",
  411: "Length Required",
  412: "Precondition Failed",
  413: "Payload Too Large",
  414: "URI Too Long",
  415: "Unsupported Media Type",
  421: "Misdirected Request",
  422: "Unprocessable Entity",
  425: "Too Early",
  426: "Upgrade Required",
  428: "Precondition Required",
  429: "Too Many Requests",
  431: "Request Header Fields Too Large",
  451: "Unavailable For Legal Reasons",
  500: "Internal Server Error",
  501: "Not Implemented",
  502: "Bad Gateway",
  503: "Service Unavailable",
  504: "Gateway Timeout",
  505: "HTTP Version Not Supported",
};

/**
 * Why no usable answer arrived:
 *
 * - `"connection"`: the connection could not be made or was dropped.
 * - `"timeout"`: the request timed out.
 * - `"body"`: the response body broke off while it was being read.
 * - `"redirect"`: the server redirected too many times.
 * - `"invalid-request"`: the URL or a header cannot be used, so nothing was sent.
 */
export type TransportReason = "connection" | "timeout" | "body" | "redirect" | "invalid-request";

/** The request could not be sent, or its answer could not be read. `cause` has the details. */
export class TransportError extends SmiteBrainError {
  override readonly name = "TransportError";
  readonly kind = "transport";
  readonly reason: TransportReason;

  constructor(reason: TransportReason, cause: unknown) {
    super(`request to the SmiteBrain API failed: ${messageOf(cause)}`, { cause });
    this.reason = reason;
  }
}

/** `fetch` hides the useful message, such as `ECONNREFUSED`, in the cause of its error. */
function messageOf(error: unknown): string {
  if (!(error instanceof Error)) return String(error);
  if (!(error.cause instanceof Error)) return error.message;
  const { code } = error.cause as { code?: unknown };
  return `${error.message} (${error.cause.message || String(code)})`;
}

/** A success response arrived but was not the JSON this package expects. */
export class DecodeError extends SmiteBrainError {
  override readonly name = "DecodeError";
  readonly kind = "decode";
  /** Where in the body the problem is, such as `"data[3].name"`. Empty for the whole body. */
  readonly path: string;

  constructor(message: string, path: string, options?: ErrorOptions) {
    super(
      `could not decode the SmiteBrain API response: ${path === "" ? message : `${path}: ${message}`}`,
      options,
    );
    this.path = path;
  }
}

/**
 * The caller's `AbortSignal` ended the call. It is never retried. `cause` is
 * the signal's `reason`, for example a `TimeoutError` from
 * `AbortSignal.timeout()`.
 */
export class AbortError extends SmiteBrainError {
  override readonly name = "AbortError";
  readonly kind = "abort";

  constructor(cause: unknown) {
    super("the request was aborted", { cause });
  }
}

/** A feedback report broke one of the API's limits, so nothing was sent. */
export class InvalidFeedbackError extends SmiteBrainError {
  override readonly name = "InvalidFeedbackError";
  readonly kind = "invalid-argument";
  /** Which limit was broken. */
  readonly problem: FeedbackProblem;

  constructor(problem: FeedbackProblem) {
    super(
      problem.reason === "empty-summary"
        ? "the feedback report was not sent: the summary is empty, but the API needs at least one character"
        : `the feedback report was not sent: the ${problem.field} holds ${problem.length} characters, but the API accepts at most ${problem.max}`,
    );
    this.problem = problem;
  }
}

/** Why a list of gods cannot be used as counter-pick opponents. */
export type OpponentsProblem =
  | { readonly reason: "empty" }
  | { readonly reason: "too-many"; readonly count: number }
  /** The name is blank or holds a comma, the character that separates opponents. */
  | { readonly reason: "invalid-name"; readonly name: string };

/** A list of gods cannot be used as counter-pick opponents, so nothing was sent. */
export class InvalidOpponentsError extends SmiteBrainError {
  override readonly name = "InvalidOpponentsError";
  readonly kind = "invalid-argument";
  /** What is wrong with the list. */
  readonly problem: OpponentsProblem;

  constructor(problem: OpponentsProblem) {
    super(
      problem.reason === "empty"
        ? "no opponent was named, but the API needs at least one"
        : problem.reason === "too-many"
          ? `${problem.count} opponents were named, but the API accepts at most 5`
          : `${JSON.stringify(problem.name)} cannot name an opponent: it is blank or holds a comma`,
    );
    this.problem = problem;
  }
}
