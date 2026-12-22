import { AbortError, ApiError, TransportError } from "./errors.js";

/**
 * When and how often the client sends a failed request again. Without one the
 * client never retries.
 *
 * Retried: rate limiting (429), any API error flagged `retryable`, a 502, 503
 * or 504 without the API's problem body, and a request that got no complete
 * answer (the connection failed or was dropped, it timed out, or the body
 * broke off). Nothing else is: not an error the API does not flag, a body that
 * cannot be decoded, an unusable URL, a redirect loop or an abort. A feedback
 * report is never retried, so that it cannot be filed twice.
 *
 * Before a retry the client waits exactly as long as the response's
 * `Retry-After` asks. Without that header it waits `backoffMs`, doubling
 * before each later attempt, without jitter. After the last attempt the call
 * rejects with that attempt's error, exactly as if retry were off.
 */
export interface RetryPolicy {
  /** The most times one request is sent, the first included. `0` means `1`: no retries. */
  readonly maxAttempts: number;
  /**
   * The longest single wait, in milliseconds. The default is 60,000, the
   * length of the API's rate-limit window. A backoff is shortened to it. A
   * `Retry-After` longer than it is not waited for: the error is returned.
   */
  readonly maxWaitMs?: number | undefined;
  /** The wait before the first retry without a `Retry-After`. The default is 500. */
  readonly backoffMs?: number | undefined;
}

/** A policy with its defaults filled in. */
type ResolvedPolicy = Record<keyof RetryPolicy, number>;

/** Fail early on numbers that make no sense, which would otherwise retry forever or not at all. */
export function resolvePolicy(policy: RetryPolicy): ResolvedPolicy {
  const { maxAttempts, maxWaitMs = 60_000, backoffMs = 500 } = policy;
  if (!Number.isInteger(maxAttempts) || maxAttempts < 0) {
    throw new RangeError("retry.maxAttempts must be a whole number of 0 or more");
  }
  if (!(maxWaitMs >= 0) || !(backoffMs >= 0)) {
    throw new RangeError("retry.maxWaitMs and retry.backoffMs must be 0 or more");
  }
  return { maxAttempts, maxWaitMs, backoffMs };
}

/** Run `attempt` until it succeeds or `policy` says to stop. The last error is thrown as it is. */
export async function withRetry<T>(
  policy: ResolvedPolicy | undefined,
  signal: AbortSignal | undefined,
  attempt: () => Promise<T>,
): Promise<T> {
  for (let retries = 0; ; retries++) {
    try {
      return await attempt();
    } catch (error) {
      if (policy === undefined || retries + 1 >= policy.maxAttempts) throw error;
      const wait = waitAfter(policy, error, retries);
      if (wait === null) throw error;
      await sleep(wait, signal);
    }
  }
}

/** How long to wait before sending again after `error`, or `null` not to. */
function waitAfter(policy: ResolvedPolicy, error: unknown, retries: number): number | null {
  if (!isRetryable(error)) return null;
  const { maxWaitMs, backoffMs } = policy;
  const asked = error instanceof ApiError ? error.retryAfterMs : null;
  if (asked !== null) return asked <= maxWaitMs ? asked : null;
  return Math.min(backoffMs * 2 ** retries, maxWaitMs);
}

function isRetryable(error: unknown): boolean {
  if (error instanceof ApiError) return error.retryable || error.code === "rate_limited";
  if (error instanceof TransportError) {
    // These would fail the same way again.
    return error.reason !== "invalid-request" && error.reason !== "redirect";
  }
  return false;
}

/** The longest delay `setTimeout` takes; it fires at once for a longer one. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

async function sleep(ms: number, signal: AbortSignal | undefined): Promise<void> {
  let left = ms;
  do {
    await pause(Math.min(left, MAX_TIMEOUT_MS), signal);
    left -= MAX_TIMEOUT_MS;
  } while (left > 0);
}

function pause(ms: number, signal: AbortSignal | undefined): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new AbortError(signal.reason));
      return;
    }
    const abort = () => {
      clearTimeout(timer);
      reject(new AbortError(signal?.reason));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, ms);
    signal?.addEventListener("abort", abort, { once: true });
  });
}
