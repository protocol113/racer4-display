import assert from "node:assert/strict";
import { Board } from "../web/board.js";
import { block } from "../web/image.js";
// Simulate the memory access port below Board.tx. Keep the actual browser
// scan, erase commands, page writes, lock checks and verification intact.
export function simulate(mem) {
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
    if (a === 0xe000edf0) return regs.get(a) ?? (halted ? 0x30000 : 0);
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
