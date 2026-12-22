/** What a caller needs to cache and revalidate a response. This package caches nothing. */
export interface ResponseMetadata {
  /**
   * The `ETag` header, verbatim (quotes included), or `null` if the server
   * sent none. Pass it as `ifNoneMatch` to revalidate later.
   */
  etag: string | null;
  /**
   * How long the response may be reused without asking again, in milliseconds,
   * from the `Cache-Control` header. `0` means revalidate on every use
   * (`no-cache` or `no-store`, as for the manifest). `null` means the server
   * gave no lifetime.
   */
  cacheLifetimeMs: number | null;
  /**
   * The `RateLimit-Policy` header, verbatim (such as `"120;w=60"`), or `null`
   * if the server sent none. The client does not throttle itself by it.
   */
  rateLimitPolicy: string | null;
}

/** A successful API response. */
export interface ApiResponse<T> extends ResponseMetadata {
  /** The typed response data. */
  data: T;
  /**
   * ID of the data release the response was computed from, such as
   * `"r1797556484-e85ff0bde96f4bb4"`. It changes when the data does.
   */
  release: string;
}

/** The answer to a conditional call when nothing changed (HTTP 304): only headers. */
export interface NotModified extends ResponseMetadata {
  modified: false;
}

/**
 * The outcome of a call made with `ifNoneMatch`. Check `modified`: when it is
 * `true` this is the full, current response; when it is `false`, keep using
 * the data you hold. Not modified is a normal outcome, not an error.
 */
export type Revalidated<R extends ResponseMetadata> = (R & { modified: true }) | NotModified;

/** The cache and rate-limit headers of a response. */
export function metadataOf(headers: Headers): ResponseMetadata {
  return {
    etag: headers.get("etag"),
    cacheLifetimeMs: cacheLifetimeMs(headers.get("cache-control")),
    rateLimitPolicy: headers.get("ratelimit-policy"),
  };
}

/** The freshness lifetime a `Cache-Control` header grants a private cache. */
function cacheLifetimeMs(header: string | null): number | null {
  let maxAge: number | null = null;
  for (const directive of header?.split(",") ?? []) {
    const [name = "", argument = ""] = directive.split(/=(.*)/s);
    switch (name.trim().toLowerCase()) {
      case "no-cache":
      case "no-store":
        return 0;
      case "max-age":
        maxAge = secondsToMs(argument.trim().replace(/^"+|"+$/g, "")) ?? maxAge;
    }
  }
  return maxAge;
}

/** A header's whole number of seconds in milliseconds, or `null` for anything else. */
export function secondsToMs(value: string): number | null {
  return /^\d+$/.test(value) ? Number(value) * 1000 : null;
}
