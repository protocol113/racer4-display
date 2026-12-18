// Unused columns on the 25-column race spine, in LEDC output order.
export const lanes = [7, 9, 12, 15, 18, 20, 23, 26];
export const tags = [1, 4, 42, 45, 83];
export function mark(out, raw = false) {
  [0xa7, 0x3d, 0x59, 0xe2, raw ? 0x4d : 0x4c].forEach(
    (v, i) => (out[tags[i]] = v),
  );
}
export function index(j, i) {
  return 41 * (i % 13) + lanes[2 * j + Math.floor(i / 13)];
}
export function rgbaIndex(i) {
  return 4 * (i + Math.floor(i / 41));
}
export function sample(data, j) {
  return (data[j] & 224) | ((data[j + 1] >> 3) & 28) | (data[j + 2] >> 6);
}
export function showSide(out, wall) {
  for (let y = 0; y < 13; y++)
    for (let side = 0; side < 2; side++) {
      const source = rgbaIndex(
        index((wall ? 0 : 2) + side, Math.round(((12 - y) * 25) / 12)),
      );
      out.copyWithin(4 * (42 * y + 40 - side), source, source + 3);
    }
  for (const x of lanes)
    for (let y = 0; y < 13; y++) {
      const i = 4 * (42 * y + x);
      out.copyWithin(i, i - 4, i - 1);
    }
  for (const tag of tags) {
    const i = rgbaIndex(tag);
    out.copyWithin(i, i - 4, i - 1);
  }
}
