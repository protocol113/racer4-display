import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Board } from "../web/board.js";
import {
  hash,
  identify,
  prepare,
  plan,
  recoveryPlan,
  block,
} from "../web/image.js";

const bytes = async (path) => new Uint8Array(await readFile(path));
const basePath = process.env.LEDC_BASE;
const skip = !basePath;

// Simulate the memory access port below Board.tx. Keep the actual browser
// scan, erase commands, page writes, lock checks and verification intact.
function simulate(mem) {
  let tar,
    addr,
    halted = false,
    failAt,
    erased = 0;
  const row = new Uint8Array(512).fill(0x77);
  const regs = new Map([
    [0x41002118, 0x60060305],
    [0x41004008, 0x80060400],
    [0x41004018, 0xffffffff],
    [0x41004010, 1],
  ]);
  const nvm = 0x41004000;
  const view = new DataView(mem.buffer);
  const page = new Uint8Array(512).fill(255);
  let pageStart;
  function write(a, v) {
    if (a === 0xe000edf0) halted = !!(v & 2);
    else if (a === 0xe000ed0c) halted = false;
    else if (a === nvm + 20) addr = v;
    else if (a === nvm + 4) {
      assert(halted && addr >= 16384 && addr % block === 0);
      if (v === 0xa501) {
        mem.fill(255, addr, addr + block);
        if (++erased === failAt) throw Error("power loss");
      } else if (v === 0xa515) page.fill(255);
      else {
        assert.equal(v, 0xa503);
        assert(pageStart >= addr && pageStart + 512 <= addr + block);
        mem.set(page, pageStart);
        page.fill(255);
      }
    } else if (a !== nvm + 16) {
      assert(halted && a >= 16384 && a < mem.length);
      pageStart = a & ~511;
      new DataView(page.buffer).setUint32(a % 512, v, true);
    }
  }
  function read(a) {
    if (a < mem.length) return view.getUint32(a, true);
    if (a >= 0x804000 && a < 0x804200)
      return new DataView(row.buffer).getUint32(a - 0x804000, true);
    if (a === 0xe000edf0) return halted ? 65536 : 0;
    return regs.get(a) ?? 0;
  }
  const board = new Board({
    async dap(p) {
      if (p[0] !== 5) return Uint8Array.of(p[0], p[0] === 2 ? 1 : 0);
      const result = [5, p[2], 1];
      for (let i = 3; i < p.length;) {
        const op = p[i++];
        if (op & 2) {
          const v = op === 2 ? 0x2ba01477 : op === 6 ? 0xf0000000 : read(tar);
          result.push(v, v >>> 8, v >>> 16, v >>> 24);
        } else {
          const v = new DataView(p.buffer).getUint32(i, true);
          i += 4;
          if (op === 5) tar = v;
          if (op === 13) write(tar, v);
        }
        if (op === 13 || op === 15) tar = (tar & ~1023) | ((tar + 4) & 1023);
      }
      return Uint8Array.from(result);
    },
  });
  return {
    board,
    interrupt: (n) => {
      failAt = n;
    },
    regs,
  };
}

test("installer artifacts and memory-port recovery", { skip }, async () => {
  const manifest = JSON.parse(await readFile("web/build/manifest.json"));
  assert.equal(manifest.version, "1.9.10-display");
  assert.deepEqual(
    manifest.files.map((f) => f.address),
    [0, 32768, 57344, 65536],
  );
  for (const f of manifest.files)
    assert.equal(await hash(await bytes("web/build/" + f.name)), f.sha);
  const base = await bytes(basePath);
  const target = await prepare(base, base, manifest.delta);
  assert.equal(await hash(target), manifest.companion);
  assert.equal(await identify(target), "Display");
  assert.deepEqual(await prepare(target, base, manifest.delta), target);
  const old = base.slice();
  // Rebuild the previous application using the public patch manifest.
  const records = JSON.parse(
    await readFile("ledc/build/manifest.json"),
  ).patches;
  for (const rec of records) {
    if (rec.reason === "native crossfade compositor") break;
    old.set(Buffer.from(rec.after, "hex"), Number(rec.address));
  }
  assert.equal(await identify(old), "Display 0.1");
  assert.deepEqual(
    plan(old, await prepare(old, base, manifest.delta)),
    [0x54000, 0xc000, 0x6000, 0x4000],
  );
  for (const source of [
    old,
    ...(process.env.ORIGINAL ? [await bytes(process.env.ORIGINAL)] : [base]),
  ]) {
    const mem = source.slice();
    const { board, interrupt, regs } = simulate(mem);
    const progress = () => {};
    const backup = await board.scan(progress);
    const next = await prepare(backup.before, base, manifest.delta);
    regs.set(0x41004018, 0);
    await assert.rejects(board.install(backup, next, progress), /locked/);
    assert.deepEqual(mem, source);
    regs.set(0x41004018, 0xffffffff);
    interrupt(2);
    await assert.rejects(board.install(backup, next, progress), /power loss/);
    const partial = await board.scan(progress);
    assert(recoveryPlan(backup, partial, next).length);
    await board.install(partial, next, progress, true);
    assert.deepEqual(mem, next);
    assert.deepEqual((await board.scan(progress)).row, backup.row);
  }
});

test(
  "Web Serial bridge installation rejects corruption before erase and writes a unique identity",
  { skip },
  async (t) => {
    const { ESPLoader, Transport } = await import("esptool-js");
    const { flash } = await import("../web/bridge.js");
    const manifest = JSON.parse(await readFile("web/build/manifest.json"));
    let corrupt = true,
      calls = 0,
      resets = 0;
    t.mock.method(ESPLoader.prototype, "main", async function () {
      this.chip = { CHIP_NAME: "ESP32-C3" };
      this.IS_STUB = true;
    });
    t.mock.method(ESPLoader.prototype, "detectFlashSize", async () => "4MB");
    t.mock.method(
      ESPLoader.prototype,
      "writeFlash",
      async function ({ fileArray, eraseAll, calculateMD5Hash }) {
        calls++;
        assert(eraseAll);
        assert.deepEqual(
          fileArray.map((x) => x.address),
          [0, 32768, 57344, 65536, 0x3d0000],
        );
        assert.equal(fileArray[4].data.length, 4096);
        const json = JSON.parse(
          new TextDecoder().decode(fileArray[4].data).split("\0")[0],
        );
        assert.match(json.host, /^racer4-[a-f0-9]{8}$/);
        for (const f of fileArray)
          assert.equal(calculateMD5Hash(f.data).length, 32);
      },
    );
    t.mock.method(ESPLoader.prototype, "after", async (mode) => {
      assert.equal(mode, "hard_reset");
      resets++;
    });
    t.mock.method(Transport.prototype, "disconnect", async () => {});
    t.mock.method(globalThis, "fetch", async (path) => {
      const data = await bytes("web/" + path);
      if (corrupt && path.endsWith("firmware.bin")) data[0] ^= 1;
      return new Response(data);
    });
    await assert.rejects(
      flash(
        { getInfo: () => ({ usbVendorId: 0x303a, usbProductId: 0x1001 }) },
        manifest,
        () => {},
      ),
      /failed verification/,
    );
    assert.equal(calls, 0);
    corrupt = false;
    await flash(
      { getInfo: () => ({ usbVendorId: 0x303a, usbProductId: 0x1001 }) },
      manifest,
      () => {},
    );
    assert.equal(calls, 1);
    assert.equal(resets, 1);
  },
);
