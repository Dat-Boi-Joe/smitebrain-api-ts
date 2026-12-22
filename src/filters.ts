import type { AnyString } from "./decode.js";

/**
 * A string enum in a response. The known values autocomplete, and a value the
 * API adds later still type-checks and is passed through as it was sent.
 */
export type OpenEnum<Known extends string> = Known | AnyString;

/** The rank floors, lowest first. */
export const RANKS = ["obsidian", "master", "demigod"] as const;

/**
 * A rank floor for stats: Obsidian (3,800 SR), Master (4,400 SR) or Demigod
 * (5,000 SR). Each rank includes all higher ranks; the API has no data below
 * Obsidian.
 */
export type Rank = (typeof RANKS)[number];

/** The Conquest roles. */
export const ROLES = ["solo", "jungle", "mid", "carry", "support"] as const;

/** A Conquest role, as a request filter. Responses use `OpenEnum<Role>`. */
export type Role = (typeof ROLES)[number];

/**
 * Which role's games to count for one god: a named role, or `"main"` for the
 * role it was played in most at Obsidian and above over the last 30 days. If
 * no main role is recorded, the API answers for all roles.
 */
export type RoleFilter = Role | "main";

/** The time windows that have a name of their own. */
export type NamedWindow = "current-patch" | "previous-patch" | "7d" | "14d" | "30d";

/**
 * The time window stats are computed over: a named window, or one patch by
 * its ID, such as `{ patch: "ob49" }`. The manifest lists the windows and
 * patch IDs the API currently serves.
 *
 * A patch ID is wrapped in an object so that a misspelt window name is a
 * compile error and not taken for a patch.
 */
export type StatsWindow = NamedWindow | { readonly patch: string };

/** The value of the `window` query parameter. */
export function windowValue(window: StatsWindow | undefined): string | undefined {
  return typeof window === "object" ? window.patch : window;
}

/** The field god stats are sorted by, always descending. */
export type GodStatsSort = "games" | "winRate" | "winRateLowerBound" | "pickRate";

/** The field item stats are sorted by, always descending. */
export type ItemStatsSort = "useRate" | "winRateLowerBound" | "winRate" | "games";

/** The equipment slots of item stats. */
export const ITEM_SLOTS = ["starter", "relic", "curio", "core", "unknown"] as const;

/**
 * The equipment slot item stats can be narrowed to. `"core"` is the six main
 * inventory slots, and `"unknown"` is items whose slot was not recorded.
 */
export type ItemSlot = (typeof ITEM_SLOTS)[number];

/**
 * The order of aspect stats: most used first, or the aspects that gain
 * (`"best"`) or lose (`"worst"`) the most against the god's no-aspect win rate.
 */
export type AspectStatsOrder = "most-used" | "best" | "worst";

/**
 * How a god's matchups are picked and ordered: only enemies it does worse
 * against than usual (`"worst"`, its counters), only those it does better
 * against (`"best"`), or every enemy, most games first (`"most-played"`).
 */
export type MatchupOrder = "worst" | "best" | "most-played";

/**
 * The order of counter-picks: highest lower bound of the matchup win rate
 * first (`"best"`), or largest gain over the pick's own win rate (`"delta"`).
 */
export type CounterPickOrder = "best" | "delta";

/**
 * The order of rank trends: most games first, or largest (`"rise"`) or
 * smallest (`"fall"`) band delta first. Rise and fall leave out gods without a
 * band delta.
 */
export type RankTrendsOrder = "games" | "rise" | "fall";

/** The order of patch trends: biggest gains, biggest drops or most games first. */
export type PatchTrendsOrder = "rise" | "fall" | "most-played";

/** A match result to filter recent builds by. */
export type BuildResultFilter = "win" | "loss";

/**
 * A kind of catalogue record. As a search filter, `"item"` means ordinary
 * shop items only, not starters, relics, curios, consumables or god items.
 */
export type RecordType = "god" | EquipmentType;

/** A kind of equipment: everything in the item catalogue, aspects included. */
export type EquipmentType =
  "item" | "starter" | "relic" | "curio" | "consumable" | "god-item" | "aspect";

/** Whether a string, such as a ladder rank's `statsRank`, can be used as a rank filter. */
export function isRank(value: unknown): value is Rank {
  return (RANKS as readonly unknown[]).includes(value);
}

/** Whether a string, such as a role from a response, can be used as a role filter. */
export function isRole(value: unknown): value is Role {
  return (ROLES as readonly unknown[]).includes(value);
}

/** Whether a string, such as a slot from a response, can be used as a slot filter. */
export function isItemSlot(value: unknown): value is ItemSlot {
  return (ITEM_SLOTS as readonly unknown[]).includes(value);
}

/** Options for one call that do not change what is asked for. */
export interface CallOptions {
  /**
   * Cancels the call, including while it waits to retry. The call then
   * rejects with an `AbortError` and is not retried.
   */
  readonly signal?: AbortSignal | undefined;
  /** Not set: the call resolves to the data. See {@link ConditionalOptions}. */
  readonly ifNoneMatch?: undefined;
}

/** Options that make a call conditional on the data having changed. */
export interface ConditionalOptions {
  /** Cancels the call, as {@link CallOptions.signal} does. */
  readonly signal?: AbortSignal | undefined;
  /**
   * The `etag` of a response you kept, verbatim (quotes included), from the
   * same call with the same parameters. The call resolves to a `Revalidated`:
   * fresh data, or not modified when what you hold is still current.
   *
   * `null` sends no condition, so the data is always fresh. It lets you pass a
   * stored `etag` along without checking whether there was one.
   */
  readonly ifNoneMatch: string | null;
}

/** Options shared by every endpoint that serves release data. */
export interface ReleaseOptions {
  /**
   * Pin the request to this release ID, as read from the manifest, so that
   * several requests return one consistent data set. Unpinned, the API answers
   * from its current release. Once the API moves on, a pinned request fails
   * with the code `release_expired` (HTTP 410): read the manifest again.
   */
  readonly release?: string | undefined;
}
