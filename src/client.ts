import {
  type God,
  godBody,
  godsBody,
  type Item,
  type ItemDetail,
  itemBody,
  itemsBody,
} from "./catalogue.js";
import {
  type CounterPickList,
  type CounterPickOptions,
  counterPicksBody,
  type Opponents,
  opponents,
} from "./counter-picks.js";
import type { Decoder, Envelope } from "./decode.js";
import {
  type ApiCatalogResponse,
  type ApiHome,
  apiCatalogBody,
  homeBody,
  type Manifest,
  manifestBody,
} from "./discovery.js";
import { InvalidFeedbackError } from "./errors.js";
import {
  checkFeedback,
  type FeedbackReceipt,
  type FeedbackReport,
  receiptBody,
} from "./feedback.js";
import {
  type CallOptions,
  type ConditionalOptions,
  type Rank,
  type ReleaseOptions,
  type Role,
  windowValue,
} from "./filters.js";
import {
  type BulkGodDetailsOptions,
  bulkGodDetailsBody,
  type GodDetailsList,
  type GodMatchups,
  type GodMatchupsOptions,
  type GodRankStats,
  type GodRankStatsOptions,
  type GodStatsDetail,
  type GodStatsDetailOptions,
  type GodStatsList,
  type GodStatsOptions,
  godMatchupsBody,
  godRankStatsBody,
  godStatsBody,
  godStatsDetailBody,
} from "./god-stats.js";
import {
  type AspectStatsList,
  type AspectStatsOptions,
  aspectStatsBody,
  type ItemStatsDetail,
  type ItemStatsDetailOptions,
  type ItemStatsList,
  type ItemStatsOptions,
  itemStatsBody,
  itemStatsDetailBody,
} from "./item-stats.js";
import {
  type BulkRecentBuildsOptions,
  bulkRecentBuildsBody,
  type GodRecentBuilds,
  type GodRecentBuildsOptions,
  godRecentBuildsBody,
  type RecentBuildsList,
} from "./recent-builds.js";
import {
  type LadderRank,
  type NameEntry,
  namesBody,
  type Patch,
  patchesBody,
  type RanksOptions,
  ranksBody,
  type SearchOptions,
  type SearchResults,
  searchBody,
} from "./reference.js";
import {
  type ApiResponse,
  metadataOf,
  type ResponseMetadata,
  type Revalidated,
} from "./response.js";
import { type RetryPolicy, resolvePolicy, withRetry } from "./retry.js";
import {
  type FetchLike,
  type OutgoingRequest,
  readBytes,
  readError,
  readJson,
  send,
} from "./transport.js";
import {
  type PatchTrends,
  type PatchTrendsOptions,
  patchTrendsBody,
  type RankTrends,
  type RankTrendsOptions,
  rankTrendsBody,
} from "./trends.js";
import { DEFAULT_BASE_URL, DEFAULT_USER_AGENT } from "./version.js";

/** How to configure a {@link SmiteBrainClient}. Every field is optional. */
export interface ClientOptions {
  /** Send requests to a different server, such as a local mock. A trailing slash is ignored. */
  readonly baseUrl?: string | undefined;
  /**
   * Send requests through your own `fetch`, to control proxies, timeouts and so
   * on. It is called as `fetch(url, init)`; pass `init` on, `init.signal`
   * included. To give up on slow requests, combine the signal with
   * `AbortSignal.timeout()`: its `TimeoutError` counts as a transport failure
   * and can be retried. Without this, the global `fetch` is used.
   */
  readonly fetch?: FetchLike | undefined;
  /**
   * Your application's name, usually as `name/version`, appended to the
   * `User-Agent` so that it can be told apart from other users of this package.
   * Characters that are not printable ASCII are dropped.
   *
   * The `User-Agent` is not sent from a browser page or worker, where pages do
   * not control it and setting it can make the browser refuse the request.
   */
  readonly userAgentSuffix?: string | undefined;
  /**
   * Send a request that failed in a way that can clear by itself again. Without
   * this the client never retries. Every attempt counts toward the API's limits:
   * 120 requests per minute per IP address, and 30 per minute shared by the bulk
   * endpoints (`gods`, `items`, `bulkGodDetails` and `bulkRecentBuilds`).
   */
  readonly retry?: RetryPolicy | undefined;
}

/** A downloaded image, with what is needed to use, cache and revalidate it. */
export interface Media extends ResponseMetadata {
  /** The image, exactly as the server sent it. */
  bytes: Uint8Array;
  /** The `Content-Type` header, verbatim, such as `"image/png"`, if there was one. */
  contentType: string | null;
}

/** Either kind of call options, as the method implementations take them. */
type AnyCallOptions = CallOptions | ConditionalOptions;
/** What a method resolves to: which one depends on the options it was called with. */
type Outcome<T> = ApiResponse<T> | Revalidated<ApiResponse<T>>;
/** Query parameters in the order they are sent. Unset ones are left out. */
type Query = Readonly<Record<string, string | number | boolean | undefined>>;

/**
 * A client for the [SmiteBrain API](https://api.smitebrain.com/docs). No API
 * key is needed.
 *
 * Every method takes its required parameters as arguments and the optional ones
 * in one last object, together with an `AbortSignal` and `ifNoneMatch`. What is
 * left out is not sent, so the API's defaults apply. Methods reject with a
 * {@link ClientError}.
 *
 * ```ts
 * const client = new SmiteBrainClient();
 * const { data, release } = await client.godStats("master", { role: "jungle" });
 * ```
 *
 * Called with `ifNoneMatch`, a method resolves to a {@link Revalidated}:
 *
 * ```ts
 * const answer = await client.gods({ ifNoneMatch: saved.etag });
 * if (answer.modified) saved = answer;
 * ```
 */
export class SmiteBrainClient {
  readonly #fetch: FetchLike;
  readonly #baseUrl: string;
  readonly #headers: Readonly<Record<string, string>>;
  readonly #retry: ReturnType<typeof resolvePolicy> | undefined;

  constructor(options: ClientOptions = {}) {
    // Looked up on each call, and called as a plain function, as browsers require.
    this.#fetch = options.fetch ?? ((url, init) => globalThis.fetch(url, init));
    this.#baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, "");
    this.#headers = isBrowser() ? {} : { "User-Agent": userAgent(options.userAgentSuffix) };
    this.#retry = options.retry && resolvePolicy(options.retry);
  }

  /**
   * Fetch the API manifest: the current release, the available time windows, the
   * bulk download URLs and the licence terms.
   *
   * The API serves it `no-cache`, so read it again (about once a minute is
   * suggested) to notice a new release. Reading it with `ifNoneMatch` keeps that
   * cheap.
   *
   * ```ts
   * const manifest = await client.manifest();
   * const gods = await client.gods({ release: manifest.release });
   * ```
   */
  manifest(options?: CallOptions): Promise<ApiResponse<Manifest>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  manifest(options: ConditionalOptions): Promise<Revalidated<ApiResponse<Manifest>>>;
  async manifest(options: AnyCallOptions = {}): Promise<Outcome<Manifest>> {
    return this.#get(manifestBody, "/v1", {}, options);
  }

  /**
   * Fetch the API home: the API's name and stability level, where to start
   * reading, and the links to its documentation. The manifest is the better place
   * to learn the current release.
   */
  home(options?: ReleaseOptions & CallOptions): Promise<ApiResponse<ApiHome>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  home(options: ReleaseOptions & ConditionalOptions): Promise<Revalidated<ApiResponse<ApiHome>>>;
  async home(options: ReleaseOptions & AnyCallOptions = {}): Promise<Outcome<ApiHome>> {
    return this.#get(homeBody, "/", { release: options.release }, options);
  }

  /**
   * Fetch the full god catalogue in one call.
   *
   * This is a large response (close to 1 MB) and counts toward the bulk limit of
   * 30 requests per minute, so keep the result and revalidate it with
   * `ifNoneMatch` rather than fetching it repeatedly.
   */
  gods(options?: ReleaseOptions & CallOptions): Promise<ApiResponse<God[]>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  gods(options: ReleaseOptions & ConditionalOptions): Promise<Revalidated<ApiResponse<God[]>>>;
  async gods(options: ReleaseOptions & AnyCallOptions = {}): Promise<Outcome<God[]>> {
    return this.#get(godsBody, "/v1/gods", { release: options.release }, options);
  }

  /**
   * Fetch one god's full profile, the same {@link God} that {@link gods} lists.
   *
   * `god` is a god ID (`"god_87"`, the stable choice), a slug (`"thor"`), a name
   * (`"Hua Mulan"`), or whole words of a name that match one god only. Matching
   * ignores case, and the identifier is percent-encoded for you. It must not be
   * empty. One that matches no god fails with the code `not_found`.
   */
  god(god: string, options?: ReleaseOptions & CallOptions): Promise<ApiResponse<God>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  god(
    god: string,
    options: ReleaseOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<God>>>;
  async god(god: string, options: ReleaseOptions & AnyCallOptions = {}): Promise<Outcome<God>> {
    return this.#get(
      godBody,
      `/v1/gods/${pathSegment(god)}`,
      { release: options.release },
      options,
    );
  }

  /**
   * Fetch the full item catalogue in one call: every shop item, starter, relic,
   * curio, consumable, god-specific item and aspect, plus the reserved identity of
   * items removed from the game.
   *
   * This is a large response (about 300 kB) and counts toward the bulk limit of 30
   * requests per minute. For one item, use {@link item}.
   */
  items(options?: ReleaseOptions & CallOptions): Promise<ApiResponse<Item[]>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  items(options: ReleaseOptions & ConditionalOptions): Promise<Revalidated<ApiResponse<Item[]>>>;
  async items(options: ReleaseOptions & AnyCallOptions = {}): Promise<Outcome<Item[]>> {
    return this.#get(itemsBody, "/v1/items", { release: options.release }, options);
  }

  /**
   * Fetch one item, with the display names of the items its recipe refers to.
   *
   * `item` is an item ID (`"item_11"`) or aspect ID (`"aspect_14"`), a slug, the
   * exact display name, or whole words of a name that match one item only. When a
   * partial name was matched, `requested` says what it resolved to.
   */
  item(item: string, options?: ReleaseOptions & CallOptions): Promise<ApiResponse<ItemDetail>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  item(
    item: string,
    options: ReleaseOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<ItemDetail>>>;
  async item(
    item: string,
    options: ReleaseOptions & AnyCallOptions = {},
  ): Promise<Outcome<ItemDetail>> {
    return this.#get(
      itemBody,
      `/v1/items/${pathSegment(item)}`,
      { release: options.release },
      options,
    );
  }

  /**
   * Fetch every patch the API knows, newest first, with its dates and whether the
   * release has stats and recent builds for it.
   */
  patches(options?: ReleaseOptions & CallOptions): Promise<ApiResponse<Patch[]>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  patches(options: ReleaseOptions & ConditionalOptions): Promise<Revalidated<ApiResponse<Patch[]>>>;
  async patches(options: ReleaseOptions & AnyCallOptions = {}): Promise<Outcome<Patch[]>> {
    return this.#get(patchesBody, "/v1/patches", { release: options.release }, options);
  }

  /**
   * Fetch the ranked ladder, lowest rank first. Set `sr` to resolve a Skill
   * Rating to the ranks that contain it.
   */
  ranks(options?: RanksOptions & CallOptions): Promise<ApiResponse<LadderRank[]>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  ranks(
    options: RanksOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<LadderRank[]>>>;
  async ranks(options: RanksOptions & AnyCallOptions = {}): Promise<Outcome<LadderRank[]>> {
    return this.#get(ranksBody, "/v1/ranks", { release: options.release, sr: options.sr }, options);
  }

  /**
   * Search the catalogue by name or by effect words, such as `"anti heal"`. The
   * text is 1 to 128 characters. A search that matches nothing is not an error.
   *
   * ```ts
   * const found = await client.search("blood", { types: ["item", "aspect"] });
   * for (const match of found.data.matches) console.log(match.id, match.name);
   * ```
   */
  search(query: string, options?: SearchOptions & CallOptions): Promise<ApiResponse<SearchResults>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  search(
    query: string,
    options: SearchOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<SearchResults>>>;
  async search(
    query: string,
    options: SearchOptions & AnyCallOptions = {},
  ): Promise<Outcome<SearchResults>> {
    return this.#get(
      searchBody,
      "/v1/search",
      {
        q: query,
        type: options.types?.length ? options.types.join(",") : undefined,
        limit: options.limit,
        release: options.release,
      },
      options,
    );
  }

  /**
   * Fetch the name index: the ID, kind, slug and display name of every god, item
   * and aspect.
   */
  names(options?: ReleaseOptions & CallOptions): Promise<ApiResponse<NameEntry[]>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  names(
    options: ReleaseOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<NameEntry[]>>>;
  async names(options: ReleaseOptions & AnyCallOptions = {}): Promise<Outcome<NameEntry[]>> {
    return this.#get(namesBody, "/v1/names", { release: options.release }, options);
  }

  /**
   * Fetch god stats for one ranked Conquest cohort: every god with games at `rank`
   * and above, with its win rate, pick rate, roles and averages.
   *
   * The API assigns no tier or grade. For a tier list it suggests sorting by
   * `"winRateLowerBound"` with a minimum of 50 games.
   *
   * ```ts
   * const tierList = await client.godStats("master", {
   *   role: "jungle",
   *   sort: "winRateLowerBound",
   *   minGames: 50,
   * });
   * for (const row of tierList.data.gods) {
   *   console.log(tierList.data.names[row.god], row.winRateLowerBound, row.games);
   * }
   * ```
   */
  godStats(rank: Rank, options?: GodStatsOptions & CallOptions): Promise<ApiResponse<GodStatsList>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  godStats(
    rank: Rank,
    options: GodStatsOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<GodStatsList>>>;
  async godStats(
    rank: Rank,
    options: GodStatsOptions & AnyCallOptions = {},
  ): Promise<Outcome<GodStatsList>> {
    return this.#get(
      godStatsBody,
      "/v1/stats/gods",
      {
        rank,
        role: options.role,
        window: windowValue(options.window),
        sort: options.sort,
        minGames: options.minGames,
        limit: options.limit,
        release: options.release,
      },
      options,
    );
  }

  /**
   * Fetch one god's detailed stats: its totals, role breakdown and averages, plus
   * its results by aspect, by item and against enemy gods. `god` is an ID, slug or
   * name, as for {@link god}; the ID that answered is in `data.god.god`.
   *
   * By default the API returns the 10 most played rows of each list. The embedded
   * matchups are the most played enemies, not the best or worst ones: see
   * {@link godMatchups}.
   */
  godStatsDetail(
    god: string,
    rank: Rank,
    options?: GodStatsDetailOptions & CallOptions,
  ): Promise<ApiResponse<GodStatsDetail>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  godStatsDetail(
    god: string,
    rank: Rank,
    options: GodStatsDetailOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<GodStatsDetail>>>;
  async godStatsDetail(
    god: string,
    rank: Rank,
    options: GodStatsDetailOptions & AnyCallOptions = {},
  ): Promise<Outcome<GodStatsDetail>> {
    return this.#get(
      godStatsDetailBody,
      `/v1/stats/gods/${pathSegment(god)}`,
      {
        rank,
        role: options.role,
        window: windowValue(options.window),
        minGames: options.minGames,
        limit: options.limit,
        includeComponents: options.includeComponents,
        release: options.release,
      },
      options,
    );
  }

  /**
   * Fetch the detailed stats of every god in one call: what
   * {@link godStatsDetail} returns for one god, with every row of every list and
   * core items of every tier.
   *
   * This is a large response (several megabytes) and counts toward the bulk limit
   * of 30 requests per minute.
   */
  bulkGodDetails(
    rank: Rank,
    options?: BulkGodDetailsOptions & CallOptions,
  ): Promise<ApiResponse<GodDetailsList>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  bulkGodDetails(
    rank: Rank,
    options: BulkGodDetailsOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<GodDetailsList>>>;
  async bulkGodDetails(
    rank: Rank,
    options: BulkGodDetailsOptions & AnyCallOptions = {},
  ): Promise<Outcome<GodDetailsList>> {
    return this.#get(
      bulkGodDetailsBody,
      "/v1/stats/god-details",
      {
        rank,
        role: options.role,
        window: windowValue(options.window),
        minGames: options.minGames,
        limit: options.limit,
        release: options.release,
      },
      options,
    );
  }

  /**
   * Fetch one god's results by rank: in each exclusive SR band and at each rank
   * floor. `god` is an ID, slug or name, as for {@link god}.
   */
  godRankStats(
    god: string,
    options?: GodRankStatsOptions & CallOptions,
  ): Promise<ApiResponse<GodRankStats>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  godRankStats(
    god: string,
    options: GodRankStatsOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<GodRankStats>>>;
  async godRankStats(
    god: string,
    options: GodRankStatsOptions & AnyCallOptions = {},
  ): Promise<Outcome<GodRankStats>> {
    return this.#get(
      godRankStatsBody,
      `/v1/stats/gods/${pathSegment(god)}/ranks`,
      { role: options.role, window: windowValue(options.window), release: options.release },
      options,
    );
  }

  /**
   * Fetch one god's results against enemy gods, measured against its own win rate.
   * `god` is an ID, slug or name, as for {@link god}.
   *
   * By default the API returns the 5 worst matchups with at least 30 games over
   * the last 30 days: the god's counters.
   */
  godMatchups(
    god: string,
    rank: Rank,
    options?: GodMatchupsOptions & CallOptions,
  ): Promise<ApiResponse<GodMatchups>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  godMatchups(
    god: string,
    rank: Rank,
    options: GodMatchupsOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<GodMatchups>>>;
  async godMatchups(
    god: string,
    rank: Rank,
    options: GodMatchupsOptions & AnyCallOptions = {},
  ): Promise<Outcome<GodMatchups>> {
    return this.#get(
      godMatchupsBody,
      `/v1/stats/gods/${pathSegment(god)}/matchups`,
      {
        rank,
        role: options.role,
        window: windowValue(options.window),
        opponent: options.opponent,
        opponentRole: options.opponentRole,
        minGames: options.minGames,
        limit: options.limit,
        order: options.order,
        release: options.release,
      },
      options,
    );
  }

  /**
   * Fetch how items perform in each equipment slot for one ranked Conquest
   * cohort.
   */
  itemStats(
    rank: Rank,
    options?: ItemStatsOptions & CallOptions,
  ): Promise<ApiResponse<ItemStatsList>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  itemStats(
    rank: Rank,
    options: ItemStatsOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<ItemStatsList>>>;
  async itemStats(
    rank: Rank,
    options: ItemStatsOptions & AnyCallOptions = {},
  ): Promise<Outcome<ItemStatsList>> {
    return this.#get(
      itemStatsBody,
      "/v1/stats/items",
      {
        rank,
        role: options.role,
        window: windowValue(options.window),
        sort: options.sort,
        slot: options.slot,
        effect: options.effect,
        minGames: options.minGames,
        limit: options.limit,
        includeComponents: options.includeComponents,
        release: options.release,
      },
      options,
    );
  }

  /**
   * Fetch one item's place in the slots it is held in and the gods that hold it
   * most, or, for an aspect, its results next to the same god's without it. `item`
   * is an ID, slug or name, as for {@link item}.
   */
  itemStatsDetail(
    item: string,
    rank: Rank,
    options?: ItemStatsDetailOptions & CallOptions,
  ): Promise<ApiResponse<ItemStatsDetail>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  itemStatsDetail(
    item: string,
    rank: Rank,
    options: ItemStatsDetailOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<ItemStatsDetail>>>;
  async itemStatsDetail(
    item: string,
    rank: Rank,
    options: ItemStatsDetailOptions & AnyCallOptions = {},
  ): Promise<Outcome<ItemStatsDetail>> {
    return this.#get(
      itemStatsDetailBody,
      `/v1/stats/items/${pathSegment(item)}`,
      { rank, role: options.role, window: windowValue(options.window), release: options.release },
      options,
    );
  }

  /**
   * Fetch each aspect's results next to the same god's results without it.
   */
  aspectStats(
    rank: Rank,
    options?: AspectStatsOptions & CallOptions,
  ): Promise<ApiResponse<AspectStatsList>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  aspectStats(
    rank: Rank,
    options: AspectStatsOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<AspectStatsList>>>;
  async aspectStats(
    rank: Rank,
    options: AspectStatsOptions & AnyCallOptions = {},
  ): Promise<Outcome<AspectStatsList>> {
    return this.#get(
      aspectStatsBody,
      "/v1/stats/aspects",
      {
        rank,
        role: options.role,
        window: windowValue(options.window),
        god: options.god,
        order: options.order,
        minGames: options.minGames,
        limit: options.limit,
        release: options.release,
      },
      options,
    );
  }

  /**
   * Fetch the best picks for a role against one to five enemy gods. The default
   * window is the last 30 days.
   *
   * A blank name, or one with a comma, rejects with an `InvalidOpponentsError`
   * and nothing is sent. Use {@link opponents} for a list of unknown length.
   *
   * ```ts
   * const picks = await client.counterPicks("master", "mid", ["Achilles", "Thor"]);
   * ```
   */
  counterPicks(
    rank: Rank,
    role: Role,
    against: Opponents,
    options?: CounterPickOptions & CallOptions,
  ): Promise<ApiResponse<CounterPickList>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  counterPicks(
    rank: Rank,
    role: Role,
    against: Opponents,
    options: CounterPickOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<CounterPickList>>>;
  async counterPicks(
    rank: Rank,
    role: Role,
    against: Opponents,
    options: CounterPickOptions & AnyCallOptions = {},
  ): Promise<Outcome<CounterPickList>> {
    return this.#get(
      counterPicksBody,
      "/v1/stats/matchups",
      {
        rank,
        role,
        opponent: opponents(against).join(","),
        window: windowValue(options.window),
        order: options.order,
        minGames: options.minGames,
        limit: options.limit,
        release: options.release,
      },
      options,
    );
  }

  /**
   * Fetch how every god's results move up the ranks. The default window is the
   * last 30 days.
   */
  rankTrends(options?: RankTrendsOptions & CallOptions): Promise<ApiResponse<RankTrends>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  rankTrends(
    options: RankTrendsOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<RankTrends>>>;
  async rankTrends(options: RankTrendsOptions & AnyCallOptions = {}): Promise<Outcome<RankTrends>> {
    return this.#get(
      rankTrendsBody,
      "/v1/stats/ranks",
      {
        role: options.role,
        window: windowValue(options.window),
        minGames: options.minGames,
        limit: options.limit,
        order: options.order,
        release: options.release,
      },
      options,
    );
  }

  /**
   * Fetch how every god's results changed from the previous patch to the current
   * one, biggest win-rate gains first by default.
   */
  patchTrends(
    rank: Rank,
    options?: PatchTrendsOptions & CallOptions,
  ): Promise<ApiResponse<PatchTrends>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  patchTrends(
    rank: Rank,
    options: PatchTrendsOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<PatchTrends>>>;
  async patchTrends(
    rank: Rank,
    options: PatchTrendsOptions & AnyCallOptions = {},
  ): Promise<Outcome<PatchTrends>> {
    return this.#get(
      patchTrendsBody,
      "/v1/stats/patches",
      {
        rank,
        role: options.role,
        god: options.god,
        minGames: options.minGames,
        limit: options.limit,
        order: options.order,
        release: options.release,
      },
      options,
    );
  }

  /**
   * Fetch the recent builds of every god in one call.
   *
   * This is a very large response (over 10 MB) and counts toward the bulk limit of
   * 30 requests per minute. For one god, use {@link godRecentBuilds}.
   */
  bulkRecentBuilds(
    rank: Rank,
    options?: BulkRecentBuildsOptions & CallOptions,
  ): Promise<ApiResponse<RecentBuildsList>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  bulkRecentBuilds(
    rank: Rank,
    options: BulkRecentBuildsOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<RecentBuildsList>>>;
  async bulkRecentBuilds(
    rank: Rank,
    options: BulkRecentBuildsOptions & AnyCallOptions = {},
  ): Promise<Outcome<RecentBuildsList>> {
    return this.#get(
      bulkRecentBuildsBody,
      "/v1/recent-builds",
      { rank, role: options.role, window: windowValue(options.window), release: options.release },
      options,
    );
  }

  /**
   * Fetch what players of one god ended recent ranked matches holding, newest
   * first. `god` is an ID, slug or name, as for {@link god}.
   */
  godRecentBuilds(
    god: string,
    rank: Rank,
    options?: GodRecentBuildsOptions & CallOptions,
  ): Promise<ApiResponse<GodRecentBuilds>>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  godRecentBuilds(
    god: string,
    rank: Rank,
    options: GodRecentBuildsOptions & ConditionalOptions,
  ): Promise<Revalidated<ApiResponse<GodRecentBuilds>>>;
  async godRecentBuilds(
    god: string,
    rank: Rank,
    options: GodRecentBuildsOptions & AnyCallOptions = {},
  ): Promise<Outcome<GodRecentBuilds>> {
    return this.#get(
      godRecentBuildsBody,
      `/v1/recent-builds/${pathSegment(god)}`,
      {
        rank,
        role: options.role,
        window: windowValue(options.window),
        result: options.result,
        limit: options.limit,
        release: options.release,
      },
      options,
    );
  }

  /**
   * Fetch the API catalogue ([RFC 9727](https://www.rfc-editor.org/info/rfc9727)):
   * links to the API's description and documentation. It is not tied to a data
   * release, so it cannot be pinned and the result names none.
   */
  apiCatalog(options?: CallOptions): Promise<ApiCatalogResponse>;
  /** Fetch it only if it changed since `ifNoneMatch`. */
  apiCatalog(options: ConditionalOptions): Promise<Revalidated<ApiCatalogResponse>>;
  async apiCatalog(
    options: AnyCallOptions = {},
  ): Promise<ApiCatalogResponse | Revalidated<ApiCatalogResponse>> {
    const url = `${this.#baseUrl}/.well-known/api-catalog`;
    return this.#read(url, options, async (response) => ({
      data: await readJson(response, apiCatalogBody, options.signal),
      ...metadataOf(response.headers),
    }));
  }

  /**
   * Download an image by its URL, such as a god's `icon`.
   *
   * Pass a URL exactly as an API response gave it. It must be absolute: it is
   * requested as it is, without the base URL. Any HTTP or HTTPS host is allowed,
   * so do not pass a URL from a source you do not trust.
   *
   * The API lets images be cached for a day, so keep what you download.
   */
  media(url: string | URL, options?: CallOptions): Promise<Media>;
  /** Download it only if it changed since `ifNoneMatch`. */
  media(url: string | URL, options: ConditionalOptions): Promise<Revalidated<Media>>;
  async media(
    url: string | URL,
    options: AnyCallOptions = {},
  ): Promise<Media | Revalidated<Media>> {
    return this.#read(String(url), options, async (response) => ({
      bytes: await readBytes(response, options.signal),
      contentType: response.headers.get("content-type"),
      ...metadataOf(response.headers),
    }));
  }

  /**
   * Send a problem report to the API operators. Do not put credentials or
   * personal information in it.
   *
   * The report is checked against the API's limits first; one that breaks them
   * rejects with an `InvalidFeedbackError` and nothing is sent. Unlike every
   * other call, a report is never retried, whatever the retry policy says:
   * sending it again could file it twice.
   *
   * ```ts
   * await client.feedback({
   *   category: "wrong_data",
   *   summary: "Win rate looks too high",
   *   route: "/v1/stats/gods",
   * });
   * ```
   */
  async feedback(
    report: FeedbackReport,
    options: Pick<CallOptions, "signal"> = {},
  ): Promise<FeedbackReceipt> {
    const problem = checkFeedback(report);
    if (problem !== null) throw new InvalidFeedbackError(problem);
    const { summary, category, tool, route, details } = report;
    const request: OutgoingRequest = {
      url: `${this.#baseUrl}/v1/feedback`,
      method: "POST",
      headers: { ...this.#headers, "Content-Type": "application/json" },
      body: JSON.stringify({ summary, category, tool, route, details }),
    };
    const response = await send(this.#fetch, request, options.signal);
    if (!response.ok) throw await readError(response, options.signal);
    const { accepted } = await readJson(response, receiptBody, options.signal);
    return { accepted, rateLimitPolicy: metadataOf(response.headers).rateLimitPolicy };
  }

  /** Read an endpoint that answers with the API's `{ data, meta }` body. */
  #get<T>(
    body: Decoder<Envelope<T>>,
    path: string,
    query: Query,
    options: AnyCallOptions,
  ): Promise<Outcome<T>> {
    const parameters = new URLSearchParams();
    for (const [name, value] of Object.entries(query)) {
      if (value !== undefined) parameters.append(name, String(value));
    }
    const search = parameters.toString();
    return this.#read(
      `${this.#baseUrl}${path}${search && `?${search}`}`,
      options,
      async (response) => ({
        ...(await readJson(response, body, options.signal)),
        ...metadataOf(response.headers),
      }),
    );
  }

  /** Send a GET, with retries, and hand a success to `read`. */
  #read<R extends ResponseMetadata>(
    url: string,
    { signal, ifNoneMatch }: AnyCallOptions,
    read: (response: Response) => Promise<R>,
  ): Promise<R | Revalidated<R>> {
    const headers =
      ifNoneMatch == null ? this.#headers : { ...this.#headers, "If-None-Match": ifNoneMatch };
    return withRetry(this.#retry, signal, async () => {
      const response = await send(this.#fetch, { url, method: "GET", headers }, signal);
      if (response.status === 304 && ifNoneMatch != null) {
        return { modified: false, ...metadataOf(response.headers) };
      }
      if (!response.ok) throw await readError(response, signal);
      const result = await read(response);
      // `null` asks for a `Revalidated` too, only without a condition.
      return ifNoneMatch === undefined ? result : { ...result, modified: true };
    });
  }
}

/** `identifier` as one URL path segment: everything outside the unreserved characters is encoded. */
function pathSegment(identifier: string): string {
  let segment = "";
  for (const byte of new TextEncoder().encode(identifier)) {
    const character = String.fromCharCode(byte);
    segment += /[A-Za-z0-9._~-]/.test(character)
      ? character
      : `%${byte.toString(16).toUpperCase().padStart(2, "0")}`;
  }
  return segment;
}

function userAgent(suffix = ""): string {
  const printable = suffix.replace(/[^\x20-\x7e]/g, "").trim();
  return printable === "" ? DEFAULT_USER_AGENT : `${DEFAULT_USER_AGENT} ${printable}`;
}

/** Whether this is a browser page or worker, rather than a server-side runtime. */
function isBrowser(): boolean {
  const scope = globalThis as { document?: unknown; importScripts?: unknown };
  return typeof scope.document !== "undefined" || typeof scope.importScripts === "function";
}
