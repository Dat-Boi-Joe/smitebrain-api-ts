import {
  array,
  boolean,
  envelope,
  list,
  map,
  nullable,
  number,
  object,
  openEnum,
  pair,
  plainEnvelope,
  string,
  uint,
  uint32,
  withDefault,
} from "./decode.js";
import type { EquipmentType, OpenEnum, Role } from "./filters.js";

/** Whether a god or item is in the game catalogue. */
export type CatalogueStatus = OpenEnum<"active" | "removed">;

/**
 * A god's full profile: identity, classification and the kit (abilities, base
 * stats, aspects and skins).
 *
 * A god that was removed from the game keeps only its reserved identity: `id`,
 * `name`, `slug`, `gameId`, `status` and `lastSeenPatch`. Its other fields are
 * `null` or empty.
 */
export interface God {
  /** God ID, such as `"god_87"`. Use this to refer to the god elsewhere in the API. */
  id: string;
  /** Display name, such as `"Thor"`. */
  name: string;
  /** Current URL slug, such as `"thor"`. */
  slug: string;
  /** The game's own numeric ID (its LegacyId), if one is known. */
  gameId: number | null;
  /** Whether the god is in the game catalogue. */
  status: CatalogueStatus;
  /** Last patch the god was in the catalogue. Set only for removed gods. */
  lastSeenPatch: string | null;
  /** Title shown in the game, such as `"God of Thunder"`. */
  title: string | null;
  /** Display name of the pantheon, such as `"Norse"`. */
  pantheon: string | null;
  /** The game's one-line tagline. */
  summary: string | null;
  /** The game's short biography. */
  bio: string | null;
  /** The game's longer story. */
  lore: string | null;
  /** Roles the game recommends, strongest first. */
  recommendedRoles: OpenEnum<Role>[];
  /** Basic attack range category. */
  range: OpenEnum<"melee" | "ranged"> | null;
  /** Basic attack damage type. */
  basicAttack: OpenEnum<"physical" | "magical"> | null;
  /** The resource the god spends on abilities. */
  resource: OpenEnum<"mana" | "spirit" | "rage" | "health" | "omi"> | null;
  /** Archetypes assigned by the game, such as `"warrior"`. `null` if the files do not say. */
  classes: string[] | null;
  /** Gameplay tags from the game files, such as `"lockdown"`. */
  descriptors: string[];
  /** ID of the base skin, such as `"skin_726"`, if the catalogue identifies it. */
  defaultSkin: string | null;
  /** URL of the god's icon, if one was published. Use it verbatim with `client.media`. */
  icon: string | null;
  /** The god's page on smitebrain.com. */
  url: string | null;
  /** The game's ratings of the god's offense, defense and abilities. */
  ratings: GodRatings | null;
  /** The game's ratings of how well the god uses Strength and Intelligence. */
  scaling: GodScaling | null;
  /** How each base stat grows with level, one curve per stat. */
  baseStats: BaseStat[];
  /** The total in-match XP needed to reach each level, by ascending level. */
  xpToReach: XpThreshold[];
  /** The default kit in slot order: the passive, the standard abilities, the ultimate. */
  abilities: Ability[];
  /**
   * Abilities that a stance or form swaps in. Each names its `stance` and
   * replaces the default ability in the same `slot`. Empty for most gods.
   */
  alternateAbilities: Ability[];
  /** The aspects the god can take. */
  aspects: GodAspect[];
  /** The god's skins. `defaultSkin` names the base one. */
  skins: Skin[];
}

/**
 * A game stat that a god's kit refers to. These are the game's own keys.
 * Strength, Intelligence, the level and the two item protections are stats
 * abilities scale with, not base stats.
 */
export type KitStat = OpenEnum<
  | "health"
  | "mana"
  | "healthRegen"
  | "manaRegen"
  | "physicalProtection"
  | "magicalProtection"
  | "movementSpeed"
  | "baseAttackSpeed"
  | "attackDamage"
  | "attackSpeed"
  | "strength"
  | "intelligence"
  | "level"
  | "physicalProtectionItem"
  | "magicalProtectionItem"
>;

/** The game's ratings of a god, usually from 1 to 5. */
export interface GodRatings {
  /** How much damage the god deals. */
  offense: Rating;
  /** How much damage the god withstands. */
  defense: Rating;
  /** How much the god relies on abilities. */
  ability: Rating;
}

/** Where a god starts a match and what it can grow into. */
export interface Rating {
  /** The starting rating, if the game files say. */
  start: number | null;
  /** The potential rating, if the game files say. */
  potential: number | null;
}

/**
 * The game's ratings of how well a god uses Strength and Intelligence, usually
 * from 1 to 5. These are not ability coefficients: see {@link AbilityScaling}.
 */
export interface GodScaling {
  strength: number | null;
  intelligence: number | null;
}

/** How one of a god's base stats grows with level. */
export interface BaseStat {
  /** The stat the curve describes. */
  stat: KitStat;
  /** Points on the curve, by ascending level. Interpolate linearly between them. */
  points: StatPoint[];
}

/** A stat's value at one level. The API sends it as a `[level, value]` pair. */
export interface StatPoint {
  /** The god's level, from 1. */
  level: number;
  /** The stat's value at that level. */
  value: number;
}

/** The XP needed to reach a level. The API sends it as a `[level, cumulativeXp]` pair. */
export interface XpThreshold {
  /** The level reached. */
  level: number;
  /** The cumulative XP needed to reach it. Level 1 needs none. */
  xp: number;
}

/**
 * One ability of a god's kit. Lists named `byRank` hold one number per ability
 * rank, or a single number when the value is the same at every rank.
 */
export interface Ability {
  /** Index in game order: 0 is the passive, 1 to 3 the standard abilities, 4 and up ultimates. */
  slot: number;
  /** Whether this is a passive, a standard ability or an ultimate. */
  kind: OpenEnum<"passive" | "ability" | "ultimate">;
  /** The game's short effect label, such as `"Stun"`. Free text from the game files. */
  effect: string | null;
  /** Display name, such as `"Tectonic Rift"`. */
  name: string;
  /** The tooltip, with its rank values written out, when known. */
  description: string | null;
  /** Cooldown in seconds, by rank. `null` when the ability has none. */
  cooldown: number[] | null;
  /** What the ability costs to use. Empty when it is free. */
  costs: AbilityCost[];
  /** The numbers behind the tooltip, such as damage by rank. */
  values: AbilityValue[];
  /** How the ability's values grow with the god's stats. */
  scalings: AbilityScaling[];
  /** URL of the icon, if one was published, which is rare for alternate abilities. */
  icon: string | null;
  /** The stance or form the ability needs. `null` for the default kit. */
  stance: string | null;
}

/** One cost of using an {@link Ability}, paid from the god's `resource`. */
export interface AbilityCost {
  /** The game's label for the cost, usually `"Cost"`. */
  label: string;
  /** The cost at each rank. */
  byRank: number[];
}

/** One named number of an {@link Ability}, such as its damage. */
export interface AbilityValue {
  /** The game's label for the value, such as `"Damage"`. */
  name: string;
  /** The value at each rank. */
  byRank: number[];
}

/** How one value of an {@link Ability} grows with the god's stats. */
export interface AbilityScaling {
  /** The game's internal name for the scaling, such as `"Damage_Scaling"`. */
  name: string;
  /** The stats that contribute, each with its coefficient. */
  terms: ScalingTerm[];
}

/** One stat's contribution to an {@link AbilityScaling}. */
export interface ScalingTerm {
  /** The stat scaled with, if the game files name it. */
  stat: KitStat | null;
  /** The raw coefficient at each rank: `0.25` means 25% of the stat. */
  byRank: number[];
}

/** An aspect a god can take: an alternative way to play the god. */
export interface GodAspect {
  /** Aspect ID, such as `"aspect_31"`. It is also the ID in the item catalogue. */
  id: string;
  /** The game's own numeric ID (its LegacyId), if one is known. */
  gameId: number | null;
  /** Current URL slug, such as `"aspect-of-thunderstruck"`. */
  slug: string;
  /** Display name, such as `"Aspect of Thunderstruck"`. */
  name: string;
  /** What the aspect changes, if the game files say. */
  description: string | null;
  /** URL of the aspect's icon, if one was published. */
  icon: string | null;
}

/** A skin of a god, with its recolors. */
export interface Skin {
  /** Skin ID, such as `"skin_642"`. */
  id: string;
  /** The game's own numeric ID (its LegacyId), if one is known. */
  gameId: number | null;
  /** Display name, such as `"Frosted Fury"`. */
  name: string;
  /** The game's numeric collection tier, if known. The tiers have no published names. */
  rarity: number | null;
  /** How the skin was tagged as acquired, such as `"cross gen"`. Not whether it still can be. */
  source: string | null;
  /** The skin's recolors. */
  recolors: SkinRecolor[];
  /** URL of the skin's card art, if it was published. */
  image: string | null;
}

/** A recolor of a {@link Skin}. */
export interface SkinRecolor {
  /** Skin ID of the recolor, such as `"skin_3"`. */
  id: string;
  /** The game's own numeric ID (its LegacyId), if one is known. */
  gameId: number | null;
  /** Display name, such as `"Soul Piercer - Frigid Warden"`. */
  name: string;
}

/**
 * A piece of equipment. The catalogue holds more than shop items: starters,
 * relics, curios, consumables, god-specific items and aspects are all here,
 * told apart by `type`. Builds refer to all of them by `id`.
 *
 * An item that was removed from the game keeps only its reserved identity:
 * `id`, `name`, `slug`, `gameId`, `status`, `lastSeenPatch` and `type`. Its
 * other fields are `null`, `false` or empty.
 */
export interface Item {
  /** Item ID, such as `"item_11"`, or aspect ID, such as `"aspect_14"`. */
  id: string;
  /** Display name, such as `"Bloodforge"`. */
  name: string;
  /** Current URL slug, such as `"bloodforge"`. */
  slug: string;
  /** The game's own numeric ID (its LegacyId), if one is known. */
  gameId: number | null;
  /** Whether the item is in the game catalogue. */
  status: CatalogueStatus;
  /** Last patch the item was in the catalogue. Set only for removed items. */
  lastSeenPatch: string | null;
  /** The kind of equipment. For a removed item, the last known kind. */
  type: OpenEnum<EquipmentType>;
  /** ID of the god that owns an aspect or god-specific item, such as `"god_5"`, if known. */
  god: string | null;
  /** Shop tier, 1 to 3 in the current catalogue. `null` for starters, relics and aspects. */
  tier: number | null;
  /** Total cost in gold. `null` if the item is not bought with gold. */
  cost: number | null;
  /** The extra gold needed to finish the recipe once its `buildsFrom` items are owned. */
  combineCost: number | null;
  /** Minimum in-match god level the recipe needs, if it has a level gate. */
  levelRequired: number | null;
  /** Whether the item has an effect the player triggers. */
  hasActiveEffect: boolean;
  /** Cooldown in seconds, if the description states one. */
  cooldown: number | null;
  /** The stat bonuses the item grants. */
  stats: ItemStat[];
  /** Key of the stat the item's primary shop tag names, such as `"lifesteal"`. */
  primaryStat: string | null;
  /** The game's short tooltip. */
  summary: string | null;
  /** The item's effect text. It can span several lines. */
  description: string | null;
  /** Effect tags from the game files, such as `"active items"`. */
  keywords: string[];
  /** The filters the in-game shop lists the item under. */
  shop: ItemShop;
  /** IDs of the direct recipe ingredients. One needed twice is listed twice. */
  buildsFrom: string[];
  /** IDs of the direct upgrades that use this item as an ingredient. */
  buildsInto: string[];
  /** For an upgraded starter or relic, the ID of its base. */
  upgradeOf: string | null;
  /** URL of the item's icon, if one was published. Use it verbatim with `client.media`. */
  icon: string | null;
  /** The item's page on smitebrain.com. */
  url: string | null;
}

/** One stat bonus an {@link Item} grants. */
export interface ItemStat {
  /** Stat key, such as `"lifesteal"`. New keys can appear. */
  stat: string;
  /** Display label, such as `"Lifesteal"`. */
  label: string;
  /** Size of the bonus, in `unit`. */
  value: number;
  /**
   * Points or percent: with `"percent"`, `20` means 20%, not `0.20`. Flat and
   * percent penetration share one stat key, so check this before adding values.
   */
  unit: OpenEnum<"flat" | "percent">;
}

/**
 * The in-game shop filters an {@link Item} is listed under. All three are empty
 * for equipment the shop does not sell, such as aspects.
 */
export interface ItemShop {
  /** Shop categories, such as `"tier3"` or `"offensive"`. New names can appear. */
  categories: string[];
  /** The lanes whose shop filter shows the item. */
  roles: OpenEnum<Role>[];
  /** Stat filters that show the item. This is not its bonuses: see {@link Item.stats}. */
  stats: string[];
}

/** One item with the display names of everything its recipe refers to. */
export interface ItemDetail {
  /** The item. */
  item: Item;
  /** Display names of the IDs in this response, keyed by ID. */
  names: Record<string, string>;
  /** What the request matched. Set only when the item was found by a partial name. */
  requested: RequestedItem | null;
}

/** How a partial name in a request was resolved to an item. */
export interface RequestedItem {
  /** The identifier the request used. */
  input: string;
  /** ID of the item it matched. */
  id: string;
  /** Display name of the item it matched. */
  name: string;
}

const rating = object<Rating>({ start: nullable(number), potential: nullable(number) });

const ability = object<Ability>({
  slot: uint32,
  kind: openEnum<Ability["kind"]>(),
  effect: nullable(string),
  name: string,
  description: nullable(string),
  cooldown: nullable(array(number)),
  costs: list(object<AbilityCost>({ label: string, byRank: list(number) })),
  values: list(object<AbilityValue>({ name: string, byRank: list(number) })),
  scalings: list(
    object<AbilityScaling>({
      name: string,
      terms: list(
        object<ScalingTerm>({ stat: nullable(openEnum<KitStat>()), byRank: list(number) }),
      ),
    }),
  ),
  icon: nullable(string),
  stance: nullable(string),
});

const god = object<God>({
  id: string,
  name: string,
  slug: string,
  gameId: nullable(uint),
  status: openEnum<CatalogueStatus>(),
  lastSeenPatch: nullable(string),
  title: nullable(string),
  pantheon: nullable(string),
  summary: nullable(string),
  bio: nullable(string),
  lore: nullable(string),
  recommendedRoles: list(openEnum<OpenEnum<Role>>()),
  range: nullable(openEnum<NonNullable<God["range"]>>()),
  basicAttack: nullable(openEnum<NonNullable<God["basicAttack"]>>()),
  resource: nullable(openEnum<NonNullable<God["resource"]>>()),
  classes: nullable(array(string)),
  descriptors: list(string),
  defaultSkin: nullable(string),
  icon: nullable(string),
  url: nullable(string),
  ratings: nullable(object<GodRatings>({ offense: rating, defense: rating, ability: rating })),
  scaling: nullable(
    object<GodScaling>({ strength: nullable(number), intelligence: nullable(number) }),
  ),
  baseStats: list(
    object<BaseStat>({
      stat: openEnum<KitStat>(),
      points: list(pair(uint32, number, (level, value): StatPoint => ({ level, value }))),
    }),
  ),
  xpToReach: list(pair(uint32, uint, (level, xp): XpThreshold => ({ level, xp }))),
  abilities: list(ability),
  alternateAbilities: list(ability),
  aspects: list(
    object<GodAspect>({
      id: string,
      gameId: nullable(uint),
      slug: string,
      name: string,
      description: nullable(string),
      icon: nullable(string),
    }),
  ),
  skins: list(
    object<Skin>({
      id: string,
      gameId: nullable(uint),
      name: string,
      rarity: nullable(uint32),
      source: nullable(string),
      recolors: list(object<SkinRecolor>({ id: string, gameId: nullable(uint), name: string })),
      image: nullable(string),
    }),
  ),
});

const item = object<Item>({
  id: string,
  name: string,
  slug: string,
  gameId: nullable(uint),
  status: openEnum<CatalogueStatus>(),
  lastSeenPatch: nullable(string),
  type: openEnum<OpenEnum<EquipmentType>>(),
  god: nullable(string),
  tier: nullable(uint32),
  cost: nullable(uint32),
  combineCost: nullable(uint32),
  levelRequired: nullable(uint32),
  hasActiveEffect: withDefault(boolean, () => false),
  cooldown: nullable(number),
  stats: list(
    object<ItemStat>({
      stat: string,
      label: string,
      value: number,
      unit: openEnum<ItemStat["unit"]>(),
    }),
  ),
  primaryStat: nullable(string),
  summary: nullable(string),
  description: nullable(string),
  keywords: list(string),
  shop: withDefault(
    object<ItemShop>({
      categories: list(string),
      roles: list(openEnum<OpenEnum<Role>>()),
      stats: list(string),
    }),
    () => ({ categories: [], roles: [], stats: [] }),
  ),
  buildsFrom: list(string),
  buildsInto: list(string),
  upgradeOf: nullable(string),
  icon: nullable(string),
  url: nullable(string),
});

export const requestedItem = object<RequestedItem>({ input: string, id: string, name: string });

export const godsBody = plainEnvelope(array(god));
export const godBody = plainEnvelope(god);
export const itemsBody = plainEnvelope(array(item));
export const itemBody = envelope(
  item,
  object<Omit<ItemDetail, "item">>({ names: map(string), requested: nullable(requestedItem) }),
  (item, meta): ItemDetail => ({ item, ...meta }),
);
