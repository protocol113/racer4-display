import test from "node:test";
import assert from "node:assert/strict";
import https from "node:https";
import { once } from "node:events";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { identity } from "../web/bridge.js";
import { connect, drone } from "../scripts/drone.js";

test("USB pairing export authenticates local Studio to a simulated HTTPS bridge", async (t) => {
  const folder = await mkdtemp(join(tmpdir(), "r4pair-"));
  const { data } = await identity();
  const { host, cert, key, token } = JSON.parse(
    new TextDecoder().decode(data).split("\0")[0],
  );
  const server = https.createServer({ cert, key }, (req, res) => {
    assert.equal(req.headers.authorization, "Bearer " + token);
    assert.equal(req.headers.host, host + ".local");
    assert.equal(req.url, "/api/status");
    res.end(
      JSON.stringify({
        extended: true,
        slots: 7,
        brightness: 128,
        savedLoop: true,
      }),
    );
  });
  t.after(async () => {
    server.close();
    server.closeAllConnections();
    await rm(folder, { recursive: true, force: true });
  });
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const request = https.request;
  t.mock.method(https, "request", (options, cb) =>
    request({ ...options, port: server.address().port }, cb),
  );
  delete process.env.R4_KEYS;
  delete process.env.R4_MAC;
  process.env.R4_IP = "127.0.0.1";
  process.env.R4_PAIR = join(folder, "studio.r4pair");
  await writeFile(process.env.R4_PAIR, JSON.stringify({ cert, token }), {
    mode: 0o600,
  });
  await connect();
  let status, body;
  await drone(
    { method: "GET", url: "/drone/status", headers: { "x-r4-studio": "1" } },
    {
      writeHead(code) {
        status = code;
      },
      end(data) {
        body = JSON.parse(data);
      },
    },
  );
  assert.equal(status, 200);
  assert.equal(body.host, host + ".local");
  assert.equal(body.slots, 7);
  assert(!JSON.stringify(body).includes(token));
});
