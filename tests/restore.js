// Run only against a local installer using the public v22 test baseline.
import { chromium } from "playwright-core";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { simulate } from "./simulate.js";
import { prepare, hash } from "../web/image.js";
import { crc } from "../web/usb.js";
const site = process.env.R4_TEST_SITE || "http://127.0.0.1:4184/";
assert.equal(new URL(site).hostname, "127.0.0.1");
const base = new Uint8Array(
  await readFile(process.env.LEDC_BASE || "ledc/build/stock.bin"),
);
const { delta } = JSON.parse(await readFile("web/build/manifest.json"));
const mem = await prepare(base, base, delta);
const { board } = simulate(mem);
const row = Buffer.alloc(512, 0x77);
const original = {
  name: "racer4-" + (await hash(base)).slice(0, 12) + ".r4backup",
  mimeType: "application/octet-stream",
  buffer: Buffer.concat([base, row]),
};
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage();
  p.on("pageerror", console.error);
  await p.exposeFunction("respond", async (line) => {
    if (!line.startsWith("R4DAP ")) {
      const body = JSON.stringify({
        host: "racer4-1212abcd.local",
        version: "1.9.10-display",
      });
      return "R4HTTP 200 " + body.length + " application/json\n" + body + "\n";
    }
    const [, id, nonce, data] = line.split(" ");
    const reply =
      nonce === "hello"
        ? "12345678"
        : Buffer.from(
            await board.usb.dap(Uint8Array.from(Buffer.from(data, "hex"))),
          ).toString("hex");
    const ack = "R4ACK " + id + " " + reply;
    return ack + " " + crc(ack) + "\n";
  });
  await p.addInitScript(() => {
    let input;
    const port = {
      open: async () => {},
      setSignals: async () => {},
      readable: new ReadableStream({
        start(ctrl) {
          input = ctrl;
        },
      }),
      writable: new WritableStream({
        async write(bytes) {
          const result = await window.respond(
            new TextDecoder().decode(bytes).trim(),
          );
          input.enqueue(new TextEncoder().encode(result));
        },
      }),
    };
    Object.defineProperty(navigator, "serial", {
      value: { requestPort: async () => port },
    });
  });
  await p.goto(site);
  const click = (name) => p.getByRole("button", { name }).click();
  await click(/Already installed/);
  await click("Restore Original Firmware");
  await p.check("#same");
  await p.setInputFiles("#saved", { ...original, name: "wrong.r4backup" });
  await click("Check board and files");
  await p.getByText(/filename and contents/).waitFor();
  await p.setInputFiles("#saved", original);
  const download = p.waitForEvent("download", { timeout: 60000 });
  await click("Check board and files");
  const error = () =>
    p
      .locator("#status.error")
      .waitFor({ timeout: 60000 })
      .then(async () => {
        throw Error(await p.innerText("#status"));
      });
  const file = await Promise.race([download, error()]);
  const buffer = await readFile(await file.path());
  assert.deepEqual(buffer, Buffer.concat([mem, row]));
  await p.check("#overwrite");
  await p.setInputFiles("#previous", original);
  await click("Restore and verify");
  await p.getByText(/Select the pre-restore backup just saved/).waitFor();
  await p.setInputFiles("#previous", {
    ...original,
    name: file.suggestedFilename(),
    buffer,
  });
  await click("Restore and verify");
  await Promise.race([
    p.getByText("Original firmware verified").waitFor({ timeout: 60000 }),
    error(),
  ]);
  assert.deepEqual(mem, base);
  console.log(
    "Browser restore passed with simulated Web Serial and byte-exact v22 readback",
  );
} finally {
  await browser.close();
}
