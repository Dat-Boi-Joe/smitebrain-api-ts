# smitebrain-api

An unofficial type-safe TypeScript client for the [SmiteBrain API](https://api.smitebrain.com/docs),
which serves a read-only SMITE 2 catalogue and ranked Conquest stats. No API key is needed.

It covers every operation in the API's OpenAPI document and is a port of the Rust crate
[`smitebrain-api`](https://github.com/Dat-Boi-Joe/smitebrain-api-rust). It has no runtime
dependencies. Responses are checked at runtime, so a value always has the type it claims.

## Install

```bash
npm install smitebrain-api
```

It is an ES module for Node 20 and later, and uses the built-in `fetch`.

## Usage

```ts
import { SmiteBrainClient } from "smitebrain-api";

const client = new SmiteBrainClient();
const manifest = await client.manifest();
console.log(`release ${manifest.release} on patch ${manifest.data.currentPatch}`);

// A jungle tier list at Master and above.
const { data } = await client.godStats("master", {
  role: "jungle",
  sort: "winRateLowerBound",
  minGames: 50,
});
for (const row of data.gods) {
  console.log(data.names[row.god], row.winRateLowerBound, `over ${row.games} games`);
}

// The best mid picks into two enemy gods.
const picks = await client.counterPicks("master", "mid", ["Achilles", "Hua Mulan"]);
```

Required parameters are arguments; optional ones go in one last object. What you
leave out is not sent, so the API's defaults apply. Misspelt ranks, roles, sorts
and windows do not compile. A window is a name such as `"7d"`, or `{ patch: "ob49" }`.

Every call resolves to the typed `data`, the `release` it was computed from, and the
`etag`, `cacheLifetimeMs` and `rateLimitPolicy` (the `RateLimit-Policy` header,
verbatim) the API sent. The client caches nothing and does not throttle itself.
All durations are in milliseconds.

| Method                                         | Reads                                       |
| ---------------------------------------------- | ------------------------------------------- |
| `manifest`, `home`, `apiCatalog`               | the current release, the API's own links    |
| `gods`, `god`, `items`, `item`                 | the catalogue                               |
| `patches`, `ranks`, `names`, `search`          | reference lists and search                  |
| `godStats`, `godStatsDetail`, `bulkGodDetails` | god stats                                   |
| `godRankStats`, `godMatchups`, `counterPicks`  | results by rank and by enemy god            |
| `itemStats`, `itemStatsDetail`, `aspectStats`  | item and aspect stats                       |
| `rankTrends`, `patchTrends`                    | trends                                      |
| `godRecentBuilds`, `bulkRecentBuilds`          | recent builds                               |
| `media`                                        | an image, by the URL a response gave        |
| `feedback`                                     | sends a problem report to the API operators |

To read several endpoints from one consistent data set, pass the manifest's `release`
to each. A pin stops working when the API moves on: the call then fails with the code
`release_expired`, and you read the manifest again.

Values the API may extend, such as a rank in a response, are typed as the known strings
or any other string. `isRank`, `isRole` and `isItemSlot` turn one into a filter value.

### Conditional requests

To check whether data you kept is still current, pass its `etag` as `ifNoneMatch`. The
result then has a `modified` field. Not modified is a normal result, not an error:

```ts
import type { ApiResponse, God, SmiteBrainClient } from "smitebrain-api";

async function refresh(client: SmiteBrainClient, saved: ApiResponse<God[]>) {
  const answer = await client.gods({ ifNoneMatch: saved.etag });
  return answer.modified ? answer : saved;
}
```

With `ifNoneMatch: null` no condition is sent, so the first read can use the same code.

### Errors

Every call rejects with a `ClientError`. Its `kind` tells the network being down from
the API saying no:

- `"api"`, `ApiError`: the API answered with a non-success status. It carries `code`,
  `status`, `title`, `detail`, `retryable`, `retryAfterMs`, `invalidParams` and `suggestions`.
- `"transport"`, `TransportError`: no complete answer. `reason` says what went wrong.
- `"decode"`, `DecodeError`: a success that is not the expected JSON. `path` says where.
- `"abort"`, `AbortError`: your `signal` was aborted. `cause` is the signal's reason.
- `"invalid-argument"`: a feedback report or opponent list the API would refuse. Nothing was sent.

```ts
import { ApiError, SmiteBrainClient } from "smitebrain-api";

const client = new SmiteBrainClient();
try {
  await client.god("achiles");
} catch (error) {
  if (!(error instanceof ApiError)) throw error;
  if (error.code === "rate_limited") console.log(`wait ${error.retryAfterMs} ms`);
  else
    console.log(
      error.message,
      error.suggestions.map((god) => god.name),
    );
}
```

### Automatic retry

Retry is off by default. To switch it on, say how many attempts one call may take:

```ts
const client = new SmiteBrainClient({ retry: { maxAttempts: 3, maxWaitMs: 10_000 } });
```

- Retried: a 429, any error the API flags `retryable`, a 502, 503 or 504 without the
  API's error body, and a request that got no complete answer.
- Never retried: other API errors, responses that cannot be decoded, aborted calls,
  redirect loops, URLs that cannot be requested, and feedback, which could be filed twice.
- The client waits as long as `Retry-After` asks. Without it, it backs off from
  `backoffMs` (500 ms), doubling.
- No wait exceeds `maxWaitMs` (60 seconds). If the API asks for longer, you get the
  error at once. When the attempts run out, you get the last error.

### Limits

The API allows 120 requests per minute per IP address, and 30 per minute shared by the bulk
endpoints: `gods`, `items`, `bulkGodDetails` and `bulkRecentBuilds`. Retries count.

### Aborting and timeouts

Every call takes a `signal`, which also ends a wait before a retry. An aborted call is
never retried, and that includes `AbortSignal.timeout()`. For a timeout per attempt that
can be retried, wrap `fetch`:

```ts
const client = new SmiteBrainClient({
  retry: { maxAttempts: 3 },
  fetch: (url, init) => {
    const signals = [AbortSignal.timeout(10_000)];
    if (init.signal) signals.push(init.signal);
    return fetch(url, { ...init, signal: AbortSignal.any(signals) });
  },
});
```

### Identifying your application

Requests carry a `User-Agent` naming this package, its version and its repository. Add your
application's name with `new SmiteBrainClient({ userAgentSuffix: "my-tier-list/1.2" })`.

### Browsers

The code uses only web standard APIs, but it is tested on Node, not in browsers. In a page
or worker the browser sends its own `User-Agent`, so the client leaves the header out and
`userAgentSuffix` has no effect. `ifNoneMatch` and `feedback` make the browser ask the API
for permission first (a CORS preflight). Whether the API grants it has not been checked.

## Development

```bash
npm ci
npm run check    # lint, type checks, tests, build and a smoke test of the build
npm run format
```

Tests use recorded API responses and a local server, so they need no network. To check the
decoders against a folder of full recordings too, set `SMITEBRAIN_SNAPSHOTS` to its path.

## Data licence and attribution

Stats come from SmiteBrain and are licensed CC BY 4.0. If you show them, credit
"Stats by smitebrain" with a link to <https://smitebrain.com>.

This project is not affiliated with or endorsed by SmiteBrain or Hi-Rez Studios.
SMITE game names, text and art belong to Hi-Rez Studios.

## Versioning

The package follows [Semantic Versioning](https://semver.org). While it is 0.x, a minor
version may break code. The API is in beta: fields it adds are ignored and values it adds are
passed through, but a field it removes is a decode error until this package is updated.

Changes are listed in [CHANGELOG.md](https://github.com/Dat-Boi-Joe/smitebrain-api-ts/blob/main/CHANGELOG.md).

## Releasing

For maintainers. Pushing a tag such as `v0.2.0` runs the release workflow: it checks that the
tag matches the package version, runs the checks, publishes to npm with
[trusted publishing](https://docs.npmjs.com/trusted-publishers) and creates a GitHub release
from the changelog. If npm already has the version, it only creates the GitHub release. A
published version cannot be replaced.

1. Run `npm version 0.2.0 --no-git-tag-version`, set the same version in `src/version.ts`, and
   give it a dated section in `CHANGELOG.md`.
2. Merge that to `main`.
3. Tag the merge commit and push the tag:

   ```bash
   git tag -a v0.2.0 -m "v0.2.0"
   git push origin v0.2.0
   ```

## Contributing

Contributions are welcome. See [CONTRIBUTING.md](https://github.com/Dat-Boi-Joe/smitebrain-api-ts/blob/main/CONTRIBUTING.md) for
the checks, testing approach and design rules.

## Licence

Licensed under either of [Apache License, Version 2.0](https://github.com/Dat-Boi-Joe/smitebrain-api-ts/blob/main/LICENSE-APACHE) or
[MIT licence](https://github.com/Dat-Boi-Joe/smitebrain-api-ts/blob/main/LICENSE-MIT) at your option.
