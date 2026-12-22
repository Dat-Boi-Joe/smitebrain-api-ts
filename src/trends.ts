import {
  array,
  envelope,
  map,
  nullable,
  number,
  object,
  openEnum,
  string,
  uint32,
} from "./decode.js";
import type {
  OpenEnum,
  PatchTrendsOrder,
  RankTrendsOrder,
  ReleaseOptions,
  Role,
} from "./filters.js";
import {
  type RankBreakdown,
  type RankFloor,
  type RankFloorSamples,
  type RoleOptions,
  type RoleOrMainOptions,
  type RowOptions,
  rankBreakdown,
  rankFloor,
  rankFloorSamples,
  type StatsContext,
  type StatsSample,
  statsContext,
  statsSample,
  type WindowOptions,
  type WindowScope,
  type WinRecord,
  windowScope,
  winRecord,
} from "./god-stats.js";
import { type RowCount, rowCount } from "./reference.js";

/** Optional filters for `client.rankTrends`. */
export interface RankTrendsOptions extends RoleOptions, WindowOptions, RowOptions, ReleaseOptions {
  /**
   * The games the Obsidian-only band and the Demigod+ band must each have for a
   * god to get a `bandDelta`, from 0 to 100,000. The API default is 50.
   */
  readonly minGames?: number | undefined;
  /** The order of the gods. The API default is most games first. */
  readonly order?: RankTrendsOrder | undefined;
}

/** How each god's results move up the ranks. */
export interface RankTrends {
  /** One entry per god with games in scope, in the requested order. */
  gods: RankTrend[];
  /** When these stats were computed, as an RFC 3339 timestamp. */
  computedAt: string | null;
  /** The role, window and minimum games the API applied. */
  scope: RankTrendsScope | null;
  /** The whole cohort at each rank floor. */
  sample: RankFloorSamples | null;
  /** How many gods passed the filters and how many were returned. */
  count: RowCount | null;
  /** Display names of the god IDs in this response, keyed by ID. */
  names: Record<string, string>;
}

/** What a rank trends response covers. */
export interface RankTrendsScope {
  /** The role counted, or `null` for all roles. */
  role: OpenEnum<Role> | null;
  /** The time window. */
  window: WindowScope;
  /** The games each end band needed for a `bandDelta`. */
  minGames: number;
}

/** One god's results by SR band and by rank floor. */
export type RankTrend = RankBreakdown;

/**
 * Optional filters for `client.patchTrends`. The endpoint always compares the
 * previous patch with the current one, so there is no window to choose.
 */
export interface PatchTrendsOptions extends RoleOrMainOptions, RowOptions, ReleaseOptions {
  /** Return only this god, by name, slug or ID, whatever `minGames` says. */
  readonly god?: string | undefined;
  /**
   * Keep only gods with at least this many games on each of the two patches,
   * from 0 to 100,000. The API default is 100.
   */
  readonly minGames?: number | undefined;
  /** The order of the gods. The API default is the biggest win-rate gains first. */
  readonly order?: PatchTrendsOrder | undefined;
}

/** How each god's results changed from the previous patch to the current one. */
export interface PatchTrends extends StatsContext {
  /** One entry per god that passed the filters. Empty when the previous patch has no stats. */
  gods: PatchTrend[];
  /** The rank, role and two patch windows the API compared. */
  scope: PatchTrendsScope | null;
  /** The whole cohort on the current patch. */
  sample: StatsSample | null;
  /** The whole cohort on the previous patch. `null` when that patch has no stats. */
  previousSample: StatsSample | null;
  /** How many gods passed the filters and how many were returned. */
  count: RowCount | null;
}

/** One god's results on the previous and the current patch. */
export interface PatchTrend {
  /** God ID, such as `"god_87"`. */
  god: string;
  /** The god's record on the previous patch. */
  previous: PatchTrendRecord;
  /** The god's record on the current patch. */
  current: PatchTrendRecord;
  /** The current win rate minus the previous one. `null` if either patch has no games. */
  winRateDelta: number | null;
  /** The current pick rate minus the previous one. `null` if either patch has no games. */
  pickRateDelta: number | null;
}

/** One god's record on one patch. */
export interface PatchTrendRecord extends WinRecord {
  /** The patch's ID, such as `"ob50"`. */
  patch: string;
  /** Estimated share of matches in which a qualifying player picked the god, from 0 to 1. */
  pickRate: number | null;
}

/** What a patch trends response covers. */
export interface PatchTrendsScope {
  /** The rank floor. */
  rank: RankFloor;
  /** The role counted, or `null` for all roles. For `"main"`, the role it resolved to. */
  role: OpenEnum<Role> | null;
  /** The current patch's window. */
  window: WindowScope;
  /** The previous patch's window. `null` when that patch has no stats. */
  previousWindow: WindowScope | null;
}

const rate = nullable(number);
const role = nullable(openEnum<OpenEnum<Role>>());

export const rankTrendsBody = envelope(
  array(rankBreakdown),
  object<Omit<RankTrends, "gods">>({
    computedAt: nullable(string),
    scope: nullable(object<RankTrendsScope>({ role, window: windowScope, minGames: uint32 })),
    sample: nullable(rankFloorSamples),
    count: nullable(rowCount),
    names: map(string),
  }),
  (gods, meta): RankTrends => ({ gods, ...meta }),
);

const patchRecord = object<PatchTrendRecord>({ ...winRecord, patch: string, pickRate: rate });

export const patchTrendsBody = envelope(
  array(
    object<PatchTrend>({
      god: string,
      previous: patchRecord,
      current: patchRecord,
      winRateDelta: rate,
      pickRateDelta: rate,
    }),
  ),
  object<Omit<PatchTrends, "gods">>({
    ...statsContext,
    scope: nullable(
      object<PatchTrendsScope>({
        rank: rankFloor,
        role,
        window: windowScope,
        previousWindow: nullable(windowScope),
      }),
    ),
    previousSample: nullable(statsSample),
    count: nullable(rowCount),
  }),
  (gods, meta): PatchTrends => ({ gods, ...meta }),
);
