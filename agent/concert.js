import { stage } from "./showcase.js";
import { z } from "zod";
import { execFileSync, spawn } from "node:child_process";
import { realpath, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { createHash } from "node:crypto";
export const audioName = z
  .string()
  .regex(/^[\w ()-][\w ().-]{0,155}\.(wav|flac|mp3|m4a|aiff)$/i);
export const cue = z.strictObject({
  at: z.number().min(0).max(600),
  scene: z.enum(["veil", "split", "crown", "eclipse"]),
  tequila: z.boolean().optional(),
  sweepSeconds: z.number().min(0.4).max(1.2).optional(),
  burst: z.enum(["solar", "prism", "nova"]).optional(),
  strength: z.number().min(0.1).max(1.5),
});
const triple = z.tuple([
  z.number().int().min(0).max(255),
  z.number().int().min(0).max(255),
  z.number().int().min(0).max(255),
]);
export const song = z
  .strictObject({
    file: audioName,
    hash: z.string().regex(/^[a-f0-9]{64}$/),
    horns: z
      .array(
        z.tuple([
          z.number().min(0).max(600),
          z.int().min(0).max(127),
          z.number().min(0).max(1),
          z.number().min(0).max(1),
        ]),
      )
      .max(3000)
      .optional(),
    bands: z.array(triple).min(20).max(12000),
    cues: z.array(cue).min(1).max(256),
  })
  .refine(
    (v) =>
      v.cues[0].at === 0 &&
      v.cues.every(
        (c, i) => c.at < v.bands.length / 20 && (!i || c.at > v.cues[i - 1].at),
      ),
  );
async function source(file) {
  const root = await realpath(
    process.env.R4_AUDIO ||
      fileURLToPath(new URL("../private/audio", import.meta.url)),
  );
  const path = await realpath(join(root, audioName.parse(file))),
    info = await stat(path);
  if (dirname(path) !== root || !info.isFile() || info.size > 150e6)
    throw Error("Use a local song under 150 MB");
  return path;
}
export async function decode(file, rate = 12000) {
  const path = await source(file);
  const pcm = execFileSync(
    "ffmpeg",
    [
      "-v",
      "error",
      "-nostdin",
      "-protocol_whitelist",
      "file",
      "-format_whitelist",
      "wav,mp3,flac,aiff,mov,mp4,m4a,3gp,3g2,mj2",
      "-i",
      path,
      "-vn",
      "-t",
      "601",
      "-ar",
      String(rate),
      "-ac",
      "1",
      "-f",
      "s16le",
      "-",
    ],
    { maxBuffer: 15e6, timeout: 30000 },
  );
  return pcm;
}
export async function analyze(file) {
  const pcm = await decode(file);
  if (pcm.length > 14400000 || pcm.length < 24000)
    throw Error("Choose 1–600 seconds");
  const raw = [];
  // Cascaded low passes separate slow movement from presence and percussion.
  let a = 0,
    b = 0,
    c = 0,
    d = 0;
  for (let start = 0; start + 1200 <= pcm.length; start += 1200) {
    let l = 0,
      m = 0,
      h = 0;
    for (let i = start; i < start + 1200; i += 2) {
      const x = pcm.readInt16LE(i);
      a += 0.115 * (x - a);
      b += 0.115 * (a - b);
      c += 0.55 * (x - c);
      d += 0.55 * (c - d);
      l += b * b;
      m += (d - b) ** 2;
      h += (x - c) ** 2;
    }
    raw.push([l, m, h].map((n) => Math.sqrt(n / 600)));
  }
  const scale = Math.max(...raw.flat());
  if (scale < 8) throw Error("No usable audio");
  const bands = raw.map((row) =>
    row.map((x) => Math.round(255 * Math.sqrt(x / scale))),
  );
  const cues = [],
    energy = bands.map((row) => row.reduce((a, b) => a + b, 0) / 510);
  let prev = -1;
  for (let i = 0; i < bands.length; i += 1) {
    const part = energy.slice(i, i + 6),
      v = part.reduce((a, b) => a + b) / part.length;
    if (i && i / 20 - cues.at(-1).at < 1.5) continue;
    if (i && Math.abs(v - prev) < 0.16 && i / 20 - cues.at(-1).at < 10)
      continue;
    const scene =
      v < 0.08
        ? "eclipse"
        : v < 0.32
          ? "veil"
          : v > prev + 0.19
            ? "crown"
            : "split";
    if (scene === cues.at(-1)?.scene) continue;
    let at = i;
    if (i)
      for (let n = i + 1; n < i + part.length; n++)
        if (
          Math.abs(energy[n] - energy[n - 1]) >
          Math.abs(energy[at] - energy[at - 1])
        )
          at = n;
    cues.push({ at: at / 20, scene, strength: Math.min(1.25, 0.6 + v) });
    prev = v;
    if (cues.length === 256) break;
  }
  return song.parse({
    file,
    hash: createHash("sha256").update(pcm).digest("hex"),
    bands,
    cues,
  });
}
export async function player(track) {
  const path = await source(track.file);
  if ((await analyze(track.file)).hash !== track.hash)
    throw Error("Track changed. Rebuild score.");
  return () =>
    spawn(
      "ffplay",
      [
        "-volume",
        "30",
        "-nodisp",
        "-autoexit",
        "-loglevel",
        "error",
        "-protocol_whitelist",
        "file",
        path,
      ],
      { stdio: "ignore" },
    );
}
const clamp = (x) => Math.min(1, Math.max(0, x)),
  spot = (x) => Math.exp(-x * x);
// One column per physical race sample. A narrow I leaves room for six gutters.
const tequila = [
  [7, 2, 2, 2, 2, 2, 2],
  [7, 4, 4, 7, 4, 4, 7],
  [7, 5, 5, 5, 5, 7, 1],
  [5, 5, 5, 5, 5, 5, 7],
  [1, 1, 1, 1, 1, 1, 1],
  [4, 4, 4, 4, 4, 4, 7],
  [2, 5, 5, 7, 5, 5, 5],
];
const lettering = Array.from({ length: 7 }, (_, y) =>
  tequila
    .map((g, i) => g[y].toString(2).padStart(i === 4 ? 1 : 3, "0"))
    .join("0"),
);
export function concert(s, rgb) {
  const show = s.fourZone && s.song ? stage() : null;
  let last = [0, 0, 0],
    energy = [0, 0, 0],
    ages = [99, 99, 99],
    hits = [0, 0, 0],
    motion = 0,
    prev = new Float32Array(1599),
    first = true,
    scene = 0;
  return (t, sound = {}) => {
    const track = s.song,
      i = Math.max(0, Math.floor(t * 20)),
      row = track?.bands[i];
    const bands = row
      ? row.map((x) => x / 255)
      : sound.mid !== undefined
        ? [(sound.body - 9) / 32, (sound.mid - 16) / 46, (sound.air - 18) / 55]
        : [sound.env || 0, sound.env || 0, sound.env || 0];
    for (let k = 0; k < 3; k++) {
      const v = clamp(bands[k] * s.sensitivity * s.gains[k]);
      ages[k] += 0.05;
      if (v > 0.21 && v > last[k] + 0.13 && ages[k] > [0.32, 0.25, 0.17][k]) {
        ages[k] = 0;
        hits[k]++;
      }
      last[k] += (v - last[k]) * (v > last[k] ? 0.52 : 0.18);
      energy[k] +=
        (v - energy[k]) *
        (v > energy[k] ? 0.48 : 1 - Math.exp(-0.065 / s.release));
    }
    const [low, mid, high] = energy;
    motion += (low * 0.018 + mid * 0.038 + high * 0.012) * s.motion;
    const n = track?.cues.findLastIndex((c) => c.at <= t) ?? -1,
      c = track?.cues[n],
      next = track?.cues[n + 1];
    // Start at the tips so the horn attack reaches the spine on the note.
    const brass = [];
    for (const [at, pitch, accent, heat] of track?.horns ?? []) {
      const dt = t - at,
        tempo = 1 + heat * 0.75;
      if (dt < -0.21 || dt > 0.82) continue;
      const phase = dt * tempo;
      const hand = pitch % 2 ? 1 : -1;
      brass.push({
        phase,
        heat,
        hand,
        accent: 0.64 + 0.36 * accent,
        bend: Math.sin(phase * 10 + pitch) * (0.09 + 0.24 * heat),
        tone: (pitch - 57) / 25,
      });
    }
    const collapse = next?.burst ? clamp((t - next.at + 1.5) / 0.32) : 0;
    const age = c?.burst ? t - c.at : 99;
    const variant = ["solar", "prism", "nova"].indexOf(c?.burst);
    const flare = age < 2.1 ? clamp((2.1 - age) / 0.82) : 0;
    const shatter = c?.tequila && c.sweepSeconds && age < 1.45;
    const rise = next?.scene === "crown" ? clamp(1 - (next.at - t) / 0.85) : 0;
    const target = c
      ? ["veil", "split", "crown", "eclipse"].indexOf(c.scene)
      : Math.floor(hits[0] / 4) % 3;
    scene += (target - scene) * 0.18;
    const mode = (k) => clamp(1 - Math.abs(scene - k)),
      frame = Buffer.alloc(533);
    for (let j = 0; j < 533; j++) {
      const x = j % 41,
        y = Math.floor(j / 41),
        arm = x >= 39,
        u = arm ? 1 - y / 12 : x / 38,
        v = y / 12,
        side = x - 39;
      let cold, hot;
      if (arm) {
        const lead = (hits[0] + side) % 2,
          age = ages[0] - 0.15 * lead,
          pos = mode(1) > 0.5 && lead ? 1 - u : u;
        cold =
          0.04 +
          low * (0.16 + 0.62 * spot((u - low) * 5)) +
          rise * spot((u + rise - 1) * 6);
        hot =
          (age >= 0
            ? spot((pos - age * 2.2 * s.motion) * 4.8) * Math.exp(-age) * 1.3
            : 0) +
          high * spot((u - 0.93) * 12) * (side === hits[2] % 2 ? 1 : 0.12);
      } else {
        const r = Math.abs(u - 0.5) * 2,
          h = Math.sin(6.28 * (u - motion)),
          edge = Math.abs(v - 0.5) * 2;
        const wave = spot((v - 0.5 - 0.32 * h) * 6),
          split = spot((r - 0.55 - 0.36 * Math.cos(6.28 * motion)) * 6);
        cold =
          0.045 +
          mid * (0.1 + wave * (1 - mode(1)) + 0.95 * split * mode(1)) +
          low * mode(2) * spot((r - ages[0] * 2) * 5) +
          rise * spot((r + rise - 1) * 7);
        hot =
          high *
            spot((edge - 0.91) * 9) *
            spot((u - (hits[2] % 2 ? 1 - ages[2] * 2 : ages[2] * 2)) * 9) *
            1.6 +
          spot((r - ages[1] * 2) * 6) * spot((v - 0.5) * 4) * 0.92;
      }
      const gain = (c?.strength ?? 1) * (1 - 0.84 * mode(3)) * (1 - 0.6 * rise);
      // Draw the arms after the spine in radial time. Leave one faint ember.
      const dx = (u - 0.5) * 2,
        dy = (v - 0.5) * 2;
      const radius = arm ? 0.69 + 0.31 * u : Math.hypot(dx, 0.65 * dy) * 0.58;
      const angle = arm ? side * Math.PI : Math.atan2(dy, dx);
      const sweep =
        variant === 1 ? (arm ? 0.7 + u * 0.3 : (dx + 1) * 0.34) : radius;
      const ring = spot((sweep - age * 1.95) * 6.5);
      const echo = spot((sweep + age * 1.32 - 1.92) * 8);
      const spiral =
        0.5 + 0.5 * Math.cos(angle * (variant + 2) + radius * 9 - age * 10);
      const hue = variant * 0.31 + radius * 0.55 - age * 0.48 + angle * 0.16;
      // Push individual strokes away from the center behind the first wave.
      const col25 = Math.round((x * 24) / 38),
        dist = arm ? 0.38 + 0.42 * u : Math.hypot(col25 - 12, y - 6) * 0.031;
      const phase = age - dist,
        lag = Math.max(0, phase);
      const scale = 1 + lag * (2.4 + 1.1 * Math.sin(col25 * 7 + y * 13));
      const fragment =
        shatter &&
        !arm &&
        age < 0.68 &&
        lettering[Math.round(3 + (y - 6) / scale)]?.[
          Math.round(12 + (col25 - 12) / scale)
        ] === "1";
      let gold = 0,
        tip = 0,
        answer = 0;
      for (const { phase, heat, hand, accent, bend, tone } of brass) {
        const dir = hand * (u - 0.5);
        const p = arm ? -u * 0.205 : 0.52 * (1 - v) + 0.09 * Math.abs(dir);
        const ribbon = arm
          ? side === (hand > 0 ? 1 : 0)
            ? 1
            : 0.24 + 0.76 * heat
          : spot((dir - bend - (tone - 0.5) * 0.29) / (0.125 + 0.095 * heat));
        const d = p - phase;
        const voice = ribbon * accent;
        gold = Math.max(gold, voice * spot(d / (d > 0 ? 0.068 : 0.145)));
        tip = Math.max(tip, voice * spot(d / 0.045));
        const curved = arm
          ? 1
          : spot((dir + bend + 0.18 * Math.sin(v * 7 + phase * 8)) / 0.135);
        answer = Math.max(
          answer,
          heat ** 1.6 * curved * spot((d + 0.19) / 0.082),
        );
      }
      let packed = 0;
      for (let k = 0; k < 3; k++) {
        const idx = 3 * j + k,
          val = clamp(
            ((rgb[0][k] * 0.58 + gain * (rgb[1][k] * cold + rgb[2][k] * hot)) *
              s.level) /
              25500,
          );
        let out = val;
        if (flare) {
          const color = (0.5 + 0.5 * Math.cos(6.283 * (hue - k / 3))) ** 2;
          const bloom = clamp(
            (0.48 * Math.exp(-age * 5) + ring + 0.82 * echo + 0.72 * spiral) *
              (0.12 + 1.32 * color) +
              0.53 * Math.exp(-age * 13) +
              0.24 * ring,
          );
          out = val * (1 - 0.84 * flare) + (bloom * flare * s.level) / 100;
        }
        if (shatter) {
          const flash = Math.exp(-age * 16) * (arm ? 1 : 0.3);
          const wave = spot(phase / 0.088),
            echo = spot((phase - 0.275) / 0.075);
          const bits = fragment ? clamp(1 - lag * 2.4) : 0;
          const color =
            flash +
            wave * [1, 0.82, 0.31][k] +
            echo * [0.02, 0.87, 1][k] +
            bits * [1, 0.44, 0.08][k] +
            0.43 * spot((phase - 0.46) / 0.11) * [1, 0.02, 0.58][k];
          const blend = clamp((1.45 - age) / 0.35);
          out = out * (1 - blend) + (clamp(color) * blend * s.level) / 100;
        }
        if (brass.length && !shatter) {
          const ink =
            gold * [1, 0.49, 0.02][k] +
            tip * [0.28, 0.51, 0.64][k] +
            answer * [0.22, 0.83, 1][k];
          out = clamp(out * 0.76 + (ink * s.level) / 100);
        }
        if (collapse)
          out =
            out * (1 - collapse) +
            (x === 19 && Math.abs(y - 6) <= 1 && k === 2 ? 0.34 : 0) * collapse;
        prev[idx] +=
          (out - prev[idx]) *
          (first || age < 0.09 ? 1 : collapse ? 0.85 : 0.54);
        packed =
          (packed << (k === 2 ? 2 : 3)) |
          Math.round(prev[idx] * (k === 2 ? 3 : 7));
      }
      if (next?.tequila && next.burst && !arm && y >= 3 && y <= 9) {
        const col = Math.round((x * 24) / 38),
          remaining = next.at - t;
        const alpha =
          clamp((1.25 - remaining) * 9) *
          (next.sweepSeconds ? 1 : clamp((remaining - 0.14) * 12));
        if (alpha && lettering[y - 3][col] === "1") {
          const center = next.sweepSeconds
            ? 24 * (1 - remaining / next.sweepSeconds)
            : 29 * (1.15 - remaining);
          const shine = spot((col - center) / 3.3);
          const power = (alpha * s.level) / 100;
          packed =
            (Math.round((next.sweepSeconds ? 4 + 3 * shine : 7) * power) << 5) |
            (Math.round(
              (next.sweepSeconds ? 1 + 6 * shine : 4 + 3 * shine) * power,
            ) <<
              2) |
            Math.round(3 * shine * power);
        }
      }
      frame[j] = packed;
    }
    first = false;
    return show
      ? show(frame, {
          s,
          t,
          n,
          c,
          age,
          variant,
          collapse,
          brass,
          energy,
          ages,
          hits,
          lettering,
        })
      : frame;
  };
}
