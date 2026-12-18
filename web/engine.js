import { showSide } from "./arm-zones.js";
import { GifWriter } from "./encoder.js";
import { decode } from "./patterns.js";
export const palettes = {
  "Polar night": ["#13ffea", "#1773ff", "#a331ff", "#ff3baf"],
  Afterburner: ["#ff225b", "#ff5823", "#ffbc20", "#fff0a1"],
  Glacier: ["#3166ff", "#00c9ff", "#6cfff5", "#ecffff"],
  Toxic: ["#00ab88", "#00ef89", "#baff22", "#fffebe"],
  Ultraviolet: ["#5411ff", "#bb35ff", "#ff227d", "#ff9060"],
  Spectrum: ["#ff194b", "#ffcd26", "#14ffb9", "#4176ff", "#c434ff"],
  "Signal red": ["#ff0921", "#ff1336", "#ff5026", "#ffb6a0"],
  Moonlight: ["#5973ad", "#a6d4ff", "#f2fcff", "#ffffff"],
};
export const effects = [
  "Plasma",
  "Scanner",
  "Comets",
  "Ripple",
  "Prism",
  "Vortex",
  "Sparkle",
  "Meteor",
  "Interference",
  "Breath",
  "Aurora",
  "Chevron",
  "Radar",
  "Fire",
  "Rain",
  "Checker",
  "Helix",
  "Wave",
  "Solid",
  "Gradient",
  "Pulse",
  "Equalizer",
];
export const zones = [
  "Everywhere",
  "Spine",
  "Arms",
  "Arm A",
  "Arm B",
  "Nose",
  "Tail",
  "Spine edges",
  "Spine center",
  "Room arms",
  "Wall arms",
  "Room right",
  "Room left",
  "Wall right",
  "Wall left",
];
export const modes = [
  "Normal",
  "Add",
  "Screen",
  "Multiply",
  "Maximum",
  "Subtract",
];
export const props = [
  "opacity",
  "phase",
  "scale",
  "width",
  "hue",
  "offset",
  "spin",
  "gain",
];
export const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));
const tau = 2 * Math.PI,
  sin = (x) => Math.sin(x * tau),
  frac = (x) => x - Math.floor(x),
  wrap = (x) => Math.abs(frac(x + 0.5) - 0.5);
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const noise = (i, j) => frac(Math.sin(i * 93.17 + j * 71.431) * 43875.54);
export const layer = (type, options = {}) => ({
  type,
  name: type,
  zone: "Everywhere",
  blend: "Normal",
  opacity: 100,
  cycles: 1,
  phase: 0,
  hue: 0,
  scale: 100,
  width: 45,
  spin: 0,
  offset: 0,
  gain: 100,
  colors: [...palettes["Polar night"]],
  start: 0,
  end: 100,
  fade: 0,
  mirror: false,
  reverse: false,
  ping: false,
  hidden: false,
  keys: {},
  ease: "Smooth",
  ...options,
});
export function project(name = "Ion drift") {
  return {
    format: "r4studio-1",
    name,
    seconds: 4,
    fps: 20,
    level: 100,
    layers: [
      layer("Comets", {
        name: "Twin trails",
        blend: "Add",
        zone: "Arms",
        colors: palettes.Glacier,
        width: 70,
        cycles: 2,
      }),
      layer("Sparkle", {
        name: "Stardust",
        blend: "Screen",
        opacity: 55,
        colors: palettes.Moonlight,
        width: 28,
      }),
      layer("Plasma", { name: "Ion field", scale: 135, phase: 22 }),
    ],
  };
}
export function value(l, k, t) {
  const keys = l.keys[k];
  if (!keys?.length) return l[k];
  let i = keys.findIndex((p) => p[0] >= t);
  if (i < 0) return keys.at(-1)[1];
  if (!i) return keys[0][1];
  let [a, x] = keys[i - 1],
    [b, y] = keys[i],
    f = (t - a) / (b - a);
  if (l.ease === "Hold") f = f === 1 ? 1 : 0;
  if (l.ease === "Smooth") f = f * f * (3 - 2 * f);
  return x + (y - x) * f;
}
export const frames = (p) => Math.round(p.seconds * p.fps);
const memo = new Map();
function media(l) {
  if (memo.has(l.src)) return memo.get(l.src);
  const fs = decode(Uint8Array.from(atob(l.src), (c) => c.charCodeAt(0)));
  const duration = fs.reduce((a, b) => a + b.delay, 0);
  const fn = (t) => {
    let ms = frac(t) * duration;
    for (const f of fs) {
      ms -= f.delay;
      if (ms < 0) return f.rgba;
    }
    return fs.at(-1).rgba;
  };
  if (memo.size > 12) memo.clear();
  memo.set(l.src, fn);
  return fn;
}
function textMap(l) {
  const key = "text:" + l.text;
  if (memo.has(key)) return memo.get(key);
  const c =
      typeof document === "undefined"
        ? new OffscreenCanvas(1, 1)
        : document.createElement("canvas"),
    ctx = c.getContext("2d", { willReadFrequently: true });
  c.width = 12 * Math.max(1, l.text.length) + 20;
  c.height = 13;
  ctx.font = "bold 12px monospace";
  ctx.fillText(l.text, 1, 11);
  const data = ctx.getImageData(0, 0, c.width, 13).data,
    w = Math.ceil(ctx.measureText(l.text).width) + 6;
  const mask = (x, y) =>
    data[(y * c.width + Math.floor(frac(x) * w)) * 4 + 3] / 255;
  if (memo.size > 50) memo.clear();
  memo.set(key, mask);
  return mask;
}
const coords = Array.from({ length: 41 * 13 }, (_, i) => {
  const x = i % 41,
    y = Math.floor(i / 41),
    arm = x >= 39;
  const u = arm ? 1 - y / 12 : x / 38,
    v = arm ? (x === 39 ? 0 : 1) : y / 12;
  return {
    x,
    y,
    u,
    v,
    arm,
    idx: 4 * (42 * y + x),
    zones: [
      true,
      !arm,
      arm,
      x === 39,
      x === 40,
      !arm && x >= 26,
      !arm && x < 13,
      !arm && (y < 3 || y > 9),
      !arm && y >= 3 && y <= 9,
    ],
  };
});
function ramp(colors, t) {
  const z = frac(t) * colors.length,
    i = Math.floor(z) % colors.length,
    f = frac(z);
  const a = colors[i],
    b = colors[(i + 1) % colors.length];
  return [
    a[0] + (b[0] - a[0]) * f,
    a[1] + (b[1] - a[1]) * f,
    a[2] + (b[2] - a[2]) * f,
  ];
}
// Cel positions follow layer trims and duration changes.
export function paintAt(l, a) {
  let drawing = l.cells;
  for (const key of Object.keys(l.cels || {})) {
    if (+key > Math.round(a * 10000)) break;
    drawing = l.cels[key];
  }
  return drawing;
}
export function render(p, t, wall = false, wire = false) {
  const out = new Uint8ClampedArray(42 * 13 * 4);
  for (let i = 3; i < out.length; i += 4) out[i] = 255;
  const solo = p.layers.some((l) => l.solo);
  for (let n = p.layers.length - 1; n >= 0; n--) {
    const l = p.layers[n];
    if (l.hidden || (solo && !l.solo) || t * 100 < l.start || t * 100 >= l.end)
      continue;
    const a = (t * 100 - l.start) / (l.end - l.start),
      v = (k) => value(l, k, a);
    const mix =
      (v("opacity") / 100) *
      (l.fade ? clamp((Math.min(a, 1 - a) * 100) / l.fade) : 1);
    const sc = v("scale") / 100,
      w = v("width") / 100,
      offset = v("offset") / 100,
      hue = v("hue") / 360,
      gain = v("gain") / 100;
    const angle = (v("spin") * Math.PI) / 180,
      co = Math.cos(angle),
      si = Math.sin(angle);
    const time =
      (l.ping ? 1 - Math.abs(2 * a - 1) : a) * l.cycles * (l.reverse ? -1 : 1) +
      v("phase") / 100;
    const colors = l.colors.map(rgb),
      zone = zones.indexOf(l.zone);
    const gif = l.type === "GIF" ? media(l)(time) : null;
    const text = l.type === "Text" ? textMap(l) : null;
    const paint = l.type === "Paint" ? paintAt(l, a) : null;
    let pulse = 0.5 + 0.5 * sin(time);
    if (l.audio) pulse = l.audio[Math.floor(frac(time) * l.audio.length)];
    for (const q of coords) {
      if (zone >= 9) {
        if (
          !q.arm ||
          wall !== (zone === 10 || zone >= 13) ||
          (zone >= 11 && q.x !== (zone % 2 ? 40 : 39))
        )
          continue;
      } else if (!q.zones[zone]) continue;
      const { x, y, u, idx } = q;
      let X = (l.mirror ? Math.abs(2 * u - 1) : u) - 0.5,
        Y = q.v - 0.5;
      const r = Math.hypot(X, Y * 0.48),
        ang = Math.atan2(Y * 0.48, X) / tau;
      const h = (X * co - Y * si + 0.5 + offset) * sc,
        j = (X * si + Y * co) * sc;
      let c = h - time,
        b = 1,
        custom = null;
      const band = (d) => Math.exp(-((d / (w * 0.32 + 0.012)) ** 2));
      switch (l.type) {
        case "Plasma":
          c =
            0.42 +
            0.25 * sin(h * 0.76 - time) +
            0.19 * sin(j * 0.7 + h * 0.45 + time) +
            0.13 * sin(r * 1.4 - time);
          b =
            0.32 +
            0.68 *
              (0.5 + 0.5 * sin(h + j * 0.45 + time + 0.24 * sin(j - time))) **
                (1.5 - w);
          break;
        case "Scanner":
          b = band(h - 0.5 - 0.47 * sin(time));
          c = 0.1 + time;
          break;
        case "Comets":
          b = Math.exp((-frac(time - h + j * 0.22) * 5) / (w + 0.15));
          c = h + j * 0.32;
          break;
        case "Ripple":
          c = r * sc * 2 - time;
          b = band(wrap(c));
          c += time;
          break;
        case "Prism":
          c = h + j * 0.6 - time;
          break;
        case "Vortex":
          c = ang * 2 + sc * r * 1.8 - time;
          b = 0.12 + 0.88 * band(wrap(c));
          c += time;
          break;
        case "Sparkle":
          c = noise(x, y);
          b =
            (0.5 + 0.5 * sin(time + c * 5)) ** (5 + 14 * (1 - w)) *
            (noise(y + 7, x) > 1 - w * 0.7 ? 1 : 0);
          break;
        case "Meteor":
          c = noise(y, 4);
          b = Math.exp((-frac(time - h + c) * 8) / (w + 0.2));
          break;
        case "Interference":
          c = (sin(h * 2 - time) + sin(j + h + time)) * 0.28 + 0.5;
          b = 0.15 + 0.85 * band(wrap(h - j + time));
          break;
        case "Breath":
          b = 0.03 + 0.97 * pulse ** (3 - 2 * w);
          c = time;
          break;
        case "Aurora":
          c = 0.26 + 0.21 * sin(h - time + j * 0.3);
          b = band(j - 0.32 * sin(h * 0.9 + time) - 0.09 * sin(h * 2 - time));
          break;
        case "Chevron":
          c = h - time + Math.abs(j) * 0.64;
          b = band(wrap(c));
          c += time;
          break;
        case "Radar":
          b = Math.exp((-frac(time - ang) * 5) / (w + 0.1));
          c = r;
          break;
        case "Fire":
          c = clamp(
            (1 - u) * 0.65 +
              0.26 * sin(h + j + time) +
              0.12 * sin(j * 3 - time * 2),
          );
          b = c;
          c *= 0.76;
          break;
        case "Rain":
          c = noise(x, 1);
          b = Math.exp((-frac(time - j + c) * 6) / (w + 0.1));
          break;
        case "Checker":
          c = frac(0.5 * (Math.floor(h * 6) + Math.floor(j * 4)));
          b = 0.5 + 0.5 * sin(time + c);
          break;
        case "Helix": {
          let d = 0.36 * sin(h - time),
            f = band(j - d),
            g = band(j + d);
          b = Math.max(f, g);
          c = f > g ? 0.08 : 0.66;
          break;
        }
        case "Wave":
          c = h + j * 0.3 - time;
          b = 0.06 + 0.94 * (0.5 + 0.5 * sin(c)) ** (4 - 3.6 * w);
          c += time;
          break;
        case "Solid":
          c = 0;
          break;
        case "Gradient":
          c = h;
          break;
        case "Pulse":
          b = clamp((pulse - 1 + w) / Math.max(0.02, w));
          c = h;
          break;
        case "Equalizer":
          b = clamp(
            (pulse * (0.6 + 0.4 * sin(h * 3 + time)) - Math.abs(j) * 1.5) * 14,
          );
          c = Math.abs(j);
          break;
        case "Text":
          b = text((h * 39) / (l.text.length * 7.23 + 6) - time, y);
          c = u;
          break;
        case "Paint": {
          let pixel = paint[y * 42 + x];
          if (!pixel) continue;
          custom = rgb(pixel);
          break;
        }
        case "GIF": {
          if (!gif[idx + 3]) continue;
          custom = gif.subarray(idx, idx + 3);
          break;
        }
      }
      const col = custom || ramp(colors, c + hue);
      for (let k = 0; k < 3; k++) {
        const src = clamp(col[k] * b * gain, 0, 255),
          prev = out[idx + k];
        const dest =
          l.blend === "Add"
            ? prev + src
            : l.blend === "Screen"
              ? 255 - ((255 - prev) * (255 - src)) / 255
              : l.blend === "Multiply"
                ? (prev * src) / 255
                : l.blend === "Maximum"
                  ? Math.max(prev, src)
                  : l.blend === "Subtract"
                    ? prev - src
                    : src;
        out[idx + k] = prev + (dest - prev) * mix;
      }
    }
  }
  if (p.level !== 100)
    for (let i = 0; i < out.length; i += 4)
      for (let k = 0; k < 3; k++) out[i + k] *= p.level / 100;
  if (p.music?.fourZone && p.music.song && !wire) showSide(out, wall);
  return out;
}
// Median cut on the complete loop, with one global palette and no dithering.
function quantize(images, limit) {
  const bins = new Map();
  for (const img of images)
    for (let i = 0; i < img.length; i += 4) {
      let r = img[i],
        g = img[i + 1],
        b = img[i + 2],
        id = (r >> 3) * 1024 + (g >> 3) * 32 + (b >> 3);
      if (!id) continue;
      let bin = bins.get(id);
      if (!bin) {
        bin = [0, 0, 0, 0, id];
        bins.set(id, bin);
      }
      bin[0] += r;
      bin[1] += g;
      bin[2] += b;
      bin[3]++;
    }
  function box(list) {
    let span = -1,
      axis = 0,
      count = 0;
    for (const a of list) count += a[3];
    for (let k = 0; k < 3; k++) {
      let min = 255,
        max = 0;
      for (const a of list) {
        const v = a[k] / a[3];
        min = Math.min(min, v);
        max = Math.max(max, v);
      }
      if (max - min > span) {
        span = max - min;
        axis = k;
      }
    }
    return {
      list,
      count,
      axis,
      weight: list.length > 1 ? span * Math.sqrt(count) : 0,
    };
  }
  let boxes = bins.size ? [box([...bins.values()])] : [];
  while (boxes.length < limit - 1) {
    boxes.sort((a, b) => b.weight - a.weight);
    if (!boxes[0]?.weight) break;
    const { list, count, axis: k } = boxes.shift();
    list.sort((a, b) => a[k] / a[3] - b[k] / b[3]);
    let mid = 0,
      total = 0;
    do {
      total += list[mid++][3];
    } while (total < count / 2 && mid < list.length - 1);
    boxes.push(box(list.slice(0, mid)), box(list.slice(mid)));
  }
  const pal = Array(limit).fill(0),
    map = new Uint8Array(32768);
  boxes.forEach(({ list, count }, i) => {
    const sums = [0, 0, 0];
    for (const a of list) {
      map[a[4]] = i + 1;
      for (let k = 0; k < 3; k++) sums[k] += a[k];
    }
    pal[i + 1] = sums.reduce((n, v) => n * 256 + Math.round(v / count), 0);
  });
  return { pal, map };
}
export function encode(p, limit = 128) {
  const count = frames(p),
    images = Array.from({ length: count }, (_, i) => render(p, i / count));
  for (const n of [
    ...new Set([
      count,
      ...[0.85, 0.7, 0.55, 0.4, 0.25, 0.15, 0.1].map((f) =>
        Math.max(2, Math.round(count * f)),
      ),
      2,
    ]),
  ]) {
    const selected = Array.from(
      { length: n },
      (_, i) => images[Math.floor((i * count) / n)],
    );
    for (const colors of [limit, 64, 32, 16].filter(
      (v, i, a) => v <= limit && a.indexOf(v) === i,
    )) {
      const { pal, map } = quantize(selected, colors);
      const buf = new Uint8Array(100000),
        writer = new GifWriter(buf, 42, 13, { palette: pal, loop: 0 });
      let size = 0;
      for (let i = 0; i < n; i++) {
        const data = selected[i],
          ids = new Uint8Array(546);
        for (let j = 0; j < 546; j++)
          ids[j] =
            map[
              (data[j * 4] >> 3) * 1024 +
                (data[j * 4 + 1] >> 3) * 32 +
                (data[j * 4 + 2] >> 3)
            ];
        const delay =
          Math.round(((i + 1) * p.seconds * 100) / n) -
          Math.round((i * p.seconds * 100) / n);
        size = writer.addFrame(0, 0, 42, 13, ids, { delay, disposal: 1 });
        if (size >= 65535) break;
      }
      if (size < 65535) {
        const gif = buf.slice(0, writer.end());
        if (decode(gif).length !== n) throw Error("Frame verification failed");
        return { gif, n, colors };
      }
    }
  }
  throw Error("Shorten the loop to fit the board.");
}
