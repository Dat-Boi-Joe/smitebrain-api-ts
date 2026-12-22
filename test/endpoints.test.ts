/** Every endpoint, through the public client, against a local server that plays recordings. */
import { describe, expect, test } from "vitest";
import { type ApiResponse, isItemSlot, isRank, isRole, opponents } from "../src/index.js";
import { ENDPOINTS, omissions, omittedLikeRust } from "./endpoints.js";
import {
  fixture,
  headersOf,
  type Json,
  patched,
  RELEASE,
  STALE_ETAG,
  serve,
  serveFixture,
} from "./support.js";

/** Serve one body for whatever is asked. */
const serveBody = (body: string) =>
  serve({ headers: { "content-type": "application/json" }, body });

describe.each(ENDPOINTS)("$method", (endpoint) => {
  const { fixture: name, plain, conditional, url, full, fullUrl, wire, method } = endpoint;
  const headers = headersOf(name);
  // The bulk endpoints name their own limit after the general one.
  const bulk = ["gods", "items", "bulkGodDetails", "bulkRecentBuilds"].includes(method);
  const rateLimitPolicy = bulk ? "120;w=60, 30;w=60" : "120;w=60";

  test("requests its path with only the required parameters", async () => {
    const server = await serveFixture(name);
    await plain(server.client());
    expect(server.received).toHaveLength(1);
    expect(server.received[0]).toMatchObject({ method: "GET", url, body: "" });
    expect(server.received[0]?.headers).not.toHaveProperty("if-none-match");
  });

  test("leaves out options that are undefined", async () => {
    const server = await serveFixture(name);
    const unset = { release: undefined, role: undefined, limit: undefined, signal: undefined };
    await plain(server.client(), unset);
    expect(server.received[0]?.url).toBe(url);
  });

  test.runIf(full)("sends every option as the API spells it", async () => {
    const server = await serveFixture(name);
    await full?.(server.client());
    expect(server.received.map((request) => request.url)).toEqual([fullUrl]);
  });

  test("returns everything in the recording, with its release and headers", async () => {
    const server = await serveFixture(name);
    const response = await plain(server.client());
    const sent = JSON.parse(fixture(name)) as Json;
    expect(response).toMatchObject({
      release: sent.meta.release,
      etag: headers.etag,
      cacheLifetimeMs: method === "manifest" ? 0 : 300_000,
      rateLimitPolicy,
    });
    expect(response).not.toHaveProperty("modified");
    const allowed = omittedLikeRust(method);
    expect(omissions(wire, sent, response).filter((path) => !allowed.includes(path))).toEqual([]);
  });

  test("sends a prior ETag and reports not modified", async () => {
    const server = await serveFixture(name);
    const etag = headers.etag ?? "";
    const answer = await conditional(server.client(), { ifNoneMatch: etag });
    expect(server.received).toHaveLength(1);
    expect(server.received[0]).toMatchObject({ url, headers: { "if-none-match": etag } });
    expect(answer).toEqual({
      modified: false,
      etag,
      cacheLifetimeMs: method === "manifest" ? 0 : 300_000,
      rateLimitPolicy,
    });
  });

  test("returns fresh data for a stale ETag", async () => {
    const server = await serveFixture(name);
    const answer = await conditional(server.client(), { ifNoneMatch: STALE_ETAG });
    const response = await plain(server.client());
    expect(answer).toEqual({ ...response, modified: true });
  });

  test("ignores unknown fields", async () => {
    const body = patched(name, (json) => {
      const add = (value: Json): void => {
        if (typeof value !== "object" || value === null) return;
        for (const child of Object.values(value)) add(child);
        // Maps keyed by ID hold any key, and pairs are fixed: leave both alone.
        if (!Array.isArray(value))
          Object.defineProperty(value, "x-new", { value: { a: [1] }, enumerable: true });
      };
      for (const row of Array.isArray(json.data) ? json.data : [json.data]) {
        if (method !== "manifest") add(row);
      }
      json["x-new"] = 1;
      json.meta["x-new"] = [null];
    });
    const original = await plain((await serveFixture(name)).client());
    const extended = (await plain((await serveBody(body)).client())) as ApiResponse<unknown>;
    expect(extended.data).toEqual(original.data);
  });

  test("a body of the wrong shape is a decode error", async () => {
    for (const body of [
      JSON.stringify({ data: 7, meta: { release: RELEASE } }),
      patched(name, (json) => delete json.meta.release),
      patched(name, (json) => delete json.data),
      patched(name, (json) => delete json.meta),
      "[]",
      "null",
    ]) {
      const server = await serveBody(body);
      await expect(plain(server.client())).rejects.toMatchObject({ kind: "decode" });
    }
  });
});

test("a response without the metadata headers has none", async () => {
  const server = await serveBody(fixture("manifest"));
  expect(await server.client().manifest()).toMatchObject({
    etag: null,
    cacheLifetimeMs: null,
    rateLimitPolicy: null,
  });
});

test("a null ETag sends no condition and is always fresh", async () => {
  const server = await serveFixture("manifest");
  const answer = await server.client().manifest({ ifNoneMatch: null });
  expect(server.received[0]?.headers).not.toHaveProperty("if-none-match");
  expect(answer.modified).toBe(true);
});

describe("cache lifetime", () => {
  test.each([
    ["public, max-age=300", 300_000],
    ["no-cache", 0],
    ["no-store", 0],
    ["max-age=60, No-Cache", 0],
    ['Max-Age="30"', 30_000],
    [" max-age = 5 ", 5_000],
    ["max-age=soon", null],
    ["max-age=-1", null],
    ["public", null],
  ])("%s", async (value, expected) => {
    const server = await serve({
      headers: { "cache-control": value },
      body: fixture("manifest"),
    });
    expect((await server.client().manifest()).cacheLifetimeMs).toBe(expected);
  });
});

describe("catalogue values", () => {
  // Synthetic: the spec says a window's samples are null while it is pending.
  test("the manifest has null samples for a pending window", async () => {
    const body = JSON.parse(fixture("manifest"));
    body.data.scopes.samples["current-patch"] = null;
    const { data } = await (await serveBody(JSON.stringify(body))).client().manifest();
    expect(data.scopes.samples["current-patch"]).toBeNull();
    expect(data.scopes.samples["30d"]).not.toBeNull();
  });

  test("the manifest names the release, windows and licence", async () => {
    const { data } = await (await serveFixture("manifest")).client().manifest();
    expect(data.release).toBe(RELEASE);
    expect(data.currentPatch).toBe("ob50");
    expect(data.scopes.ranks[1]).toEqual({ id: "master", minSr: 4400, label: "Master and above" });
    expect(data.scopes.windows.find((window) => window.id === "7d")?.patch).toBeNull();
    expect(data.license.attribution).toBe("Stats by smitebrain");
  });

  test("the home links to the documentation", async () => {
    const { data } = await (await serveFixture("home")).client().home();
    expect(data.stability).toBe("beta");
    expect(data.links.quickStart).toBe("https://api.smitebrain.com/docs/quick-start.md");
  });

  test("a god carries its kit, with pairs as named fields", async () => {
    const { data: god } = await (await serveFixture("god.god_18")).client().god("god_18");
    const sent = JSON.parse(fixture("god.god_18")) as Json;
    expect(god).toMatchObject({ id: "god_18", name: "Achilles", status: "active" });
    expect(god.icon).toBe("https://api.smitebrain.com/v1/media/gods/icons/achilles.png");
    const [level, value] = sent.data.baseStats[0].points[0];
    expect(god.baseStats[0]?.points[0]).toEqual({ level, value });
    expect(god.xpToReach[0]).toEqual({ level: 1, xp: 0 });
    expect(god.abilities[0]).toMatchObject({ slot: 0, kind: "passive", stance: null });
  });

  test("the catalogue entry equals the single god", async () => {
    const gods = await (await serveFixture("gods.trimmed")).client().gods();
    const single = await (await serveFixture("god.god_18")).client().god("god_18");
    expect(gods.data.find((god) => god.id === "god_18")).toEqual(single.data);
    expect(gods.data.find((god) => god.id === "god_20")?.alternateAbilities[0]?.stance).toEqual(
      expect.any(String),
    );
  });

  /** Synthetic body: the recorded release has no removed god. */
  test("a removed god keeps only its identity", async () => {
    const body = JSON.stringify({
      data: {
        id: "god_1",
        name: "Gone",
        slug: "gone",
        gameId: null,
        status: "removed",
        lastSeenPatch: "ob40",
      },
      meta: { release: RELEASE },
    });
    const { data } = await (await serveBody(body)).client().god("god_1");
    expect(data).toMatchObject({
      status: "removed",
      lastSeenPatch: "ob40",
      icon: null,
      classes: null,
    });
    expect(data.abilities).toEqual([]);
    expect(data.ratings).toBeNull();
  });

  test("an item has its cost, stats and recipe names", async () => {
    const { data } = await (await serveFixture("item.item_2")).client().item("item_2");
    expect(data.item).toMatchObject({ cost: 1200, combineCost: 200, tier: 2, type: "item" });
    expect(data.item.stats[1]).toEqual({
      stat: "lifesteal",
      label: "Lifesteal",
      value: 4,
      unit: "percent",
    });
    expect(data.item.buildsFrom.map((id) => data.names[id])).toEqual(["Axe", "Scythe"]);
    expect(data.requested).toBeNull();
  });

  test("a removed item keeps only its identity", async () => {
    const { data } = await (await serveFixture("items.trimmed")).client().items();
    const removed = data.find((item) => item.status === "removed");
    expect(removed).toMatchObject({
      name: "Bagua Mirror",
      cost: null,
      hasActiveEffect: false,
      stats: [],
    });
    expect(removed?.shop).toEqual({ categories: [], roles: [], stats: [] });
    expect(new Set(data.map((item) => item.type)).size).toBe(7);
  });

  /** Edited recording: no partial-name lookup was recorded. */
  test("an item found by a partial name says what was matched", async () => {
    const requested = { input: "sickle", id: "item_2", name: "Adamantine Sickle" };
    const body = patched("item.item_2", (json) => {
      json.meta.requested = requested;
    });
    const { data } = await (await serveBody(body)).client().item("sickle");
    expect(data.requested).toEqual(requested);
  });

  test("patches and ranks", async () => {
    const patches = await (await serveFixture("patches")).client().patches();
    expect(patches.data[0]).toEqual({
      id: "ob50",
      name: "Open Beta 50",
      startsAt: "2026-12-15T11:30:00Z",
      endsAt: null,
      statsWindow: true,
      recentBuilds: true,
    });
    const ranks = await (await serveFixture("ranks")).client().ranks();
    expect(ranks.data.at(-1)).toMatchObject({
      id: "deity",
      maxSr: null,
      topPlayers: 100,
      statsRank: "demigod",
    });
    expect(ranks.data[0]?.statsRank).toBeNull();
    const [atSr] = (await (await serveFixture("ranks.sr-4500")).client().ranks({ sr: 4500 })).data;
    expect(atSr).toMatchObject({ id: "master-3", tier: "master", statsRank: "master" });
  });

  test("a search says how each record matched", async () => {
    const { data } = await (await serveFixture("search.q-blood")).client().search("blood");
    expect(data.count).toEqual({ matched: 4, returned: 4 });
    expect(data.matches[1]).toMatchObject({
      type: "starter",
      tier: null,
      upgradeOf: "item_193",
      god: null,
    });
    expect(data.notes).toEqual([]);
  });

  test("a search without matches is empty, with a note", async () => {
    const { data } = await (await serveFixture("search.q-zzqxjvkwpy"))
      .client()
      .search("zzqxjvkwpy");
    expect(data.matches).toEqual([]);
    expect(data.notes[0]?.code).toBe("no_rows");
  });

  test("an empty list of kinds is not sent", async () => {
    const server = await serveFixture("search.q-ach");
    await server.client().search("ach", { types: [] });
    expect(server.received[0]?.url).toBe("/v1/search?q=ach");
  });
});

describe("stats values", () => {
  test("god stats", async () => {
    const { data } = await (await serveFixture("stats-gods.rank-master"))
      .client()
      .godStats("master");
    expect(data.gods).toHaveLength(98);
    expect(data.sample).toEqual({
      matches: 2318,
      games: 13744,
      wins: 7147,
      winRate: 0.52,
      playersPerMatch: 5.954,
    });
    expect(data.computedAt).toBe("2026-12-18T01:14:44Z");
    expect(data.names.god_18).toBe("Achilles");
  });

  test("one god in detail", async () => {
    const server = await serveFixture("stats-god.god_18.rank-master");
    const { god, count } = (await server.client().godStatsDetail("god_18", "master")).data;
    expect(god).toMatchObject({ god: "god_18", games: 89, winRate: 0.5169, unknownAspectGames: 0 });
    expect(god.averages.kills).toBe(8.1);
    expect(god.aspects[0]).toMatchObject({ aspect: null, games: 73 });
    expect(god.starters[0]).toMatchObject({ upgradesTo: "item_163", upgradedGames: 23 });
    expect(god.core[0]).toMatchObject({ item: "item_110", type: "item", tier: 3 });
    expect(god.matchups[0]).toMatchObject({
      opponent: "god_83",
      delta: -0.0958,
      opponentRole: "solo",
    });
    expect(count?.core).toEqual({ matched: 64, returned: 10 });
  });

  test("a god by rank", async () => {
    const { data } = await (await serveFixture("stats-god-ranks.god_18"))
      .client()
      .godRankStats("god_18");
    expect(data.bands.map((band) => band.maxSr)).toEqual([4399, 4999, null]);
    expect(data.bandDelta).toBeNull();
    expect(data.floors[2]).toMatchObject({
      rank: { id: "demigod", minSr: 5000 },
      pickRate: 0.0327,
    });
    expect(data.sample?.demigod.games).toBe(6089);
  });

  test("matchups against a baseline", async () => {
    const server = await serveFixture("stats-god-matchups.god_18.rank-master");
    const { data } = await server.client().godMatchups("god_18", "master");
    expect(data.baseline).toEqual({ games: 697, wins: 331, winRate: 0.4749 });
    expect(data.matchups[0]).toMatchObject({ opponent: "god_87", delta: -0.0984 });
  });

  test("items in their slots", async () => {
    const { data } = await (await serveFixture("stats-items.rank-master"))
      .client()
      .itemStats("master");
    expect(data.items[0]).toMatchObject({
      item: "item_221",
      slot: "curio",
      upgradesTo: null,
      upgradedGames: null,
    });
    expect(data.items.find((row) => row.item === "item_153")).toMatchObject({
      upgradesTo: "item_163",
      upgradedGames: 1566,
    });
  });

  test("one item, and one aspect", async () => {
    const item = await (await serveFixture("stats-item.item_2.rank-master"))
      .client()
      .itemStatsDetail("item_2", "master");
    expect(item.data.item.slots[0]).toMatchObject({
      slot: "core",
      useRate: 0.0022,
      slotRank: 170,
      slotItems: 197,
    });
    expect(item.data.item.gods).toHaveLength(10);
    expect(item.data.item.aspects).toEqual([]);
    const aspect = await (await serveFixture("stats-item.aspect_54.rank-master"))
      .client()
      .itemStatsDetail("aspect_54", "master");
    expect(aspect.data.item).toMatchObject({ kind: "aspect", summary: null, slots: [] });
    expect(aspect.data.item.aspects[0]).toMatchObject({ god: "god_25", delta: 0.054 });
  });

  test("aspects, with the threshold the API applied", async () => {
    const { data } = await (await serveFixture("stats-aspects.rank-master"))
      .client()
      .aspectStats("master");
    expect(data.minGames).toBe(0);
    expect(data.aspects[0]).toMatchObject({
      aspect: "aspect_54",
      withoutAspect: { games: 49 },
      excerpt: null,
    });
  });

  test("counter-picks against one and several opponents", async () => {
    const one = await (await serveFixture("stats-matchups.opponent-god_18.rank-master.role-mid"))
      .client()
      .counterPicks("master", "mid", ["god_18"]);
    expect(one.data.picks[0]).toMatchObject({
      god: "god_76",
      games: 2266,
      against: { games: 49, delta: 0.1771 },
    });
    expect(one.data.picks[0]?.matchups[0]?.opponentRole).toBeNull();
    expect(one.data.opponents[0]?.roles[0]).toMatchObject({ role: "solo", share: 0.5524 });
    const server = await serveFixture(
      "stats-matchups.opponent-god_18-god_76-god_82.rank-master.role-mid",
    );
    const three = await server
      .client()
      .counterPicks("master", "mid", opponents(["god_18", "god_76", "god_82"]));
    expect(server.received[0]?.url).toBe(
      "/v1/stats/matchups?rank=master&role=mid&opponent=god_18%2Cgod_76%2Cgod_82",
    );
    expect(three.data.opponents).toHaveLength(3);
  });

  test("rank and patch trends", async () => {
    const ranks = await (await serveFixture("stats-ranks")).client().rankTrends();
    expect(ranks.data.scope).toMatchObject({
      role: null,
      minGames: 50,
      window: { id: "30d", patch: null },
    });
    expect(ranks.data.sample?.obsidian.matches).toBe(57878);
    const patches = await (await serveFixture("stats-patches.rank-master"))
      .client()
      .patchTrends("master");
    expect(patches.data.gods[0]).toMatchObject({
      god: "god_35",
      previous: { patch: "ob49" },
      current: { patch: "ob50" },
      winRateDelta: 0.0688,
    });
    expect(patches.data.scope?.previousWindow?.patches).toEqual(["ob49"]);
    expect(patches.data.previousSample?.games).toBe(66891);
  });

  test("recent builds", async () => {
    const one = await (await serveFixture("recent-builds.god_18.rank-master.trimmed"))
      .client()
      .godRecentBuilds("god_18", "master");
    expect(one.data).toMatchObject({
      god: "god_18",
      count: { matched: 152, returned: 152, kept: 50 },
    });
    expect(one.data.scope).toMatchObject({
      role: null,
      roleRequested: null,
      result: null,
      rank: { id: "master" },
    });
    const all = await (await serveFixture("recent-builds.rank-master.trimmed"))
      .client()
      .bulkRecentBuilds("master");
    const equipment = all.data.gods.flatMap((god) =>
      god.builds.flatMap((build) => build.equipment),
    );
    expect(equipment.find((entry) => entry.derived)).toMatchObject({
      slot: "core",
      position: null,
      item: "item_1",
    });
    expect(equipment.filter((entry) => !entry.derived).length).toBeGreaterThan(0);
  });
});

/** Edited recordings: values the API does not send today. */
describe("forward compatibility", () => {
  test("unknown enum values are passed through", async () => {
    const god = await serveBody(
      patched("god.god_18", ({ data }) => {
        data.status = "vaulted";
        data.range = "psychic";
        data.recommendedRoles = ["roamer"];
        data.abilities[0].kind = "stance";
        data.baseStats[0].stat = "luck";
      }),
    );
    const { data } = await god.client().god("god_18");
    expect(data).toMatchObject({
      status: "vaulted",
      range: "psychic",
      recommendedRoles: ["roamer"],
    });
    expect(data.abilities[0]?.kind).toBe("stance");
    expect(data.baseStats[0]?.stat).toBe("luck");

    const trends = await serveBody(
      patched("stats-ranks", ({ data, meta }) => {
        data[0].bands[0].band = "deity-only";
        meta.scope.window.id = "ob99";
        meta.scope.role = "roamer";
      }),
    );
    const { gods, scope } = (await trends.client().rankTrends()).data;
    expect(gods[0]?.bands[0]?.band).toBe("deity-only");
    expect(scope).toMatchObject({ role: "roamer", window: { id: "ob99" } });
  });

  test("optional fields may be null or missing", async () => {
    const body = patched("stats-gods.rank-master", (json) => {
      json.data[0].winRate = null;
      delete json.data[0].pickRate;
      delete json.data[0].averages;
      delete json.data[0].roles;
      json.meta = { release: json.meta.release };
    });
    const { data } = await (await serveBody(body)).client().godStats("master");
    expect(data.gods[0]).toMatchObject({
      winRate: null,
      pickRate: null,
      roles: [],
      averages: { kills: null },
    });
    expect(data).toMatchObject({ computedAt: null, sample: null, count: null, names: {} });
  });

  test("a missing previous patch leaves empty patch trends", async () => {
    const body = patched("stats-patches.rank-master", ({ data, meta }) => {
      data.length = 0;
      delete meta.previousSample;
      meta.scope.previousWindow = null;
    });
    const { data } = await (await serveBody(body)).client().patchTrends("master");
    expect(data).toMatchObject({ gods: [], previousSample: null, scope: { previousWindow: null } });
  });
});

/** As in the Rust crate: a default covers a missing field, not one that is `null`. */
describe("malformed fields", () => {
  test.each<[string, string, (json: Json) => void]>([
    ["a missing required field", "data[1].name", ({ data }) => delete data[1].name],
    [
      "a string that is a number",
      "data[0].id",
      ({ data }) => {
        data[0].id = 18;
      },
    ],
    [
      "a null list",
      "data[0].abilities",
      ({ data }) => {
        data[0].abilities = null;
      },
    ],
    [
      "a fractional count",
      "data[0].gameId",
      ({ data }) => {
        data[0].gameId = 1.5;
      },
    ],
    [
      "a negative count",
      "data[0].abilities[0].slot",
      ({ data }) => {
        data[0].abilities[0].slot = -1;
      },
    ],
    [
      "a small number that is too large",
      "data[0].abilities[0].slot",
      ({ data }) => {
        data[0].abilities[0].slot = 2 ** 32;
      },
    ],
    [
      "a pair of three",
      "data[0].xpToReach[0]",
      ({ data }) => {
        data[0].xpToReach[0].push(1);
      },
    ],
    [
      "an enum that is not a string",
      "data[0].status",
      ({ data }) => {
        data[0].status = true;
      },
    ],
    [
      "an object that is a list",
      "data[0].ratings",
      ({ data }) => {
        data[0].ratings = [];
      },
    ],
    [
      "a release that is not a string",
      "meta.release",
      ({ meta }) => {
        meta.release = 1;
      },
    ],
  ])("%s is a decode error that says where", async (_, path, edit) => {
    const server = await serveBody(patched("gods.trimmed", edit));
    await expect(server.client().gods()).rejects.toMatchObject({
      name: "DecodeError",
      path,
      message: expect.stringContaining(path),
    });
  });
});

describe("identifiers in the path", () => {
  test.each([
    ["Hua Mulan", "Hua%20Mulan"],
    ["Devourer's (Gauntlet)!*", "Devourer%27s%20%28Gauntlet%29%21%2A"],
    ["a/b?c#d%20", "a%2Fb%3Fc%23d%2520"],
    ["Nü Wa", "N%C3%BC%20Wa"],
    ["a-b_c.d~e", "a-b_c.d~e"],
  ])("%s is one encoded segment", async (identifier, segment) => {
    const server = await serveFixture("god.god_18");
    await server.client().god(identifier);
    expect(server.received[0]?.url).toBe(`/v1/gods/${segment}`);
  });
});

describe("opponents", () => {
  test("holds one to five names in order", () => {
    expect(opponents(new Set(["thor"]))).toEqual(["thor"]);
    expect(opponents(["a", "b", "c", "d", "e"])).toEqual(["a", "b", "c", "d", "e"]);
  });

  test.each([
    [[], { reason: "empty" }],
    [["a", "b", "c", "d", "e", "f"], { reason: "too-many", count: 6 }],
    [["thor", " "], { reason: "invalid-name", name: " " }],
    [["thor,ymir"], { reason: "invalid-name", name: "thor,ymir" }],
  ])("rejects %j", (names, problem) => {
    expect(() => opponents(names)).toThrow(
      expect.objectContaining({ name: "InvalidOpponentsError", problem }),
    );
  });

  test("are checked again before anything is sent", async () => {
    const server = await serveFixture("manifest");
    await expect(server.client().counterPicks("master", "mid", ["a,b"])).rejects.toMatchObject({
      kind: "invalid-argument",
    });
    expect(server.received).toEqual([]);
  });
});

test("the guards tell known filter values from unknown ones", () => {
  expect([isRank("master"), isRank("deity"), isRank(null)]).toEqual([true, false, false]);
  expect([isRole("mid"), isRole("main")]).toEqual([true, false]);
  expect([isItemSlot("unknown"), isItemSlot("ward")]).toEqual([true, false]);
});
