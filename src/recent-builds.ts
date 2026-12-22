import {
  array,
  boolean,
  envelope,
  list,
  map,
  nullable,
  object,
  openEnum,
  string,
  uint,
  uint32,
  withDefault,
} from "./decode.js";
import type {
  BuildResultFilter,
  EquipmentType,
  OpenEnum,
  ReleaseOptions,
  Role,
  RoleFilter,
  StatsWindow,
} from "./filters.js";
import {
  type RankFloor,
  type RoleOptions,
  type RoleOrMainOptions,
  rankFloor,
  type WindowScope,
  windowScope,
} from "./god-stats.js";

/** The time window to list builds from. */
interface BuildWindowOptions {
  /**
   * The time window the matches were played in. The API default is the last 30
   * days, which is also the longest: builds are not kept longer. A patch works
   * only if it still has kept builds.
   */
  readonly window?: StatsWindow | undefined;
}

/** Optional filters for `client.bulkRecentBuilds`. */
export interface BulkRecentBuildsOptions extends RoleOptions, BuildWindowOptions, ReleaseOptions {}

/** Optional filters for `client.godRecentBuilds`. */
export interface GodRecentBuildsOptions
  extends RoleOrMainOptions,
    BuildWindowOptions,
    ReleaseOptions {
  /** Keep only builds from wins, or only from losses. The API default is both. */
  readonly result?: BuildResultFilter | undefined;
  /** Return at most this many builds, newest first, from 1 to 500. */
  readonly limit?: number | undefined;
}

/** What a recent-builds response says about its builds. */
export interface BuildsContext {
  /** When the builds were computed, as an RFC 3339 timestamp. */
  computedAt: string | null;
  /** The rank, role, window and result the builds were selected by. */
  scope: BuildScope | null;
  /** How many builds matched and were returned, across all gods in the response. */
  count: BuildCount | null;
  /** Display names of the god, item and aspect IDs in this response, keyed by ID. */
  names: Record<string, string>;
}

/** The recent builds of one god. */
export interface GodBuilds {
  /** God ID, such as `"god_18"`. */
  god: string;
  /** The god's builds, newest first. */
  builds: RecentBuild[];
}

/** One god's recent builds. */
export interface GodRecentBuilds extends GodBuilds, BuildsContext {}

/** Recent builds of every god. */
export interface RecentBuildsList extends BuildsContext {
  /** One entry per god with kept builds. */
  gods: GodBuilds[];
}

/**
 * What one player ended one finished ranked Conquest match holding, and who
 * they played against. Builds carry no player name, match ID, exact time or SR.
 */
export interface RecentBuild {
  /** The UTC date the match started, such as `"2026-12-17"`. */
  playedOn: string;
  /** ID of the patch the match was played on. `null` outside known patch dates. */
  patch: string | null;
  /** The role the god was played in. */
  role: OpenEnum<Role>;
  /** Whether the god's team won. */
  result: OpenEnum<BuildResultFilter>;
  /**
   * Aspect ID, such as `"aspect_27"`. `null` means no aspect when `aspectKnown`
   * is `true`, and an unknown one when it is `false`.
   */
  aspect: string | null;
  /** `false` when the aspect was not reported or could not be identified. */
  aspectKnown: boolean;
  /**
   * The equipment held at the end of the match, in display order: the aspect,
   * the starter, the relic, the main inventory, then curios. Unknown slots come
   * last. This is not the order the items were bought in.
   */
  equipment: BuildEquipment[];
  /** God IDs of the known enemy gods, lowest ID number first. */
  opponents: string[];
}

/** One equipment slot of a {@link RecentBuild} and the item in it. */
export interface BuildEquipment {
  /** The slot. `"unknown"` means the match report did not identify it. */
  slot: OpenEnum<"starter" | "relic" | "aspect" | "core" | "curio" | "unknown">;
  /**
   * Display position within the inventory: main items start at 1; Vulcan mods
   * and curios follow at 7, or after the last main item. `null` for other slots
   * and for derived equipment. It is not the purchase order.
   */
  position: number | null;
  /** Item or aspect ID. `null` means the item in the slot was not identified. */
  item: string | null;
  /** What the catalogue says the item is, if known. */
  type: OpenEnum<EquipmentType> | null;
  /** Shop tier, if the item is known and has one. */
  tier: number | null;
  /** `true` for equipment the god granted rather than the player bought. */
  derived: boolean;
}

/** The rank, role, window and result recent builds were selected by. */
export interface BuildScope {
  /** The rank floor. */
  rank: RankFloor;
  /** The role, or `null` for all roles. For `"main"`, the role it resolved to. */
  role: OpenEnum<Role> | null;
  /** `"main"` when the request asked for the god's main role. */
  roleRequested: OpenEnum<RoleFilter> | null;
  /** The time window. It ends at the publication cutoff or the end of the patch. */
  window: WindowScope;
  /** The result filter the request set, if any. */
  result: OpenEnum<BuildResultFilter> | null;
}

/** How many builds, not gods, a recent-builds response matched and returned. */
export interface BuildCount {
  /** Kept builds that passed the filters, before the limit. */
  matched: number;
  /** Builds returned after the limit, across all gods in the response. */
  returned: number;
  /** The most builds the API keeps per god, rank floor and role. */
  kept: number;
}

const godBuilds = object<GodBuilds>({
  god: string,
  builds: array(
    object<RecentBuild>({
      playedOn: string,
      patch: nullable(string),
      role: openEnum<OpenEnum<Role>>(),
      result: openEnum<OpenEnum<BuildResultFilter>>(),
      aspect: nullable(string),
      aspectKnown: boolean,
      equipment: list(
        object<BuildEquipment>({
          slot: openEnum<BuildEquipment["slot"]>(),
          position: nullable(uint32),
          item: nullable(string),
          type: nullable(openEnum<OpenEnum<EquipmentType>>()),
          tier: nullable(uint32),
          derived: withDefault(boolean, () => false),
        }),
      ),
      opponents: list(string),
    }),
  ),
});

const buildsContext = object<BuildsContext>({
  computedAt: nullable(string),
  scope: nullable(
    object<BuildScope>({
      rank: rankFloor,
      role: nullable(openEnum<OpenEnum<Role>>()),
      roleRequested: nullable(openEnum<OpenEnum<RoleFilter>>()),
      window: windowScope,
      result: nullable(openEnum<OpenEnum<BuildResultFilter>>()),
    }),
  ),
  count: nullable(object<BuildCount>({ matched: uint, returned: uint, kept: uint })),
  names: map(string),
});

export const godRecentBuildsBody = envelope(
  godBuilds,
  buildsContext,
  (data, meta): GodRecentBuilds => ({ ...data, ...meta }),
);

export const bulkRecentBuildsBody = envelope(
  array(godBuilds),
  buildsContext,
  (gods, meta): RecentBuildsList => ({ gods, ...meta }),
);
