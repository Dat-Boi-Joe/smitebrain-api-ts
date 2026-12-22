/**
 * Type-level tests, checked by `npm run typecheck`. They never run. Each
 * `@ts-expect-error` fails the check if the line under it compiles.
 */
import type {
  ApiResponse,
  ClientError,
  God,
  Media,
  NotModified,
  OpenEnum,
  Rank,
  Revalidated,
  Role,
  SmiteBrainClient,
} from "../src/index.js";
import { isRank, opponents } from "../src/index.js";

type Equal<A, B> =
  (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
declare function is<_T extends true>(): void;
declare const client: SmiteBrainClient;
declare const names: string[];
declare const saved: string | null;
declare const maybeRole: Role | undefined;

export async function results(): Promise<void> {
  const plain = await client.gods();
  is<Equal<typeof plain, ApiResponse<God[]>>>();
  const pinned = await client.gods({ release: plain.release, signal: AbortSignal.timeout(1) });
  is<Equal<typeof pinned, ApiResponse<God[]>>>();

  const conditional = await client.gods({ ifNoneMatch: saved });
  is<Equal<typeof conditional, Revalidated<ApiResponse<God[]>>>>();
  // @ts-expect-error: there may be no data
  conditional.data;
  if (conditional.modified) {
    // Fresh data can replace what was kept.
    const kept: ApiResponse<God[]> = conditional;
    void kept;
  } else {
    is<Equal<typeof conditional, NotModified>>();
  }

  const icon = await client.media("https://example.com/a.png");
  is<Equal<typeof icon, Media>>();
  const catalog = await client.apiCatalog();
  // @ts-expect-error: the API catalogue has no release
  catalog.release;
}

export function filters(): void {
  void client.godStats("master", { role: "mid", window: "7d", sort: "winRate" });
  void client.godStats("master", { window: { patch: "ob49" }, role: maybeRole });
  // @ts-expect-error: rank is required
  void client.godStats();
  // @ts-expect-error: no such rank
  void client.godStats("bronze");
  // @ts-expect-error: no such role
  void client.godStats("master", { role: "roamer" });
  // @ts-expect-error: "main" needs one god
  void client.godStats("master", { role: "main" });
  void client.godStatsDetail("thor", "master", { role: "main" });
  // @ts-expect-error: a patch ID is given as { patch }
  void client.godStats("master", { window: "ob49" });
  // @ts-expect-error: no such window
  void client.godStats("master", { window: "8d" });
  // @ts-expect-error: a sort of another endpoint
  void client.godStats("master", { sort: "useRate" });
  // @ts-expect-error: no such option
  void client.godStats("master", { minGame: 5 });
  // @ts-expect-error: not a number
  void client.godStats("master", { limit: "5" });
  // @ts-expect-error: no such slot
  void client.itemStats("master", { slot: "ward" });
  // @ts-expect-error: no such order
  void client.godMatchups("thor", "master", { order: "delta" });
  // @ts-expect-error: no such order
  void client.counterPicks("master", "mid", ["thor"], { order: "worst" });
  // @ts-expect-error: no such order
  void client.rankTrends({ order: "most-played" });
  // @ts-expect-error: patch trends take no window
  void client.patchTrends("master", { window: "7d" });
  // @ts-expect-error: no such order
  void client.aspectStats("master", { order: "rise" });
  // @ts-expect-error: no such result
  void client.godRecentBuilds("thor", "master", { result: "draw" });
  // @ts-expect-error: no such kind
  void client.search("blood", { types: ["rune"] });
  // @ts-expect-error: the manifest cannot be pinned
  void client.manifest({ release: "r" });
  // @ts-expect-error: no such category
  void client.feedback({ category: "praise", summary: "nice" });
  // @ts-expect-error: a report cannot be conditional
  void client.feedback({ category: "other", summary: "x" }, { ifNoneMatch: "" });
}

export function counterPickOpponents(): void {
  void client.counterPicks("master", "mid", ["thor"]);
  void client.counterPicks("master", "mid", ["a", "b", "c", "d", "e"]);
  void client.counterPicks("master", "mid", opponents(names));
  // @ts-expect-error: at least one
  void client.counterPicks("master", "mid", []);
  // @ts-expect-error: at most five
  void client.counterPicks("master", "mid", ["a", "b", "c", "d", "e", "f"]);
  // @ts-expect-error: a list of unknown length goes through opponents()
  void client.counterPicks("master", "mid", names);
}

export function openEnums(rank: OpenEnum<Rank>, god: God): void {
  // Unknown values type-check, and a known one can be tested for.
  const unknown: OpenEnum<Rank> = "deity";
  void (unknown === "master");
  // @ts-expect-error: a response value is not a filter until it was checked
  void client.godStats(rank);
  if (isRank(rank)) void client.godStats(rank);
  // @ts-expect-error: icons can be missing
  void client.media(god.icon);
}

export function errors(error: ClientError): string {
  switch (error.kind) {
    case "api":
      return error.code;
    case "transport":
      return error.reason;
    case "decode":
      return error.path;
    case "abort":
      return error.name;
    case "invalid-argument":
      return error.problem.reason;
  }
}
