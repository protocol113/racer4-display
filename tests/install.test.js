import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { simulate } from "./simulate.js";
import { hash, identify, prepare, plan, recoveryPlan } from "../web/image.js";

const bytes = async (path) => new Uint8Array(await readFile(path));
const basePath = process.env.LEDC_BASE;
const skip = !basePath;

test("installer artifacts and memory-port recovery", { skip }, async () => {
  const manifest = JSON.parse(await readFile("web/build/manifest.json"));
  assert.equal(manifest.version, "1.11.0-display");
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
  const paired = base.slice();
  for (const rec of records) {
    if (rec.reason === "four-zone callback") break;
    paired.set(Buffer.from(rec.after, "hex"), Number(rec.address));
  }
  assert.equal(await identify(paired), "Display paired");
  paired[0x42000] = 73;
  const upgraded = await prepare(paired, base, manifest.delta);
  assert.equal(upgraded[0x42000], 73);
  assert.deepEqual(plan(paired, upgraded), [0x54000]);
  assert.equal(await identify(upgraded), "Display");
  assert.equal(
    JSON.parse(await readFile("ledc/build/manifest.json")).sha256,
    manifest.companion,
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

test(
  "restore stock, resume after erase and reject mismatches",
  { skip },
  async () => {
    const base = await bytes(basePath);
    const { delta } = JSON.parse(await readFile("web/build/manifest.json"));
    for (const original of [
      base,
      ...(process.env.ORIGINAL ? [await bytes(process.env.ORIGINAL)] : []),
    ]) {
      const next = await prepare(original, base, delta);
      next[0x42000] ^= 1;
      const progress = () => {};
      for (const cut of [0, 2]) {
        const mem = next.slice();
        const { board, interrupt, regs } = simulate(mem);
        const display = await board.scan(progress);
        const stock = { before: original, row: display.row.slice() };
        const restore = (live, dest = stock) =>
          board.restore(display, live, dest, progress);
        await assert.rejects(restore(display, display), /stock v22/);
        await assert.rejects(
          restore(display, { ...stock, row: new Uint8Array(512) }),
          /User row/,
        );
        const invalid = original.slice();
        invalid[16384] ^= 1;
        await assert.rejects(
          restore(display, { ...stock, before: invalid }),
          /Unrecognized/,
        );
        const boot = original.slice();
        boot[0] ^= 1;
        await assert.rejects(
          restore(display, { ...stock, before: boot }),
          /bootloader/,
        );
        const changed = next.slice();
        changed[plan(next, original).at(-1)] ^= 1;
        await assert.rejects(
          restore({ ...display, before: changed }),
          /partial|outside/,
        );
        regs.set(0x41004018, 0);
        await assert.rejects(restore(display), /locked/);
        regs.set(0x41004018, 0xffffffff);
        regs.set(0xe000edf0, 65536);
        await assert.rejects(restore(display), /pause/);
        regs.delete(0xe000edf0);
        assert.deepEqual(mem, next);
        if (cut) {
          interrupt(cut);
          await assert.rejects(restore(display), /power loss/);
          await assert.rejects(restore(display), /no longer matches/);
        }
        await restore(await board.scan(progress));
        assert.deepEqual(mem, original);
        assert.deepEqual((await board.scan(progress)).row, stock.row);
        await restore(await board.scan(progress));
      }
    }
  },
);
