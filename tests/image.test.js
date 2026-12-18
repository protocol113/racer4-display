import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { crc, USB } from "../web/usb.js";
import { identify, prepare, plan, equal, size, block } from "../web/image.js";
import { Board } from "../web/board.js";
test("backup, size and boot guards", async () => {
  const a = new Uint8Array(size),
    b = a.slice();
  assert.throws(() => plan(a, b.slice(1)));
  b[9] = 1;
  assert.throws(() => plan(a, b));
  await assert.rejects(identify(a));
  b[9] = 0;
  b[16384] = 1;
  b[0x4e000] = 2;
  assert.deepEqual(plan(a, b), [0x4e000, 16384]);
});
test("USB CRC and bounded input", async () => {
  assert.equal(crc("123456789"), "cbf43926");
  const u = new USB();
  u.writer = { write: async () => {} };
  u.buf = "R4READ 400\n";
  await assert.rejects(u.api("wifi", {}), /Bad USB/);
  u.buf = "R4HTTP 200 2 application/json\n{}\n";
  assert.deepEqual(await u.api("status"), {});
});
test("erase bounds and page writes with simulated controller", async () => {
  const b = new Board(),
    data = new Uint8Array(block).fill(255),
    mem = new Uint8Array(size).fill(255);
  data[31] = 15;
  data[8050] = 3;
  const cmds = [];
  b.write = async () => {};
  b.command = async (n) => cmds.push(n);
  b.tx = async ([, a], ...words) =>
    words.forEach(([, v], i) =>
      new DataView(mem.buffer).setUint32(a + i * 4, v, true),
    );
  b.region = async (a, n) => mem.slice(a, a + n);
  await assert.rejects(b.programBlock(0, data));
  await assert.rejects(b.programBlock(size, data));
  await b.programBlock(16384, data);
  assert.deepEqual(cmds, [1, 21, 3, 3]);
  b.region = async () => new Uint8Array(block);
  await assert.rejects(b.programBlock(16384, data), /verification/);
});
test(
  "real backup conversion and full-image verification",
  { skip: !process.env.ORIGINAL },
  async () => {
    const read = async (path) => new Uint8Array(await readFile(path));
    const original = await read(process.env.ORIGINAL),
      base = await read(process.env.LEDC_BASE);
    const { delta } = JSON.parse(await readFile("web/build/manifest.json"));
    const target = await prepare(original, base, delta);
    assert.equal(await identify(original), "Stock v23");
    assert.equal(await identify(base), "Stock v22");
    assert.equal(await identify(await prepare(base, base, delta)), "Display");
    const expected = await read(process.env.EXPECTED);
    for (let i = 0; i < size; i++)
      if (expected[i] !== target[i])
        assert(
          [0x42000, 0x3e000].includes(i),
          "unexpected difference " + i.toString(16),
        );
    const invalid = original.slice();
    invalid[0x4002] ^= 1;
    await assert.rejects(prepare(invalid, base, delta));
    await assert.rejects(prepare(original, base, []));
    const row = new Uint8Array(512),
      b = new Board(),
      mem = original.slice();
    b.attach = b.write = b.dap = async () => {};
    b.read = async (a) => (a === 0x41004018 ? 0xffffffff : 0x30000);
    b.region = async (a, n) => (a === 0x804000 ? row : mem.slice(a, a + n));
    b.programBlock = async (a, bytes) => mem.set(bytes, a);
    await b.install({ before: original, row }, target, () => {});
    assert(equal(target, mem));
    await assert.rejects(
      b.install({ before: original, row }, target, () => {}),
      /no longer matches/,
    );
  },
);
import { md5, identity } from "../web/bridge.js";
import { createHash, X509Certificate, createPrivateKey } from "node:crypto";
test("large firmware checksum", () => {
  const data = new Uint8Array(1200000).fill(242);
  assert.equal(md5(data), createHash("md5").update(data).digest("hex"));
});
test("per-device certificate and flash page", async () => {
  const a = await identity(),
    b = await identity();
  assert.notEqual(a.host, b.host);
  const json = JSON.parse(new TextDecoder().decode(a.data).split("\0")[0]);
  const cert = new X509Certificate(json.cert);
  assert(cert.checkPrivateKey(createPrivateKey(json.key)));
  assert.equal(cert.checkHost(a.host + ".local"), a.host + ".local");
  assert.equal(a.data.length, 4096);
});
test(
  "identity offset matches installer, firmware and partition table",
  { skip: !process.env.ORIGINAL },
  async () => {
    const cpp = await readFile("bridge/src/identity.h", "utf8"),
      js = await readFile("web/bridge.js", "utf8");
    const partition = await readFile("web/build/partitions.bin");
    const label = partition.indexOf("spiffs");
    assert(label > 0);
    const offset = partition.readUInt32LE(label - 8);
    assert.equal(Number(cpp.match(/address!=(0x[0-9a-f]+)/)[1]), offset);
    assert.equal(Number(js.match(/address:\s*(0x[0-9a-f]+)/)[1]), offset);
  },
);
import { recoveryPlan } from "../web/image.js";
test("recovery accepts interrupted block in order and rejects unrelated changes", () => {
  const before = new Uint8Array(size),
    row = new Uint8Array(512),
    target = before.slice();
  target[16384] = 1;
  target[24576] = 2;
  target[32768] = 3;
  const current = before.slice();
  current[32768] = 3;
  current[24576] = 255;
  const resume = () =>
    recoveryPlan({ before, row }, { before: current, row }, target);
  assert.deepEqual(resume(), [24576, 16384]);
  current[16384] = 55;
  assert.throws(resume, /Unexpected partial/);
  current[16384] = 0;
  current[50000] = 1;
  assert.throws(resume, /outside/);
});
test("framed USB reads reassemble split data and reject wrong request IDs", async () => {
  const u = new USB(),
    enc = new TextEncoder(),
    dec = new TextDecoder();
  let pieces = [];
  u.writer = {
    write: async (b) => {
      const [, id, op] = dec.decode(b).trim().split(" ");
      const body = "R4ACK " + id + " " + (op === "hello" ? "1234abcd" : "0201");
      const frame =
        "R4ACK ignored 0201 00000000\n" + body + " " + crc(body) + "\n";
      pieces.push(enc.encode(frame.slice(0, 20)), enc.encode(frame.slice(20)));
    },
  };
  u.reader = { read: async () => ({ value: pieces.shift(), done: false }) };
  assert.deepEqual(await u.dap([2, 1]), Uint8Array.of(2, 1));
});

test("only reconnect reuses a single granted Espressif port", async () => {
  const { select } = await import("../web/usb.js");
  const port = { getInfo: () => ({ usbVendorId: 0x303a, usbProductId: 0x1001 }) };
  let ports = [port];
  const old = Object.getOwnPropertyDescriptor(navigator, "serial");
  Object.defineProperty(navigator, "serial", {
    configurable: true,
    value: { getPorts: async () => ports, requestPort: async () => "chooser" },
  });
  try {
    assert.equal(await select(true), port);
    assert.equal(await select(), "chooser");
    ports = [port, port];
    assert.equal(await select(true), "chooser");
    ports = [];
    assert.equal(await select(true), "chooser");
  } finally {
    if (old) Object.defineProperty(navigator, "serial", old);
    else delete navigator.serial;
  }
});
