import {
  array,
  envelope,
  type Fields,
  list,
  map,
  nullable,
  number,
  object,
  openEnum,
  string,
  uint,
  uint32,
  withDefault,
} from "./decode.js";
import type {
  EquipmentType,
  GodStatsSort,
  MatchupOrder,
  NamedWindow,
  OpenEnum,
  Rank,
  ReleaseOptions,
  Role,
  RoleFilter,
  StatsWindow,
} from "./filters.js";
import { type RowCount, rowCount } from "./reference.js";

/** A win record over some player-games. Rates are from 0 to 1, and `null` with no games. */
export interface WinRecord {
  /** Player-games that pass the filters. */
  games: number;
  /** How many of those games were won. */
  wins: number;
  /** Wins divided by games. */
  winRate: number | null;
  /**
   * Lower end of the win rate's 95% Wilson interval. It discounts small
   * samples, so rank a tier list by it.
   */
  winRateLowerBound: number | null;
  /** Upper end of the win rate's 95% Wilson interval. */
  winRateUpperBound: number | null;
}

/** The size and overall result of a stats cohort. */
export interface StatsSample {
  /** Matches with at least one qualifying player. */
  matches: number;
  /** Qualifying player-games. */
  games: number;
  /** How many of those games were won. */
  wins: number;
  /**
   * The cohort's win rate, from 0 to 1. It tends to sit above one half,
   * because players at or above the rank floor also beat players below it.
   */
  winRate: number | null;
  /** Estimated qualifying players per match. Pick rates are scaled by it. */
  playersPerMatch: number;
}

/** What most stats responses say about the cohort they were computed from. */
export interface StatsContext {
  /** When these stats were computed, as an RFC 3339 timestamp. */
  computedAt: string | null;
  /** The whole cohort the rows are drawn from. */
  sample: StatsSample | null;
  /** Display names of the IDs in this response, keyed by ID. */
  names: Record<string, string>;
}

/** Filters for one role, or all of them. */
export interface RoleOptions {
  /** Count only games played in this role. The API default is all roles. */
  readonly role?: Role | undefined;
}

/** Filters for one role, the god's main role, or all of them. */
export interface RoleOrMainOptions {
  /**
   * Count only games played in this role, or in the god's main role. The API
   * default is all roles. Where a request can cover every god, the API accepts
   * `"main"` only together with `god`.
   */
  readonly role?: RoleFilter | undefined;
}

/** The time window to compute stats over. */
export interface WindowOptions {
  /**
   * The time window. The API default is the current patch, except for matchups,
   * counter-picks, rank trends and recent builds, where it is the last 30 days.
   */
  readonly window?: StatsWindow | undefined;
}

/** Which rows of a list to return. */
export interface RowOptions {
  /**
   * Keep only rows with at least this many games, from 0 to 100,000. The API
   * default depends on the endpoint.
   */
  readonly minGames?: number | undefined;
  /**
   * Return at most this many rows, from 1 to 500. The API default is every
   * row, unless the endpoint says otherwise.
   */
  readonly limit?: number | undefined;
}

/** Optional filters for `client.godStats`. */
export interface GodStatsOptions extends RoleOptions, WindowOptions, RowOptions, ReleaseOptions {
  /** The field to sort by, descending. The API default is games. */
  readonly sort?: GodStatsSort | undefined;
}

/** God stats for one ranked Conquest cohort. */
export interface GodStatsList extends StatsContext {
  /** One entry per god with games in scope, in the requested sort order. */
  gods: GodStats[];
  /** How many gods passed the filters and how many were returned. */
  count: RowCount | null;
}

/** How one god performs in a stats cohort. */
export interface GodStats extends WinRecord {
  /** God ID, such as `"god_87"`. */
  god: string;
  /** Estimated share of matches in which a qualifying player picked the god, from 0 to 1. */
  pickRate: number | null;
  /** The god's results in each role, most played first. The role filter does not narrow this. */
  roles: GodRoleStats[];
  /** Per-game averages. */
  averages: StatAverages;
}

/** A god's results in one role. */
export interface GodRoleStats extends WinRecord {
  /** The role. */
  role: OpenEnum<Role>;
  /** This role's share of the god's games with a known role, from 0 to 1. */
  share: number | null;
}

/** Averages per player-game that reports the metric. `null` means no game reported it. */
export interface StatAverages {
  kills: number | null;
  deaths: number | null;
  assists: number | null;
  /** Damage dealt to players. */
  damage: number | null;
  damageMitigated: number | null;
  damageTaken: number | null;
}

/** Optional filters for `client.godStatsDetail`. */
export interface GodStatsDetailOptions
  extends RoleOrMainOptions,
    WindowOptions,
    RowOptions,
    ReleaseOptions {
  /** Return at most this many rows in each list, from 1 to 500. The API default is 10. */
  readonly limit?: number | undefined;
  /**
   * Whether the core item list includes items below tier 3, which are
   * components of finished items. The API default is `false`.
   */
  readonly includeComponents?: boolean | undefined;
}

/**
 * Optional filters for `client.bulkGodDetails`. `minGames` and `limit` apply to
 * the lists of each god; they do not remove gods.
 */
export interface BulkGodDetailsOptions
  extends RoleOptions,
    WindowOptions,
    RowOptions,
    ReleaseOptions {}

/** One god's detailed stats. */
export interface GodStatsDetail extends StatsContext {
  /** The god's totals and its aspect, item and matchup lists. */
  god: GodDetail;
  /** For each list, how many rows passed the filters and how many were returned. */
  count: GodDetailCounts | null;
}

/** Detailed stats for every god of one ranked Conquest cohort. */
export interface GodDetailsList extends StatsContext {
  /** One entry per god with games in scope, most played first. */
  gods: GodDetail[];
  /** How many gods have games in scope and how many were returned. */
  count: RowCount | null;
}

/**
 * A god's totals with its aspect, item and matchup lists, each sorted by
 * games, most first. A known god without games in scope has zero counts,
 * `null` rates and empty lists.
 */
export interface GodDetail extends GodStats {
  /** Results with each aspect, and with confirmed no aspect. */
  aspects: GodAspectStats[];
  /** Games in which the aspect choice is unknown. They are in no row of `aspects`. */
  unknownAspectGames: number;
  /** Starter items. A starter and its upgrade share one row. */
  starters: GodStarterStats[];
  /** Relics. */
  relics: GodItemStats[];
  /** Curios. */
  curios: GodItemStats[];
  /**
   * Items held in the six main inventory slots at match end. For one god the
   * API leaves out items below tier 3 unless `includeComponents` asks for them.
   * The bulk details keep every tier.
   */
  core: GodCoreItemStats[];
  /** Results against enemy gods. Each `delta` is against this god's own `winRate`. */
  matchups: MatchupStats[];
}

/** A god's results with one aspect, or with confirmed no aspect. */
export interface GodAspectStats extends WinRecord {
  /** Aspect ID, such as `"aspect_27"`. `null` is the row for confirmed no aspect. */
  aspect: string | null;
  /** Share of the god's games played with this aspect, from 0 to 1. */
  useRate: number | null;
}

/** A god's results with one relic or curio. */
export interface GodItemStats extends WinRecord {
  /** Item ID, such as `"item_101"`. */
  item: string;
  /** Share of the god's games with this item in the slot, from 0 to 1. */
  useRate: number | null;
}

/** A god's results with one starter. Its upgrade is folded into the same row. */
export interface GodStarterStats extends GodItemStats {
  /** Item ID of the upgraded starter, or `null` if it has no upgrade. */
  upgradesTo: string | null;
  /** How many of the games ended holding the upgraded starter. */
  upgradedGames: number;
}

/** A god's results with one item in its main inventory. */
export interface GodCoreItemStats extends GodItemStats {
  /** What the catalogue says the item is. */
  type: OpenEnum<EquipmentType>;
  /** Shop tier. Tier 3 items are finished; lower tiers are components. */
  tier: number | null;
}

/** A god's results against one enemy god, whatever the enemy's own rank or role. */
export interface MatchupStats extends WinRecord {
  /** God ID of the enemy, such as `"god_83"`. */
  opponent: string;
  /** The matchup's win rate minus the god's own in the same scope, from -1 to 1. */
  delta: number | null;
  /** The enemy god's most played role at this rank and window, if known. */
  opponentRole: OpenEnum<Role> | null;
}

/** Row counts for each list of a {@link GodDetail}. */
export interface GodDetailCounts {
  aspects: RowCount;
  starters: RowCount;
  relics: RowCount;
  curios: RowCount;
  core: RowCount;
  matchups: RowCount;
}

/** Optional filters for `client.godMatchups`. */
export interface GodMatchupsOptions
  extends RoleOrMainOptions,
    WindowOptions,
    RowOptions,
    ReleaseOptions {
  /** An enemy god, by ID, slug or name, returned even if it has fewer games than `minGames`. */
  readonly opponent?: string | undefined;
  /** Keep only enemy gods whose most played role, at this rank and window, is this one. */
  readonly opponentRole?: Role | undefined;
  /** Keep only pairs with at least this many games, from 0 to 100,000. The API default is 30. */
  readonly minGames?: number | undefined;
  /** Return at most this many matchups, from 1 to 500. The API default is 5. */
  readonly limit?: number | undefined;
  /** Which matchups to return and in what order. The API default is `"worst"`. */
  readonly order?: MatchupOrder | undefined;
}

/** One god's matchups, measured against the god's own win rate. */
export interface GodMatchups extends StatsContext {
  /** God ID of the god that answered, such as `"god_18"`. */
  god: string;
  /** The god's own record in the same scope, which each `delta` is measured against. */
  baseline: MatchupBaseline;
  /** The god's results against enemy gods, in the requested order. */
  matchups: MatchupStats[];
  /** How many matchups passed the filters and how many were returned. */
  count: RowCount | null;
}

/** A god's overall record in the scope its matchups are measured in. */
export type MatchupBaseline = Pick<WinRecord, "games" | "wins" | "winRate">;

/** Optional filters for `client.godRankStats`. */
export interface GodRankStatsOptions extends RoleOrMainOptions, WindowOptions, ReleaseOptions {}

/**
 * One god's results by rank. `bands` splits its games into SR ranges that do
 * not overlap; `floors` gives the same games as the rank floors the other stats
 * endpoints filter by, where each floor includes every higher rank.
 */
export interface GodRankStats extends RankBreakdown {
  /** When these stats were computed, as an RFC 3339 timestamp. */
  computedAt: string | null;
  /** The whole cohort at each rank floor. */
  sample: RankFloorSamples | null;
  /** Display names of the god IDs in this response, keyed by ID. */
  names: Record<string, string>;
}

/** A god's results by SR band and by rank floor. */
export interface RankBreakdown {
  /** God ID, such as `"god_18"`. */
  god: string;
  /** The god's results in each exclusive SR band, lowest band first. */
  bands: RankBandStats[];
  /**
   * The Demigod+ band's win rate minus the Obsidian-only band's, from -1 to 1:
   * positive when the god does better at higher ranks. `null` unless both bands
   * have a win rate and the minimum number of games (50 by default).
   */
  bandDelta: number | null;
  /** The god's results at each rank floor, lowest floor first. */
  floors: RankFloorStats[];
}

/** A god's results in one exclusive SR band. */
export interface RankBandStats extends WinRecord {
  /** Which band this is. `"demigod-plus"` includes Deity. */
  band: OpenEnum<"obsidian-only" | "master-only" | "demigod-plus">;
  /** Lowest SR in the band. */
  minSr: number;
  /** Highest SR in the band. `null` for the top band. */
  maxSr: number | null;
}

/** A god's results at one rank floor, which includes every higher rank. */
export interface RankFloorStats extends WinRecord {
  /** The rank floor. */
  rank: RankFloor;
  /** Estimated share of matches in which a player at or above the floor picked the god. */
  pickRate: number | null;
}

/** A rank floor, as responses name it: the rank and every rank above it. */
export interface RankFloor {
  /** Rank ID, such as `"master"`. */
  id: OpenEnum<Rank>;
  /** Lowest SR included. */
  minSr: number;
}

/** The whole cohort at each rank floor: every god's games. Index it with a `Rank`. */
export type RankFloorSamples = Record<Rank, StatsSample>;

/** The time window a response was computed over, with its dates and patches. */
export interface WindowScope {
  /** The window the request selected: a named window or a patch ID. */
  id: OpenEnum<NamedWindow>;
  /** The patch the window selects, such as `"ob50"`. `null` for a window of days. */
  patch: string | null;
  /** The inclusive start of the window, as an RFC 3339 timestamp in UTC. */
  startsAt: string;
  /**
   * The exclusive end of the window, as an RFC 3339 timestamp in UTC. For a
   * window that is still open, this is when the data was computed.
   */
  endsAt: string;
  /** The IDs of the patches the window covers, oldest first. */
  patches: string[];
}

const rate = nullable(number);

export const winRecord: Fields<WinRecord> = {
  games: uint,
  wins: uint,
  winRate: rate,
  winRateLowerBound: rate,
  winRateUpperBound: rate,
};

export const statsSample = object<StatsSample>({
  matches: uint,
  games: uint,
  wins: uint,
  winRate: rate,
  playersPerMatch: number,
});

export const statsContext: Fields<StatsContext> = {
  computedAt: nullable(string),
  sample: nullable(statsSample),
  names: map(string),
};

/** The `meta` of a stats list: its context and row count. */
export const countedContext = object<StatsContext & { count: RowCount | null }>({
  ...statsContext,
  count: nullable(rowCount),
});

export const godRoleStats = object<GodRoleStats>({
  ...winRecord,
  role: openEnum<OpenEnum<Role>>(),
  share: rate,
});

const godStats: Fields<GodStats> = {
  ...winRecord,
  god: string,
  pickRate: rate,
  roles: list(godRoleStats),
  averages: withDefault(
    object<StatAverages>({
      kills: rate,
      deaths: rate,
      assists: rate,
      damage: rate,
      damageMitigated: rate,
      damageTaken: rate,
    }),
    () => ({
      kills: null,
      deaths: null,
      assists: null,
      damage: null,
      damageMitigated: null,
      damageTaken: null,
    }),
  ),
};

export const matchupStats = object<MatchupStats>({
  ...winRecord,
  opponent: string,
  delta: rate,
  opponentRole: nullable(openEnum<OpenEnum<Role>>()),
});

const itemStats: Fields<GodItemStats> = { ...winRecord, item: string, useRate: rate };

const godDetail = object<GodDetail>({
  ...godStats,
  aspects: list(object<GodAspectStats>({ ...winRecord, aspect: nullable(string), useRate: rate })),
  unknownAspectGames: withDefault(uint, () => 0),
  starters: list(
    object<GodStarterStats>({
      ...itemStats,
      upgradesTo: nullable(string),
      upgradedGames: withDefault(uint, () => 0),
    }),
  ),
  relics: list(object(itemStats)),
  curios: list(object(itemStats)),
  core: list(
    object<GodCoreItemStats>({
      ...itemStats,
      type: openEnum<OpenEnum<EquipmentType>>(),
      tier: nullable(uint32),
    }),
  ),
  matchups: list(matchupStats),
});

export const rankFloor = object<RankFloor>({ id: openEnum<OpenEnum<Rank>>(), minSr: uint32 });

export const rankFloorSamples = object<RankFloorSamples>({
  obsidian: statsSample,
  master: statsSample,
  demigod: statsSample,
});

export const windowScope = object<WindowScope>({
  id: openEnum<WindowScope["id"]>(),
  patch: nullable(string),
  startsAt: string,
  endsAt: string,
  patches: list(string),
});

export const rankBreakdown = object<RankBreakdown>({
  god: string,
  bands: list(
    object<RankBandStats>({
      ...winRecord,
      band: openEnum<RankBandStats["band"]>(),
      minSr: uint32,
      maxSr: nullable(uint32),
    }),
  ),
  bandDelta: rate,
  floors: list(object<RankFloorStats>({ ...winRecord, rank: rankFloor, pickRate: rate })),
});

export const godStatsBody = envelope(
  array(object(godStats)),
  countedContext,
  (gods, meta): GodStatsList => ({ gods, ...meta }),
);

export const godStatsDetailBody = envelope(
  godDetail,
  object<Omit<GodStatsDetail, "god">>({
    ...statsContext,
    count: nullable(
      object<GodDetailCounts>({
        aspects: rowCount,
        starters: rowCount,
        relics: rowCount,
        curios: rowCount,
        core: rowCount,
        matchups: rowCount,
      }),
    ),
  }),
  (god, meta): GodStatsDetail => ({ god, ...meta }),
);

export const bulkGodDetailsBody = envelope(
  array(godDetail),
  countedContext,
  (gods, meta): GodDetailsList => ({ gods, ...meta }),
);

export const godMatchupsBody = envelope(
  object<Pick<GodMatchups, "god" | "baseline" | "matchups">>({
    god: string,
    baseline: object<MatchupBaseline>({ games: uint, wins: uint, winRate: rate }),
    matchups: list(matchupStats),
  }),
  countedContext,
  (data, meta): GodMatchups => ({ ...data, ...meta }),
);

export const godRankStatsBody = envelope(
  rankBreakdown,
  object<Omit<GodRankStats, keyof RankBreakdown>>({
    computedAt: nullable(string),
    sample: nullable(rankFloorSamples),
    names: map(string),
  }),
  (data, meta): GodRankStats => ({ ...data, ...meta }),
);
