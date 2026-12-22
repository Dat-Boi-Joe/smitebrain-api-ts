import { type RequestedItem, requestedItem } from "./catalogue.js";
import {
  array,
  envelope,
  type Fields,
  list,
  nullable,
  number,
  object,
  openEnum,
  string,
  uint,
  uint32,
} from "./decode.js";
import type {
  AspectStatsOrder,
  EquipmentType,
  ItemSlot,
  ItemStatsSort,
  OpenEnum,
  ReleaseOptions,
} from "./filters.js";
import {
  countedContext,
  type RoleOptions,
  type RoleOrMainOptions,
  type RowOptions,
  type StatsContext,
  statsContext,
  type WindowOptions,
  type WinRecord,
  winRecord,
} from "./god-stats.js";
import { type RowCount, rowCount } from "./reference.js";

/** Optional filters for `client.itemStats`. */
export interface ItemStatsOptions extends RoleOptions, WindowOptions, RowOptions, ReleaseOptions {
  /** The field to sort by, descending. The API default is use rate. */
  readonly sort?: ItemStatsSort | undefined;
  /** Keep only this equipment slot. The API default is every slot. */
  readonly slot?: ItemSlot | undefined;
  /**
   * Keep only items whose text matches these words, or a short form such as
   * `"cdr"`, `"anti heal"`, `"crit"` or `"stun"`; 1 to 128 characters. Matching
   * is by words, so `"slow"` also finds slow immunity. Each row then carries an
   * `excerpt`.
   */
  readonly effect?: string | undefined;
  /**
   * Whether the core slot includes items below tier 3, which are components of
   * finished items. The API default is `false`.
   */
  readonly includeComponents?: boolean | undefined;
}

/** Item stats for one ranked Conquest cohort. */
export interface ItemStatsList extends StatsContext {
  /** One row per item and slot. An item held in more than one slot has a row for each. */
  items: ItemSlotStats[];
  /** How many rows passed the filters and how many were returned. */
  count: RowCount | null;
}

/**
 * How one item performs in one equipment slot. Item win rates favour long, won
 * games, so compare items within a slot rather than across slots.
 */
export interface ItemSlotStats extends WinRecord {
  /** Item ID, such as `"item_32"`. In the starter slot this is the base starter. */
  item: string;
  /** Share of all player-games in scope with this item in this slot, from 0 to 1. */
  useRate: number | null;
  /** What the catalogue says the item is. */
  type: OpenEnum<EquipmentType>;
  /** Shop tier. Tier 3 items are finished; lower tiers are components. */
  tier: number | null;
  /** The slot the item was held in. `isItemSlot` narrows it to a filter. */
  slot: OpenEnum<ItemSlot>;
  /** Item ID of the upgraded starter. `null` without an upgrade, and in other slots. */
  upgradesTo: string | null;
  /** How many games ended holding the upgraded starter. `null` in other slots. */
  upgradedGames: number | null;
  /** The line of the item's text that matched the `effect` filter, if there was one. */
  excerpt: string | null;
}

/** Optional filters for `client.itemStatsDetail`. */
export interface ItemStatsDetailOptions extends RoleOptions, WindowOptions, ReleaseOptions {}

/** One item's stats. */
export interface ItemStatsDetail extends StatsContext {
  /** The item's record in each slot and the gods that hold it most. */
  item: ItemUsageStats;
  /** What the request matched. Set only when the item was found by a partial name. */
  requested: RequestedItem | null;
}

/**
 * Where one item stands in the slots it is held in, and who holds it. An
 * ordinary item fills `slots`. An aspect is not held in a slot and fills
 * `aspects` instead; `kind` says which of the two this is.
 */
export interface ItemUsageStats {
  /** Item or aspect ID. For a starter upgrade this is its base starter. */
  item: string;
  /** Whether these are an item's slot stats or an aspect's comparison. */
  kind: OpenEnum<"item" | "aspect">;
  /** The catalogue's one-line description of the item, if it has one. */
  summary: string | null;
  /** Item ID the request named, when it differs from `item`: a starter upgrade. */
  requested: string | null;
  /** The item's record in each slot it is held in. Empty for an aspect. */
  slots: ItemSlotRank[];
  /** For an aspect: one row per god that played it. Empty for an ordinary item. */
  aspects: AspectStats[];
  /**
   * Up to ten gods with the most games holding the item, most first. `null`
   * when the API does not publish the list.
   */
  gods: ItemGodStats[] | null;
}

/** An item's record in one slot, with its place among that slot's items. */
export interface ItemSlotRank extends ItemSlotStats {
  /** The item's place in this slot by use rate, starting at 1. */
  slotRank: number;
  /** How many items the slot has rows for. */
  slotItems: number;
}

/** How one of an item's most frequent holders fares with it. */
export interface ItemGodStats extends Pick<WinRecord, "games" | "wins" | "winRate"> {
  /** God ID, such as `"god_5"`. */
  god: string;
  /** Share of this god's games that ended with the item, from 0 to 1. */
  useRate: number | null;
}

/** Optional filters for `client.aspectStats`. */
export interface AspectStatsOptions
  extends RoleOrMainOptions,
    WindowOptions,
    RowOptions,
    ReleaseOptions {
  /** Return only this god's aspect: a god ID, slug or name. The API default is every god. */
  readonly god?: string | undefined;
  /** The order of the list. The API default is most used first. */
  readonly order?: AspectStatsOrder | undefined;
  /**
   * Keep only aspects with at least this many games, from 0 to 100,000. For
   * best and worst the no-aspect side needs as many too. The API default is 0
   * for most used and 50 for best and worst.
   */
  readonly minGames?: number | undefined;
}

/** Aspect stats for one ranked Conquest cohort. */
export interface AspectStatsList extends StatsContext {
  /** One entry per aspect with games in scope, in the requested order. */
  aspects: AspectStats[];
  /** How many aspects passed the filters and how many were returned. */
  count: RowCount | null;
  /** The games threshold the API applied: the one asked for, or its default. */
  minGames: number | null;
}

/** How a god performs with an aspect, next to the same god with confirmed no aspect. */
export interface AspectStats extends WinRecord {
  /** Aspect ID, such as `"aspect_27"`. */
  aspect: string;
  /** God ID of the god the aspect belongs to, such as `"god_18"`. */
  god: string;
  /** Share of the god's games played with the aspect, from 0 to 1. */
  useRate: number | null;
  /** The same god's results in games played with confirmed no aspect. */
  withoutAspect: WinRecord;
  /** The win rate with the aspect minus the win rate without it, from -1 to 1. */
  delta: number | null;
  /**
   * The line of the aspect's text that matched an effect filter. No endpoint
   * that returns this row offers one yet, so expect `null`.
   */
  excerpt: string | null;
}

const rate = nullable(number);

const itemSlotStats: Fields<ItemSlotStats> = {
  ...winRecord,
  item: string,
  useRate: rate,
  type: openEnum<OpenEnum<EquipmentType>>(),
  tier: nullable(uint32),
  slot: openEnum<OpenEnum<ItemSlot>>(),
  upgradesTo: nullable(string),
  upgradedGames: nullable(uint),
  excerpt: nullable(string),
};

const aspectStats = object<AspectStats>({
  ...winRecord,
  aspect: string,
  god: string,
  useRate: rate,
  withoutAspect: object(winRecord),
  delta: rate,
  excerpt: nullable(string),
});

export const itemStatsBody = envelope(
  array(object(itemSlotStats)),
  countedContext,
  (items, meta): ItemStatsList => ({ items, ...meta }),
);

export const itemStatsDetailBody = envelope(
  object<ItemUsageStats>({
    item: string,
    kind: openEnum<ItemUsageStats["kind"]>(),
    summary: nullable(string),
    requested: nullable(string),
    slots: list(object<ItemSlotRank>({ ...itemSlotStats, slotRank: uint32, slotItems: uint32 })),
    aspects: list(aspectStats),
    gods: nullable(
      array(
        object<ItemGodStats>({
          god: string,
          games: uint,
          wins: uint,
          winRate: rate,
          useRate: rate,
        }),
      ),
    ),
  }),
  object<Omit<ItemStatsDetail, "item">>({
    ...statsContext,
    requested: nullable(requestedItem),
  }),
  (item, meta): ItemStatsDetail => ({ item, ...meta }),
);

export const aspectStatsBody = envelope(
  array(aspectStats),
  object<StatsContext & { count: RowCount | null; scope: { minGames: number | null } | null }>({
    ...statsContext,
    count: nullable(rowCount),
    scope: nullable(object<{ minGames: number | null }>({ minGames: nullable(uint32) })),
  }),
  (aspects, { scope, ...meta }): AspectStatsList => ({
    aspects,
    ...meta,
    minGames: scope?.minGames ?? null,
  }),
);
