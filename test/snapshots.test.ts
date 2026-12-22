/**
 * Decodes the full, untrimmed recordings, which are too large to keep here.
 * Skipped unless `SMITEBRAIN_SNAPSHOTS` names a folder with an `index.tsv` and
 * a `responses` folder:
 *
 *     SMITEBRAIN_SNAPSHOTS=../api-snapshots npm test
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, test } from "vitest";
import { type ApiResponse, opponents, SmiteBrainClient } from "../src/index.js";
import { ENDPOINTS, type EndpointCase, omissions, omittedLikeRust } from "./endpoints.js";
import type { Json } from "./support.js";

const folder = process.env.SMITEBRAIN_SNAPSHOTS;
type Call = (client: SmiteBrainClient) => Promise<ApiResponse<unknown>>;

/** The call that makes each recorded request. */
const CALLS: Record<string, [EndpointCase["method"], Call]> = {
  "manifest.json": ["manifest", (c) => c.manifest()],
  "gods.json": ["gods", (c) => c.gods()],
  "god.god_18.json": ["god", (c) => c.god("god_18")],
  "items.json": ["items", (c) => c.items()],
  "item.item_2.json": ["item", (c) => c.item("item_2")],
  "patches.json": ["patches", (c) => c.patches()],
  "ranks.json": ["ranks", (c) => c.ranks()],
  "ranks.sr-4500.json": ["ranks", (c) => c.ranks({ sr: 4500 })],
  "names.json": ["names", (c) => c.names()],
  "search.q-ach.json": ["search", (c) => c.search("ach")],
  "search.q-blood.json": ["search", (c) => c.search("blood")],
  "search.q-zzqxjvkwpy.json": ["search", (c) => c.search("zzqxjvkwpy")],
  "stats-gods.rank-master.json": ["godStats", (c) => c.godStats("master")],
  "stats-gods.rank-obsidian.json": ["godStats", (c) => c.godStats("obsidian")],
  "stats-gods.rank-master.role-jungle.window-7d.json": [
    "godStats",
    (c) =>
      c.godStats("master", {
        role: "jungle",
        window: "7d",
        release: "r1797556484-e85ff0bde96f4bb4",
      }),
  ],
  "stats-god.god_18.rank-master.json": [
    "godStatsDetail",
    (c) => c.godStatsDetail("god_18", "master"),
  ],
  "stats-god-details.rank-master.json": ["bulkGodDetails", (c) => c.bulkGodDetails("master")],
  "stats-god-ranks.god_18.json": ["godRankStats", (c) => c.godRankStats("god_18")],
  "stats-god-matchups.god_18.rank-master.json": [
    "godMatchups",
    (c) => c.godMatchups("god_18", "master"),
  ],
  "stats-items.rank-master.json": ["itemStats", (c) => c.itemStats("master")],
  "stats-items.rank-obsidian.components.json": [
    "itemStats",
    (c) => c.itemStats("obsidian", { includeComponents: true }),
  ],
  "stats-item.item_2.rank-master.json": [
    "itemStatsDetail",
    (c) => c.itemStatsDetail("item_2", "master"),
  ],
  "stats-item.aspect_54.rank-master.json": [
    "itemStatsDetail",
    (c) => c.itemStatsDetail("aspect_54", "master"),
  ],
  "stats-aspects.rank-master.json": ["aspectStats", (c) => c.aspectStats("master")],
  "stats-matchups.opponent-god_18.rank-master.role-mid.json": [
    "counterPicks",
    (c) => c.counterPicks("master", "mid", ["god_18"]),
  ],
  "stats-matchups.opponent-god_18-god_76-god_82.rank-master.role-mid.json": [
    "counterPicks",
    (c) => c.counterPicks("master", "mid", opponents(["god_18", "god_76", "god_82"])),
  ],
  "stats-ranks.json": ["rankTrends", (c) => c.rankTrends()],
  "stats-patches.rank-master.json": ["patchTrends", (c) => c.patchTrends("master")],
  "recent-builds.rank-master.json": ["bulkRecentBuilds", (c) => c.bulkRecentBuilds("master")],
  "recent-builds.god_18.rank-master.json": [
    "godRecentBuilds",
    (c) => c.godRecentBuilds("god_18", "master"),
  ],
};

/** The parameters in a fixed order: the recordings were not made by this client. */
function sorted(path: string): string {
  const url = new URL(path, "http://x");
  url.searchParams.sort();
  return url.pathname + url.search;
}

describe.skipIf(folder === undefined)("the full recordings", () => {
  const root = folder ?? "";
  const recorded =
    folder === undefined
      ? []
      : readFileSync(join(root, "index.tsv"), "utf8")
          .split("\n")
          .map((line) => line.split("\t"))
          .filter(
            ([, status, name]) =>
              status === "200" && name?.endsWith(".json") && name !== "openapi.json",
          )
          .map(([, , name = "", path = ""]) => ({ name, path }));

  test("each have a call", () => {
    expect(recorded.map(({ name }) => name).sort()).toEqual(Object.keys(CALLS).sort());
  });

  test.each(recorded)("$name decodes with nothing missing", async ({ name, path }) => {
    const [method, call] = CALLS[name] ?? expect.unreachable(name);
    const body = readFileSync(join(root, "responses", name));
    let requested = "";
    const client = new SmiteBrainClient({
      fetch: async (url) => {
        requested = url.replace("https://api.smitebrain.com", "");
        return new Response(new Uint8Array(body));
      },
    });
    const response = await call(client);
    expect(sorted(requested)).toBe(sorted(path));
    const { wire } =
      ENDPOINTS.find((endpoint) => endpoint.method === method) ?? expect.unreachable();
    const missing = omissions(wire, JSON.parse(body.toString()) as Json, response);
    expect(missing.filter((path) => !omittedLikeRust(method).includes(path))).toEqual([]);
  });
});
