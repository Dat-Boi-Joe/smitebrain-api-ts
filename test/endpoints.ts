import type {
  ApiResponse,
  CallOptions,
  ConditionalOptions,
  Revalidated,
  SmiteBrainClient,
} from "../src/index.js";
import type { Json } from "./support.js";

/** One endpoint method, described once for the tests that treat all of them alike. */
export interface EndpointCase {
  method: keyof SmiteBrainClient;
  fixture: string;
  /** The method with only its required arguments. */
  plain: (client: SmiteBrainClient, options?: CallOptions) => Promise<ApiResponse<unknown>>;
  conditional: (
    client: SmiteBrainClient,
    options: ConditionalOptions,
  ) => Promise<Revalidated<ApiResponse<unknown>>>;
  /** The path and query string `plain` must request. */
  url: string;
  /** The method with every option set, and what it must request. */
  full?: (client: SmiteBrainClient) => Promise<ApiResponse<unknown>>;
  fullUrl?: string;
  /** Puts a result back into the `{ data, meta }` shape the API sent. */
  wire: (data: Json) => { data: Json; meta: Json };
}

const release = "r1797556484-e85ff0bde96f4bb4";
const pin = `release=${release}`;

const asData = (data: Json) => ({ data, meta: {} });
const rowsIn = (key: string) => (result: Json) => {
  const { [key]: data, ...meta } = result;
  return { data, meta };
};

/** Build a case. `call` gets the client and the options to pass on. */
function endpoint(
  method: keyof SmiteBrainClient,
  fixture: string,
  url: string,
  wire: EndpointCase["wire"],
  calls: Pick<EndpointCase, "plain" | "conditional">,
  full?: [run: (client: SmiteBrainClient) => Promise<ApiResponse<unknown>>, url: string],
): EndpointCase {
  return {
    method,
    fixture,
    url,
    wire,
    ...calls,
    ...(full && { full: full[0], fullUrl: full[1] }),
  };
}

export const ENDPOINTS: EndpointCase[] = [
  endpoint("manifest", "manifest", "/v1", asData, {
    plain: (c, o) => c.manifest(o),
    conditional: (c, o) => c.manifest(o),
  }),
  endpoint(
    "home",
    "home",
    "/",
    asData,
    { plain: (c, o) => c.home(o), conditional: (c, o) => c.home(o) },
    [(c) => c.home({ release }), `/?${pin}`],
  ),
  endpoint(
    "gods",
    "gods.trimmed",
    "/v1/gods",
    asData,
    { plain: (c, o) => c.gods(o), conditional: (c, o) => c.gods(o) },
    [(c) => c.gods({ release }), `/v1/gods?${pin}`],
  ),
  endpoint(
    "god",
    "god.god_18",
    "/v1/gods/god_18",
    asData,
    { plain: (c, o) => c.god("god_18", o), conditional: (c, o) => c.god("god_18", o) },
    [(c) => c.god("Hua Mulan", { release }), `/v1/gods/Hua%20Mulan?${pin}`],
  ),
  endpoint(
    "items",
    "items.trimmed",
    "/v1/items",
    asData,
    { plain: (c, o) => c.items(o), conditional: (c, o) => c.items(o) },
    [(c) => c.items({ release }), `/v1/items?${pin}`],
  ),
  endpoint(
    "item",
    "item.item_2",
    "/v1/items/item_2",
    rowsIn("item"),
    { plain: (c, o) => c.item("item_2", o), conditional: (c, o) => c.item("item_2", o) },
    [(c) => c.item("Devourer's Gauntlet", { release }), `/v1/items/Devourer%27s%20Gauntlet?${pin}`],
  ),
  endpoint(
    "patches",
    "patches",
    "/v1/patches",
    asData,
    { plain: (c, o) => c.patches(o), conditional: (c, o) => c.patches(o) },
    [(c) => c.patches({ release }), `/v1/patches?${pin}`],
  ),
  endpoint(
    "ranks",
    "ranks",
    "/v1/ranks",
    asData,
    { plain: (c, o) => c.ranks(o), conditional: (c, o) => c.ranks(o) },
    [(c) => c.ranks({ sr: 4500, release }), `/v1/ranks?${pin}&sr=4500`],
  ),
  endpoint(
    "search",
    "search.q-blood",
    "/v1/search?q=blood",
    rowsIn("matches"),
    { plain: (c, o) => c.search("blood", o), conditional: (c, o) => c.search("blood", o) },
    [
      (c) => c.search("anti heal & más", { types: ["god-item", "aspect"], limit: 5, release }),
      `/v1/search?q=anti+heal+%26+m%C3%A1s&type=god-item%2Caspect&limit=5&${pin}`,
    ],
  ),
  endpoint(
    "names",
    "names",
    "/v1/names",
    asData,
    { plain: (c, o) => c.names(o), conditional: (c, o) => c.names(o) },
    [(c) => c.names({ release }), `/v1/names?${pin}`],
  ),
  endpoint(
    "godStats",
    "stats-gods.rank-master",
    "/v1/stats/gods?rank=master",
    rowsIn("gods"),
    { plain: (c, o) => c.godStats("master", o), conditional: (c, o) => c.godStats("master", o) },
    [
      (c) =>
        c.godStats("demigod", {
          role: "jungle",
          window: { patch: "ob49" },
          sort: "winRateLowerBound",
          minGames: 50,
          limit: 10,
          release,
        }),
      `/v1/stats/gods?rank=demigod&role=jungle&window=ob49&sort=winRateLowerBound&minGames=50&limit=10&${pin}`,
    ],
  ),
  endpoint(
    "godStatsDetail",
    "stats-god.god_18.rank-master",
    "/v1/stats/gods/god_18?rank=master",
    rowsIn("god"),
    {
      plain: (c, o) => c.godStatsDetail("god_18", "master", o),
      conditional: (c, o) => c.godStatsDetail("god_18", "master", o),
    },
    [
      (c) =>
        c.godStatsDetail("Hua Mulan", "obsidian", {
          role: "main",
          window: "30d",
          minGames: 0,
          limit: 50,
          includeComponents: false,
          release,
        }),
      `/v1/stats/gods/Hua%20Mulan?rank=obsidian&role=main&window=30d&minGames=0&limit=50&includeComponents=false&${pin}`,
    ],
  ),
  endpoint(
    "bulkGodDetails",
    "stats-god-details.rank-master.trimmed",
    "/v1/stats/god-details?rank=master",
    rowsIn("gods"),
    {
      plain: (c, o) => c.bulkGodDetails("master", o),
      conditional: (c, o) => c.bulkGodDetails("master", o),
    },
    [
      (c) =>
        c.bulkGodDetails("master", {
          role: "support",
          window: "previous-patch",
          minGames: 5,
          limit: 3,
          release,
        }),
      `/v1/stats/god-details?rank=master&role=support&window=previous-patch&minGames=5&limit=3&${pin}`,
    ],
  ),
  endpoint(
    "godRankStats",
    "stats-god-ranks.god_18",
    "/v1/stats/gods/god_18/ranks",
    ({ god, bands, bandDelta, floors, ...meta }) => ({
      data: { god, bands, bandDelta, floors },
      meta,
    }),
    {
      plain: (c, o) => c.godRankStats("god_18", o),
      conditional: (c, o) => c.godRankStats("god_18", o),
    },
    [
      (c) => c.godRankStats("Hua Mulan", { role: "main", window: "14d", release }),
      `/v1/stats/gods/Hua%20Mulan/ranks?role=main&window=14d&${pin}`,
    ],
  ),
  endpoint(
    "godMatchups",
    "stats-god-matchups.god_18.rank-master",
    "/v1/stats/gods/god_18/matchups?rank=master",
    ({ god, baseline, matchups, ...meta }) => ({ data: { god, baseline, matchups }, meta }),
    {
      plain: (c, o) => c.godMatchups("god_18", "master", o),
      conditional: (c, o) => c.godMatchups("god_18", "master", o),
    },
    [
      (c) =>
        c.godMatchups("Hua Mulan", "master", {
          role: "solo",
          window: "7d",
          opponent: "Baron Samedi",
          opponentRole: "mid",
          minGames: 10,
          limit: 20,
          order: "most-played",
          release,
        }),
      `/v1/stats/gods/Hua%20Mulan/matchups?rank=master&role=solo&window=7d&opponent=Baron+Samedi&opponentRole=mid&minGames=10&limit=20&order=most-played&${pin}`,
    ],
  ),
  endpoint(
    "itemStats",
    "stats-items.rank-master",
    "/v1/stats/items?rank=master",
    rowsIn("items"),
    { plain: (c, o) => c.itemStats("master", o), conditional: (c, o) => c.itemStats("master", o) },
    [
      (c) =>
        c.itemStats("master", {
          role: "carry",
          window: "current-patch",
          sort: "winRate",
          slot: "unknown",
          effect: "anti heal",
          minGames: 20,
          limit: 100,
          includeComponents: true,
          release,
        }),
      `/v1/stats/items?rank=master&role=carry&window=current-patch&sort=winRate&slot=unknown&effect=anti+heal&minGames=20&limit=100&includeComponents=true&${pin}`,
    ],
  ),
  endpoint(
    "itemStatsDetail",
    "stats-item.item_2.rank-master",
    "/v1/stats/items/item_2?rank=master",
    rowsIn("item"),
    {
      plain: (c, o) => c.itemStatsDetail("item_2", "master", o),
      conditional: (c, o) => c.itemStatsDetail("item_2", "master", o),
    },
    [
      (c) => c.itemStatsDetail("A/B?", "master", { role: "mid", window: "14d", release }),
      `/v1/stats/items/A%2FB%3F?rank=master&role=mid&window=14d&${pin}`,
    ],
  ),
  endpoint(
    "aspectStats",
    "stats-aspects.rank-master",
    "/v1/stats/aspects?rank=master",
    ({ aspects, minGames, ...meta }) => ({ data: aspects, meta: { ...meta, scope: { minGames } } }),
    {
      plain: (c, o) => c.aspectStats("master", o),
      conditional: (c, o) => c.aspectStats("master", o),
    },
    [
      (c) =>
        c.aspectStats("master", {
          role: "main",
          window: "30d",
          god: "Hua Mulan",
          order: "best",
          minGames: 25,
          limit: 1,
          release,
        }),
      `/v1/stats/aspects?rank=master&role=main&window=30d&god=Hua+Mulan&order=best&minGames=25&limit=1&${pin}`,
    ],
  ),
  endpoint(
    "counterPicks",
    "stats-matchups.opponent-god_18.rank-master.role-mid",
    "/v1/stats/matchups?rank=master&role=mid&opponent=god_18",
    rowsIn("picks"),
    {
      plain: (c, o) => c.counterPicks("master", "mid", ["god_18"], o),
      conditional: (c, o) => c.counterPicks("master", "mid", ["god_18"], o),
    },
    [
      (c) =>
        c.counterPicks("master", "mid", ["god_18", "Hua Mulan", "thor", "god_76", "god_82"], {
          window: { patch: "ob49" },
          order: "delta",
          minGames: 0,
          limit: 5,
          release,
        }),
      `/v1/stats/matchups?rank=master&role=mid&opponent=god_18%2CHua+Mulan%2Cthor%2Cgod_76%2Cgod_82&window=ob49&order=delta&minGames=0&limit=5&${pin}`,
    ],
  ),
  endpoint(
    "rankTrends",
    "stats-ranks",
    "/v1/stats/ranks",
    rowsIn("gods"),
    { plain: (c, o) => c.rankTrends(o), conditional: (c, o) => c.rankTrends(o) },
    [
      (c) =>
        c.rankTrends({
          role: "solo",
          window: "7d",
          minGames: 100,
          limit: 10,
          order: "rise",
          release,
        }),
      `/v1/stats/ranks?role=solo&window=7d&minGames=100&limit=10&order=rise&${pin}`,
    ],
  ),
  endpoint(
    "patchTrends",
    "stats-patches.rank-master",
    "/v1/stats/patches?rank=master",
    rowsIn("gods"),
    {
      plain: (c, o) => c.patchTrends("master", o),
      conditional: (c, o) => c.patchTrends("master", o),
    },
    [
      (c) =>
        c.patchTrends("master", {
          role: "main",
          god: "thor",
          minGames: 10,
          limit: 2,
          order: "most-played",
          release,
        }),
      `/v1/stats/patches?rank=master&role=main&god=thor&minGames=10&limit=2&order=most-played&${pin}`,
    ],
  ),
  endpoint(
    "bulkRecentBuilds",
    "recent-builds.rank-master.trimmed",
    "/v1/recent-builds?rank=master",
    rowsIn("gods"),
    {
      plain: (c, o) => c.bulkRecentBuilds("master", o),
      conditional: (c, o) => c.bulkRecentBuilds("master", o),
    },
    [
      (c) => c.bulkRecentBuilds("master", { role: "carry", window: "14d", release }),
      `/v1/recent-builds?rank=master&role=carry&window=14d&${pin}`,
    ],
  ),
  endpoint(
    "godRecentBuilds",
    "recent-builds.god_18.rank-master.trimmed",
    "/v1/recent-builds/god_18?rank=master",
    ({ god, builds, ...meta }) => ({ data: { god, builds }, meta }),
    {
      plain: (c, o) => c.godRecentBuilds("god_18", "master", o),
      conditional: (c, o) => c.godRecentBuilds("god_18", "master", o),
    },
    [
      (c) =>
        c.godRecentBuilds("Hua Mulan", "master", {
          role: "main",
          window: "7d",
          result: "loss",
          limit: 3,
          release,
        }),
      `/v1/recent-builds/Hua%20Mulan?rank=master&role=main&window=7d&result=loss&limit=3&${pin}`,
    ],
  ),
];

/**
 * Compare a result with the JSON it came from. Returns the places where a
 * value the API sent is missing from the result, or differs from it.
 */
export function differences(sent: Json, got: Json, path = ""): string[] {
  if (Array.isArray(sent)) {
    // `[level, value]` pairs become objects with two named fields.
    const values = Array.isArray(got) ? got : Object.values(got ?? {});
    if (values.length !== sent.length) return [`${path}: ${values.length} of ${sent.length} rows`];
    return sent.flatMap((value, index) => differences(value, values[index], `${path}[]`));
  }
  if (typeof sent === "object" && sent !== null) {
    return Object.keys(sent).flatMap((key) =>
      typeof got === "object" && got !== null && Object.hasOwn(got, key)
        ? differences(sent[key], got[key], `${path}.${key}`)
        : [`${path}.${key}`],
    );
  }
  return Object.is(sent, got) ? [] : [`${path}: sent ${sent}, got ${got}`];
}

/**
 * The places where a recorded body has more than the types say, without
 * repeats. Each one must be a field the Rust crate leaves out too.
 */
export function omissions(wire: EndpointCase["wire"], body: Json, result: ApiResponse<Json>) {
  const { data, meta } = wire(result.data);
  const found = differences(body, { data, meta: { ...meta, release: result.release } });
  return [...new Set(found)].sort();
}

/**
 * What the recordings have that neither this package nor the Rust crate
 * exposes. Anything else a recording has must be in the result.
 */
export function omittedLikeRust(method: EndpointCase["method"]): string[] {
  switch (method) {
    case "god":
      return [".meta.cataloguePatch", ".meta.names"];
    case "aspectStats":
      return [".meta.notes", ".meta.scope.rank", ".meta.scope.role", ".meta.scope.window"];
    case "gods":
    case "items":
    case "item":
    case "patches":
    case "ranks":
    case "search":
    case "names":
      return [".meta.cataloguePatch"];
    case "godStats":
    case "godStatsDetail":
    case "bulkGodDetails":
    case "godRankStats":
    case "godMatchups":
    case "itemStats":
    case "itemStatsDetail":
    case "counterPicks":
      return [".meta.notes", ".meta.scope"];
    default:
      return [];
  }
}
