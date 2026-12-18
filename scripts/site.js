import { build } from "esbuild";
import { readFile, writeFile, copyFile, mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { hash, check } from "../web/image.js";
const out = "web/build/";
await mkdir(out, { recursive: true });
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
const base = await readFile(process.env.LEDC_BASE || "ledc/build/stock.bin"),
  next = await readFile("ledc/build/LEDC_v22_candidate.bin");
check(
  (await hash(base)) ===
    "efb6bd96cecaaeafd0ded02f5c68c30b6c6d7b2af0115f62fd33224808910dbb",
  "Wrong baseline",
);
check(
  (await hash(next)) ===
    "27862d2d9f5df658a651c9bda7dd3ac98c0444c627261d1ad602c956e59b7e1f",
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
await writeFile(out + "manifest.json", JSON.stringify({ files, delta }));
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
