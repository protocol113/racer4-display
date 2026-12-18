import { build } from "esbuild";
import { readFile, writeFile, copyFile, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { hash, check } from "../web/image.js";
const out = "web/build/";
await mkdir(out, { recursive: true });
await copyFile("guide/wiring.svg", "web/assets/wiring.svg");
const files = [];
for (const [address, path] of [
  [0, "bridge/.pio/build/c3/bootloader.bin"],
  [32768, "bridge/.pio/build/c3/partitions.bin"],
  [
    57344,
    process.env.BOOT_APP ||
      homedir() +
        "/.platformio/packages/framework-arduinoespressif32/tools/partitions/boot_app0.bin",
  ],
  [65536, "bridge/.pio/build/c3/firmware.bin"],
]) {
  const bytes = await readFile(path),
    name = path.split("/").pop();
  await copyFile(path, out + name);
  files.push({ address, name, sha: await hash(bytes) });
}
const partition = await readFile(out + "partitions.bin");
for (const [name, addr, size] of [
  ["spiffs", 0x3d0000, 4096],
  ["loops", 0x3d1000, 131072],
  ["coredump", 0x3f1000, 61440],
]) {
  const pos = partition.indexOf(name);
  check(
    pos >= 12 &&
      partition.readUInt32LE(pos - 8) === addr &&
      partition.readUInt32LE(pos - 4) === size,
    "Unexpected partition layout: " + name,
  );
}
const app = await readFile(out + "firmware.bin");
check(
  app.includes("1.11.0-display") && app.length <= 0x1e0000,
  "Rebuild the public C3 firmware",
);
const base = await readFile(process.env.LEDC_BASE || "ledc/build/stock.bin"),
  next = await readFile("ledc/build/LEDC_v22_candidate.bin");
check(
  (await hash(base)) ===
    "efb6bd96cecaaeafd0ded02f5c68c30b6c6d7b2af0115f62fd33224808910dbb",
  "Wrong baseline",
);
check(
  (await hash(next)) ===
    "39ee5155e512a02154b5b870035534f2b8e25c1d2a199396599cb407587f70da",
  "Check ARM compiler and companion sources",
);
let delta = [];
for (let i = 0; i < base.length;) {
  if (base[i] === next[i]) {
    i++;
    continue;
  }
  let start = i++;
  while (i < base.length && base[i] !== next[i]) i++;
  delta.push([start, Array.from(next.subarray(start, i))]);
}
await writeFile(
  out + "manifest.json",
  JSON.stringify({
    version: "1.11.0-display",
    companion: await hash(next),
    files,
    delta,
  }),
);
await build({
  entryPoints: ["web/app.js"],
  bundle: true,
  outfile: out + "app.js",
  format: "esm",
  minify: true,
  legalComments: "eof",
});

await build({
  entryPoints: ["web/viewer.js"],
  bundle: true,
  outfile: out + "viewer.js",
  format: "esm",
  minify: true,
  legalComments: "eof",
});
await build({
  entryPoints: ["web/studio.js"],
  bundle: true,
  outfile: out + "studio.js",
  format: "esm",
  minify: true,
  legalComments: "eof",
});
await build({
  entryPoints: ["web/encode-worker.js"],
  bundle: true,
  outfile: out + "encode-worker.js",
  format: "esm",
  minify: true,
  legalComments: "eof",
});
