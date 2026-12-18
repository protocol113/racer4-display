import { arms } from "./arms.js";
const sat = (x) => Math.min(1, Math.max(0, x)),
  bell = (x) => Math.exp(-x * x);
const palettes = [
  [0xff9810, 0x06edff, 0x5f18ff],
  [0xff2458, 0x12ccff, 0xff4004],
  [0x00ffd4, 0xffaf16, 0x2440ff],
  [0xffb423, 0xff146f, 0x02ceff],
  [0x549aff, 0xffd04c, 0xee1708],
  [0xff447c, 0x68ffcc, 0x722aff],
];
const unpack = (h) => [h >> 16, (h >> 8) & 255, h & 255].map((v) => v / 255);
const ink = palettes.map((p) => p.map(unpack));
const white = unpack(0xfff5d9),
  gold = unpack(0xff9a06),
  ice = unpack(0x04ceff);
const pack = ([r, g, b], a) =>
  (Math.round(sat(r * a) * 7) << 5) |
  (Math.round(sat(g * a) * 7) << 2) |
  Math.round(sat(b * a) * 3);
export function stage() {
  const strips = Array.from({ length: 4 }, () => new Uint8Array(26));
  const trail = new Float32Array(312);
  let last = -1;
  return (
    frame,
    {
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
    },
  ) => {
    const [low, mid, high] = energy;
    const left = s.song.bands.length / 20 - t;
    const end =
      s.song.cues.some((q) => q.tequila) && c?.scene === "eclipse" && left < 6;
    const beat = t * 2.9167,
      phase = beat / 2,
      act = Math.max(0, n);
    const [a, b, h] = ink[(act + Math.floor(act / 6)) % ink.length];
    const power = s.level / 100;
    const cut = last < 0 || Math.abs(t - last) > 0.15 || age < 0.08;
    last = t;
    for (let j = 0; j < 4; j++) {
      const wall = j < 2,
        hand = j % 2 ? -1 : 1;
      const swing = 0.5 + 0.5 * Math.sin(Math.PI * phase + hand * 1.57);
      const delay = (wall ? 0.19 : 0) + (hand === 1 ? 0 : 0.105);
      const kick = ages[0] - delay,
        snare = ages[1] - (wall ? 0.04 : 0.19);
      for (let i = 0; i < 26; i++) {
        const u = i / 25,
          k = 3 * (26 * j + i),
          rgb = [0, 0, 0];
        const add = (color, v) => {
          for (let q = 0; q < 3; q++) rgb[q] += color[q] * v;
        };
        const chase = (d, w) => bell(d / w);
        const breath = 0.5 - 0.5 * Math.cos(phase * 1.57 + u * 1.8);
        const swingPos =
          0.5 + 0.48 * Math.sin(phase * 1.57 + hand * 1.5 + (wall ? 1 : 0));
        if (wall) {
          add(h, (0.08 + 0.42 * low + 0.25 * mid) * (0.4 + 0.6 * swing));
          add(b, 0.84 * chase(1 - u - kick * 2.1, 0.29));
          add(a, 0.44 * chase(u - swingPos, 0.24) * high);
        } else {
          add(a, (0.07 + 0.31 * mid) * breath);
          add(b, (0.34 + 0.65 * low) * chase(u - kick * 2.35, 0.17));
          add(white, (0.28 + 0.58 * high) * chase(1 - u - snare * 2.7, 0.095));
          switch (act % 4) {
            case 0:
              add(a, (0.55 + 0.5 * mid) * chase(u - swingPos, 0.2));
              break;
            case 1:
              add(b, (0.3 + 0.7 * swing) * chase(u - 1 + low, 0.22));
              add(a, high * chase(u - 0.93, 0.12));
              break;
            case 2:
              add(
                a,
                (0.42 + 0.5 * low) *
                  (0.5 + 0.5 * Math.cos(u * 10 - hand * phase * 3.14)) ** 3,
              );
              break;
            case 3:
              add(
                b,
                (0.2 + 0.8 * mid) * chase(Math.abs(2 * u - 1) - breath, 0.18),
              );
              break;
          }
        }
        if (n === 0) {
          rgb.fill(0);
          const head = (t - 0.18 - delay) * 0.54;
          add(wall ? h : gold, 0.8 * chase(1 - u - head, 0.17));
          add(
            wall ? ice : a,
            sat(head + u - 1) * (0.12 + 0.44 * breath) * sat(t * 2),
          );
        }
        if (c?.scene === "eclipse") for (let q = 0; q < 3; q++) rgb[q] *= 0.15;
        for (const note of brass) {
          const d = wall
            ? note.phase - 0.16 - u * 0.32
            : note.phase + u * 0.205;
          const loud =
            ((note.hand === hand) !== wall ? 1 : 0.14 + 0.46 * note.heat) *
            note.accent;
          add(wall ? ice : gold, loud * chase(d, wall ? 0.113 : 0.077));
          add(wall ? h : white, loud * chase(d, 0.036) * 0.86);
          add(wall ? gold : b, note.heat ** 2 * loud * chase(d - 0.23, 0.082));
        }
        if (age < 2.1) {
          const p =
            age -
            (wall ? 0.11 : 0.36) -
            u * (wall ? 0.36 : 0.43) -
            (variant === 1 && hand < 0 ? 0.14 : 0);
          const weight = sat((2.1 - age) / 0.65);
          for (let q = 0; q < 3; q++) rgb[q] *= 1 - weight;
          add(wall ? white : h, (wall ? 1 : 0.28) * Math.exp(-age * 7));
          add(wall ? h : gold, weight * chase(p, 0.127));
          add(white, weight * chase(p, 0.061));
          add(wall ? a : ice, weight * chase(p - 0.277, 0.092));
          add(b, weight * chase(p - 0.48, 0.087));
          add(
            wall ? b : a,
            weight * chase(age - 1.11 - 0.56 * (1 - u) - delay, 0.14),
          );
          if (variant === 2)
            add(
              white,
              weight *
                high *
                chase(p - 0.61, 0.24) *
                (0.5 + 0.5 * Math.cos(52 * u - age * 15)) ** 6,
            );
        }
        if (end) {
          const f = sat((5.6 - left) * 2);
          for (let q = 0; q < 3; q++) rgb[q] *= 1 - f;
          add(
            wall ? h : gold,
            f * chase(u - (left - 3.1 - delay) * 0.55, 0.16),
          );
        }
        for (let q = 0; q < 3; q++) {
          trail[k + q] +=
            (sat(rgb[q]) * (1 - collapse) - trail[k + q]) *
            (cut ? 1 : collapse ? 0.88 : 0.63);
          rgb[q] = trail[k + q];
        }
        strips[j][i] = pack(rgb, power);
      }
    }
    if (end) {
      const fade = sat((5.6 - left) * 2),
        close = sat((left - 0.25) / 1.6);
      for (let y = 0; y < 13; y++)
        for (let x = 0; x < 39; x++) {
          const i = 41 * y + x,
            col = Math.round((x * 24) / 38),
            v = frame[i];
          const letter = lettering[y - 3]?.[col] === "1";
          const glint = bell((col - (5.3 - left) * 9) / 2.9);
          const light = letter
            ? sat((close * 15 - Math.abs(col - 12)) * 0.6)
            : 0;
          const base = [(v >> 5) / 7, ((v >> 2) & 7) / 7, (v & 3) / 3];
          frame[i] = pack(
            base.map(
              (z, q) =>
                z * (1 - fade) +
                fade * power * light * (gold[q] * 0.64 + white[q] * glint),
            ),
            1,
          );
        }
      if (left < 1.3) frame[265] = 0x20;
    }
    for (let y = 0; y < 13; y++)
      for (let j = 0; j < 2; j++)
        frame[41 * y + 40 - j] =
          strips[2 + j][Math.round(((12 - y) * 25) / 12)];
    return arms(frame, strips);
  };
}
