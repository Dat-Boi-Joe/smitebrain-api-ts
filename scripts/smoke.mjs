// Imports the built package by its name, the way plain Node would, and makes one call.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ApiError, DEFAULT_USER_AGENT, SmiteBrainClient } from "smitebrain-api";

const manifest = readFileSync(new URL("../test/fixtures/manifest.json", import.meta.url));
const client = new SmiteBrainClient({
  fetch: async (url, init) => {
    assert.equal(url, "https://api.smitebrain.com/v1");
    assert.equal(new Headers(init.headers).get("user-agent"), DEFAULT_USER_AGENT);
    return new Response(manifest);
  },
});
assert.equal((await client.manifest()).data.currentPatch, "ob50");

const failing = new SmiteBrainClient({ fetch: async () => new Response(null, { status: 503 }) });
await assert.rejects(failing.manifest(), ApiError);
console.log("smoke test passed on Node", process.version);
