import {
  size,
  block,
  plan,
  check,
  equal,
  hash,
  identify,
  restorePlan,
} from "./image.js";
import { sleep } from "./usb.js";
const NVM = 0x41004000,
  DHCSR = 0xe000edf0;
const le = (n) => [n & 255, (n >>> 8) & 255, (n >>> 16) & 255, n >>> 24];
const words = (b) => new DataView(b.buffer, b.byteOffset, b.length);
export class Board {
  constructor(usb) {
    this.usb = usb;
  }
  async dap(...bytes) {
    const reply = await this.usb.dap(Uint8Array.from(bytes));
    check(reply[0] === bytes[0], "Unexpected debug response.");
    return reply;
  }
  async tx(...ops) {
    let p = [5, 0, ops.length],
      n = 0;
    for (let op of ops)
      if (Array.isArray(op)) p.push(op[0], ...le(op[1]));
      else {
        p.push(op);
        n++;
      }
    check(p.length <= 512 && ops.length <= 127, "Packet too long.");
    const r = await this.dap(...p);
    check(
      r[1] === ops.length && r[2] === 1 && r.length === 3 + 4 * n,
      "LED board did not respond. Check J3 and board power.",
    );
    return r.slice(3);
  }
  async read(addr) {
    return words(await this.tx([5, addr], 15)).getUint32(0, true);
  }
  async write(addr, value) {
    await this.tx([5, addr], [13, value]);
  }
  async attach() {
    check((await this.dap(2, 1))[1] === 1, "SWD unavailable.");
    await this.dap(17, ...le(500000));
    await this.dap(4, 4, 32, 0, 0, 0);
    const ones = Array(7).fill(255);
    await this.dap(18, 136, ...ones, 158, 231, ...ones, 0);
    check(
      words(await this.tx(2)).getUint32(0, true) === 0x2ba01477,
      "Check board power and J3 pins 4 and 5.",
    );
    await this.tx([0, 30], [8, 0], [4, 0x50000000]);
    for (let i = 0; i < 10; i++) {
      if (words(await this.tx(6)).getUint32(0, true) >>> 28 === 15) break;
      check(i < 9, "Debug power unavailable.");
      await sleep(12);
    }
    await this.tx([1, 0x23000052]);
    check(
      (await this.read(0x41002118)) === 0x60060305,
      "Unsupported controller. Expected SAMD51J19 revision 03.",
    );
    let param = await this.read(NVM + 8);
    check(
      (param & 65535) === 1024 && ((param >>> 16) & 7) === 6,
      "Unexpected flash geometry.",
    );
  }
  async region(start, length, progress = () => {}) {
    let data = new Uint8Array(length);
    for (let i = 0; i < length;) {
      let a = start + i,
        n = Math.min(124, (length - i) / 4, (1024 - (a % 1024)) / 4);
      data.set(await this.tx([5, a], ...Array(n).fill(15)), i);
      i += 4 * n;
      progress(i / length);
    }
    return data;
  }
  async scan(progress) {
    try {
      await this.attach();
      let row = await this.region(0x804000, 512);
      const before = await this.region(0, size, (x) => progress(x / 2));
      const again = await this.region(0, size, (x) => progress(0.5 + x / 2));
      check(
        equal(before, again) && equal(row, await this.region(0x804000, 512)),
        "The two reads differed. Retry with steady power.",
      );
      return { before, row, digest: await hash(before) };
    } finally {
      await this.dap(3);
    }
  }
  async command(op) {
    await this.write(NVM + 4, 0xa500 | op);
    let end = Date.now() + 3000;
    do {
      let flags = (await this.read(NVM + 16)) & 65535;
      check(!(flags & 0x7e), "The LED flash controller reported an error.");
      if (flags & 1) {
        await this.write(NVM + 16, flags);
        return;
      }
    } while (Date.now() < end);
    throw Error("Flash operation timed out.");
  }
  async programBlock(addr, bytes) {
    check(
      addr >= 16384 &&
        addr % block === 0 &&
        addr + block <= size &&
        bytes.length === block,
      "Invalid flash range.",
    );
    await this.write(NVM + 20, addr);
    await this.command(1);
    await this.command(21);
    for (let i = 0; i < block; i += 512) {
      let page = bytes.subarray(i, i + 512);
      if (page.every((v) => v === 255)) continue;
      for (let j = 0; j < 512; j += 256) {
        let ops = Array.from({ length: 64 }, (_, k) => [
          13,
          words(page).getUint32(j + 4 * k, true),
        ]);
        await this.tx([5, addr + i + j], ...ops);
      }
      await this.command(3);
    }
    check(
      equal(bytes, await this.region(addr, block)),
      "Block verification failed at " + addr.toString(16),
    );
  }
  async install({ before, row }, after, progress, recover = false) {
    const changes = plan(before, after);
    if (!recover) await identify(before);
    check((await identify(after)) === "Display", "Unknown target.");
    return this.#program({ before, row }, after, changes, progress);
  }
  async restore(display, current, stock, progress) {
    const { remaining } = await restorePlan(display, current, stock);
    return this.#program(current, stock.before, remaining, progress);
  }
  async #program({ before, row }, after, changes, progress) {
    if (!changes.length) return;
    let halted = false,
      started = false;
    try {
      await this.attach();
      check(
        equal(row, await this.region(0x804000, 512)),
        "Board changed. Scan again.",
      );
      await this.write(DHCSR, 0xa05f0003);
      halted = true;
      check(
        (await this.read(DHCSR)) & (1 << 17),
        "Could not pause LED controller.",
      );
      check(
        equal(before, await this.region(0, size, (x) => progress(0.2 * x))),
        "Backup no longer matches. Scan again.",
      );
      check(!((await this.read(NVM)) & 48), "Unexpected NVM write mode.");
      const locks = await this.read(NVM + 24);
      check(
        changes.every((addr) => locks & (1 << (addr >>> 14))),
        "A required flash region is locked. No writes made.",
      );
      await this.write(NVM + 16, 0x7f);
      for (const [i, a] of changes.entries()) {
        started = true;
        await this.programBlock(a, after.slice(a, a + block));
        progress(0.2 + (0.6 * (i + 1)) / changes.length);
      }
      check(
        equal(
          after,
          await this.region(0, size, (x) => progress(0.8 + x * 0.2)),
        ) && equal(row, await this.region(0x804000, 512)),
        "Final verification failed.",
      );
      await this.write(0xe000ed0c, 0x05fa0004);
      halted = false;
    } finally {
      if (halted && !started) await this.write(DHCSR, 0xa05f0000);
      await this.dap(3);
    }
  }
}
