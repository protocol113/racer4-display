import { index, mark } from "../web/arm-zones.js";
// Physical order is LEDC strip object order. Each sample is RGB332.
export const lengths = [60, 60, 52, 52];
export function arms(frame, strips, raw = false) {
  if (frame.length !== 533 || strips.length !== 4)
    throw Error("Expected live frame and four strips");
  const out = raw ? Buffer.alloc(533) : Buffer.from(frame);

  for (let j = 0; j < 4; j++) {
    const strip = strips[j];
    if (
      !(strip instanceof Uint8Array) ||
      strip.length !== (raw ? lengths[j] : 26)
    )
      throw Error("Wrong arm length");
    if (raw) out.set(strip, 123 + 60 * j);
    else for (let i = 0; i < 26; i++) out[index(j, i)] = strip[i];
  }
  mark(out, raw);
  return out;
}
