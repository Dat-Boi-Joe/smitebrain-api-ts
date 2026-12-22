import { array, envelope, list, nullable, number, object, string } from "./decode.js";
import { InvalidOpponentsError } from "./errors.js";
import type { CounterPickOrder, ReleaseOptions } from "./filters.js";
import {
  type GodRoleStats,
  godRoleStats,
  type MatchupStats,
  matchupStats,
  type RowOptions,
  type StatsContext,
  statsContext,
  type WindowOptions,
  type WinRecord,
  winRecord,
} from "./god-stats.js";
import { type RowCount, rowCount } from "./reference.js";

/**
 * The enemy gods to find picks against: one to five, each a god ID
 * (`"god_87"`), a slug or a name. Prefer IDs, which never change.
 *
 * Write it as an array literal, such as `["god_18", "Thor"]`, or build it from
 * a list of unknown length with {@link opponents}.
 */
export type Opponents =
  | readonly [string]
  | readonly [string, string]
  | readonly [string, string, string]
  | readonly [string, string, string, string]
  | readonly [string, string, string, string, string];

/**
 * One to five opponents from any list of names. Throws
 * {@link InvalidOpponentsError} for none, for more than five, and for a name
 * that is blank or holds a comma, which the request uses as its separator.
 */
export function opponents(gods: Iterable<string>): Opponents {
  const names = [...gods];
  if (names.length === 0) throw new InvalidOpponentsError({ reason: "empty" });
  if (names.length > 5) {
    throw new InvalidOpponentsError({ reason: "too-many", count: names.length });
  }
  for (const name of names) {
    if (name.trim() === "" || name.includes(",")) {
      throw new InvalidOpponentsError({ reason: "invalid-name", name });
    }
  }
  return names as readonly string[] as Opponents;
}

/** Optional filters for `client.counterPicks`. */
export interface CounterPickOptions extends WindowOptions, RowOptions, ReleaseOptions {
  /** The order of the picks. The API default is best first. */
  readonly order?: CounterPickOrder | undefined;
  /**
   * Keep a pick only if it has at least this many games against each named
   * opponent, from 0 to 100,000. The API default is 30. With 0, a pick can
   * appear with games against only some of the opponents.
   */
  readonly minGames?: number | undefined;
}

/** The picks for one role against the named opponents. */
export interface CounterPickList extends StatsContext {
  /** The picks, in the requested order. */
  picks: CounterPick[];
  /** Each named opponent once, as the API resolved it, with its most played roles. */
  opponents: CounterPickOpponent[];
  /** How many picks passed the filters and how many were returned. */
  count: RowCount | null;
}

/** One god to pick. Its own record is in the role, against any opponent. */
export interface CounterPick extends WinRecord {
  /** God ID of the pick, such as `"god_76"`. */
  god: string;
  /**
   * The figures the pick is ranked by: its record in the matchup with the
   * fewest games among the named opponents. Read its win rate and sample size here.
   */
  against: CounterPickRecord;
  /**
   * The pick's record against each named opponent it has games against. The API
   * fills in no `opponentRole` here.
   */
  matchups: MatchupStats[];
}

/** A pick's record against the named opponents. */
export interface CounterPickRecord extends WinRecord {
  /** The matchup's win rate minus the pick's own win rate, from -1 to 1. */
  delta: number | null;
}

/** One of the named opponents, as the API resolved it. */
export interface CounterPickOpponent {
  /** God ID of the opponent, whatever ID, slug or name the request used. */
  god: string;
  /** The opponent's results in its most played roles, at most two. */
  roles: GodRoleStats[];
}

export const counterPicksBody = envelope(
  array(
    object<CounterPick>({
      ...winRecord,
      god: string,
      against: object<CounterPickRecord>({ ...winRecord, delta: nullable(number) }),
      matchups: list(matchupStats),
    }),
  ),
  object<Omit<CounterPickList, "picks">>({
    ...statsContext,
    opponents: list(object<CounterPickOpponent>({ god: string, roles: list(godRoleStats) })),
    count: nullable(rowCount),
  }),
  (picks, meta): CounterPickList => ({ picks, ...meta }),
);
