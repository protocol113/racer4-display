import { mark, sample, rgbaIndex, index } from "./arm-zones.js";
import { effects, zones, modes, props, frames, render } from "./engine.js";
import { decode } from "./patterns.js";
export function validate(o) {
  if (
    o?.split ||
    o?.format !== "r4studio-1" ||
    !Number.isFinite(o.seconds) ||
    !Number.isFinite(o.level) ||
    typeof o.name !== "string" ||
    !Array.isArray(o.layers) ||
    !o.layers.length ||
    o.layers.length > 24 ||
    !(o.seconds >= 1 && o.seconds <= 12) ||
    ![10, 15, 20, 25, 30].includes(o.fps) ||
    !(o.level >= 0 && o.level <= 100)
  )
    throw Error("Invalid project");
  for (const l of o.layers) {
    if (
      ![...effects, "GIF", "Paint", "Text"].includes(l.type) ||
      typeof l.name !== "string" ||
      !zones.includes(l.zone) ||
      !modes.includes(l.blend) ||
      !Array.isArray(l.colors) ||
      !l.colors.length ||
      l.colors.length > 8 ||
      !l.colors.every((c) => /^#[a-f0-9]{6}$/i.test(c)) ||
      !(l.start >= 0 && l.end <= 100 && l.start < l.end)
    )
      throw Error("Invalid layer");
    for (const k of [...props, "start", "end", "cycles", "fade"])
      if (!Number.isFinite(l[k]) || Math.abs(l[k]) > 10000)
        throw Error("Invalid parameter");
    for (const [k, keys] of Object.entries(l.keys))
      if (
        !props.includes(k) ||
        !Array.isArray(keys) ||
        !keys.every((a) => a.length === 2 && a.every(Number.isFinite))
      )
        throw Error("Invalid keyframes");
    if (l.type === "GIF")
      decode(Uint8Array.from(atob(l.src), (c) => c.charCodeAt(0)));
    if (l.type === "Text" && (typeof l.text !== "string" || l.text.length > 60))
      throw Error("Invalid caption");
    if (
      l.type === "Paint" &&
      (Object.keys(l.cels || {}).some(
        (k) => !/^([1-9]\d{0,3}|10000)$/.test(k),
      ) ||
        ![l.cells, ...Object.values(l.cels || {})].every(
          (d) =>
            d &&
            typeof d === "object" &&
            Object.entries(d).every(
              ([i, c]) =>
                /^\d+$/.test(i) && +i < 546 && /^#[a-f0-9]{6}$/i.test(c),
            ),
        ))
    )
      throw Error("Invalid drawing");
    if (l.audio && (!Array.isArray(l.audio) || !l.audio.every(Number.isFinite)))
      throw Error("Invalid audio envelope");
  }
  return o;
}
export function packLoop(p) {
  const n = Math.min(122, frames(p), Math.ceil(p.seconds * 20));
  const out = new Uint8Array(8 + 533 * n),
    v = new DataView(out.buffer);
  v.setUint32(0, n, true);
  v.setUint32(4, Math.round(p.seconds * 1000), true);
  for (let t = 0; t < n; t++) {
    out.set(packFrame(p, t / n), 8 + t * 533);
  }
  return out;
}
export function packFrame(p, t, room) {
  const baked = p.music?.fourZone && p.music.song;
  const rgba = baked ? render(p, t, false, true) : room || render(p, t);
  const frame = new Uint8Array(533);
  for (let i = 0; i < 533; i++) frame[i] = sample(rgba, rgbaIndex(i));
  if (baked) mark(frame);
  else if (p.layers.some((l) => zones.indexOf(l.zone) >= 9)) {
    const wall = render(p, t, true);
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 26; i++) {
        const y = Math.round(((25 - i) * 12) / 25);
        frame[index(j, i)] = sample(
          j < 2 ? wall : rgba,
          4 * (42 * y + 40 - (j % 2)),
        );
      }
    mark(frame);
  }
  return frame;
}
