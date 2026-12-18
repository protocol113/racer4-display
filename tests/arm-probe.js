import { GifWriter } from "../web/encoder.js";
import { writeFile } from "node:fs/promises";
const data = new Uint8Array(65536),
  w = new GifWriter(data, 42, 13, {
    palette: [0, 0x00cfff, 0xff4400, 0x303030],
  });
for (let f = 0; f < 2; f++) {
  const pixels = new Uint8Array(546);
  for (let y = 0; y < 13; y++) {
    for (let x = 0; x < 39; x++) pixels[y * 42 + x] = 3;
    pixels[y * 42 + 39] = pixels[y * 42 + 40] = y >= 6 ? 1 : 2;
  }
  w.addFrame(0, 0, 42, 13, pixels, { delay: 50 });
}
await writeFile("web/build/ArmProbe.gif", data.slice(0, w.end()));
