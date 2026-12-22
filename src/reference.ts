import {
  array,
  boolean,
  envelope,
  list,
  map,
  nullable,
  object,
  openEnum,
  plainEnvelope,
  string,
  uint,
  uint32,
} from "./decode.js";
import type { OpenEnum, Rank, RecordType, ReleaseOptions } from "./filters.js";

/** A game patch: its dates, and whether the release holds stats and kept builds for it. */
export interface Patch {
  /** Patch ID, such as `"ob50"`. Pass it as `window: { patch: id }`. */
  id: string;
  /** Display name, such as `"Open Beta 50"`. */
  name: string;
  /** When the patch started, as an RFC 3339 timestamp in UTC. */
  startsAt: string;
  /** When the next patch started, or `null` if none is scheduled, as for the live patch. */
  endsAt: string | null;
  /** Whether stats for this patch are published, so that it can be used as a stats window. */
  statsWindow: boolean;
  /** Whether the release keeps recent builds for this patch. */
  recentBuilds: boolean;
}

/** Options for `client.ranks`. */
export interface RanksOptions extends ReleaseOptions {
  /** Return only the ladder ranks that contain this Skill Rating (SR). */
  readonly sr?: number | undefined;
}

/**
 * One rank of the ranked ladder: a division such as Gold 2, or an undivided
 * tier such as Demigod. It is not the rank floor a stats request takes;
 * `statsRank` links the two.
 */
export interface LadderRank {
  /** Ladder rank ID, such as `"gold-2"` or `"demigod"`. */
  id: string;
  /** Display name, such as `"Gold 2"`. */
  name: string;
  /** The tier that contains this rank, such as `"gold"`. */
  tier: string;
  /** Division number within the tier, or `null` for an undivided rank. */
  division: number | null;
  /** Position on the ladder counted from the lowest SR, starting at 1. */
  order: number;
  /** Lowest Skill Rating (SR) of this rank. */
  minSr: number;
  /** Highest SR of this rank, or `null` if it has no upper bound. */
  maxSr: number | null;
  /** The lowest leaderboard place that still qualifies, for a rank with such a rule (Deity). */
  topPlayers: number | null;
  /**
   * The narrowest stats rank floor that includes this ladder rank, or `null`
   * below Obsidian, where the API has no stats. `isRank` narrows it to a filter.
   */
  statsRank: OpenEnum<Rank> | null;
  /** An explanation for ranks that overlap, where SR alone does not decide placement. */
  description: string | null;
}

/** Options for `client.search`. */
export interface SearchOptions extends ReleaseOptions {
  /** Return only records of these kinds. Unset or empty, every kind is returned. */
  readonly types?: readonly RecordType[] | undefined;
  /** Return at most this many matches, from 1 to 500. The API default is 20. */
  readonly limit?: number | undefined;
}

/** How many rows a list matched and how many it returned. */
export interface RowCount {
  /** Rows that passed the filters, before the limit. */
  matched: number;
  /** Rows returned, after the limit. */
  returned: number;
}

/**
 * What a catalogue search found. A search that matches nothing is not an
 * error: `matches` is empty and `notes` says why.
 */
export interface SearchResults {
  /** The matches, best first: names before effect text. */
  matches: SearchMatch[];
  /** How many records matched and how many were returned. */
  count: RowCount | null;
  /** Display names of the IDs in this response, keyed by ID. */
  names: Record<string, string>;
  /** Guidance from the API, sent when the search found nothing. */
  notes: SearchNote[];
}

/** One catalogue record a search found, and what matched the query. */
export interface SearchMatch {
  /** The record's ID, such as `"god_18"`, `"item_2"` or `"aspect_1"`. */
  id: string;
  /** The record's current URL slug, such as `"achilles"`. */
  slug: string;
  /** The record's display name. */
  name: string;
  /** What kind of record it is. */
  type: OpenEnum<RecordType>;
  /**
   * How it was found: by its name, slug or ID, by its effect text, or, when
   * nothing matched as typed, by a close spelling or the name's initials.
   */
  matchedOn: OpenEnum<"name" | "effect" | "spelling" | "initials">;
  /** For an aspect, the ID of its god, when known. */
  god: string | null;
  /** Shop tier of an item, if it has one. */
  tier: number | null;
  /** The base item's ID when this item is an upgrade of another. */
  upgradeOf: string | null;
  /** The text that matched, for a record found by its effect. */
  excerpt: string | null;
}

/** Guidance the API attaches to a search. */
export interface SearchNote {
  /** What the note is about. `"no_rows"` means nothing matched. */
  code: OpenEnum<"no_rows">;
  /** The explanation or next step, as text for people. */
  message: string;
}

/** One row of the name index. */
export interface NameEntry {
  /** The record's ID, such as `"god_18"`, `"item_2"` or `"aspect_1"`. */
  id: string;
  /** The record's current URL slug, such as `"achilles"`. */
  slug: string;
  /** The record's display name. */
  name: string;
  /** What kind of record it is. */
  type: OpenEnum<RecordType>;
  /** For an aspect, the ID of its god, when known. */
  god: string | null;
}

export const patchesBody = plainEnvelope(
  array(
    object<Patch>({
      id: string,
      name: string,
      startsAt: string,
      endsAt: nullable(string),
      statsWindow: boolean,
      recentBuilds: boolean,
    }),
  ),
);

export const ranksBody = plainEnvelope(
  array(
    object<LadderRank>({
      id: string,
      name: string,
      tier: string,
      division: nullable(uint32),
      order: uint32,
      minSr: uint32,
      maxSr: nullable(uint32),
      topPlayers: nullable(uint32),
      statsRank: nullable(openEnum<OpenEnum<Rank>>()),
      description: nullable(string),
    }),
  ),
);

export const rowCount = object<RowCount>({ matched: uint, returned: uint });

export const searchBody = envelope(
  array(
    object<SearchMatch>({
      id: string,
      slug: string,
      name: string,
      type: openEnum<OpenEnum<RecordType>>(),
      matchedOn: openEnum<SearchMatch["matchedOn"]>(),
      god: nullable(string),
      tier: nullable(uint32),
      upgradeOf: nullable(string),
      excerpt: nullable(string),
    }),
  ),
  object<Omit<SearchResults, "matches">>({
    count: nullable(rowCount),
    names: map(string),
    notes: list(object<SearchNote>({ code: openEnum<SearchNote["code"]>(), message: string })),
  }),
  (matches, meta): SearchResults => ({ matches, ...meta }),
);

export const namesBody = plainEnvelope(
  array(
    object<NameEntry>({
      id: string,
      slug: string,
      name: string,
      type: openEnum<OpenEnum<RecordType>>(),
      god: nullable(string),
    }),
  ),
);
