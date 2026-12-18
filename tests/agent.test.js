import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { demo } from "../agent/demo.js";
test("MCP discovery, scripted animation, linked revision edits, inspection, rollback and invalid inputs", async () => {
  const client = new Client({ name: "r4-test", version: "1" });
  await client.connect(
    new StdioClientTransport({
      command: process.execPath,
      args: ["agent/start.js", "mcp"],
      env: { R4_LIBRARY: await mkdtemp(join(tmpdir(), "r4test-")) },
    }),
  );
  try {
    const tools = await client.listTools();
    const names = new Set(tools.tools.map((t) => t.name));
    for (const tool of [
      "song_import",
      "song_analyze",
      "song_score",
      "music_midi",
      "music_arrange",
      "music_listen",
      "music_start",
      "music_stop",
      "music_status",
      "preview",
      "deploy",
      "script",
    ])
      assert.ok(names.has(tool), tool);
    const prompts = await client.listPrompts();
    assert.ok(prompts.prompts.some((p) => p.name === "score_the_room"));
    const run = async (name, args = {}) => {
      const r = await client.callTool({ name, arguments: args });
      if (r.isError) throw Error(r.content[0].text);
      if (name === "inspect") assert.equal(r.content[1].type, "image");
      return JSON.parse(r.content[0].text);
    };
    const catalog = await run("catalog");
    for (const zone of ["Room left", "Room right", "Wall left", "Wall right"])
      assert.ok(catalog.zones.includes(zone));
    const id = "tidal-crossing";
    const result = await demo(run);
    assert.equal(result.frames, 100);
    assert.equal(result.blackFrames, 0);
    await assert.rejects(
      run("timing", { id, revision: 1, seconds: 6 }),
      /conflict/,
    );
    await run("script", { id, revision: 4, index: 0, params: { width: 0.3 } });
    assert.equal(
      (await run("read", { id })).project.layers[0].script.params.width,
      0.3,
    );
    await run("restore", { id, revision: 5, from: 4 });
    assert.equal((await run("history", { id })).length, 6);
    await assert.rejects(run("create", { id: "../escape" }));
    await assert.rejects(
      run("script", {
        id,
        revision: 6,
        source: "function pixel(){return process.env}",
      }),
      /process/,
    );
    await assert.rejects(
      run("script", { id, revision: 6, source: "while(true){}" }),
      /interrupt/,
    );
    assert.equal((await run("history", { id })).length, 6);
  } finally {
    await client.close();
  }
});
