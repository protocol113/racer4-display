import { PNG } from "pngjs";
import { packLoop } from "../web/project.js";
export function inspect(p) {
  const bytes = packLoop(p),
    n = bytes[0],
    size = 6;
  const png = new PNG({ width: 42 * size * 2, height: 15 * size * 3 });
  const rgb = (c) => [
    Math.round(((c >> 5) * 255) / 7),
    Math.round((((c >> 2) & 7) * 255) / 7),
    (c & 3) * 85,
  ];
  const sample = Array.from({ length: 6 }, (_, i) => Math.floor((i * n) / 6));
  let black = 0,
    peak = 0,
    seam = 0,
    total = 0,
    worst = 0,
    bright = 0,
    arms = 0,
    spine = 0;
  for (let f = 0; f < n; f++) {
    let delta = 0,
      light = 0;
    for (let i = 0; i < 533; i++) {
      const c = rgb(bytes[8 + f * 533 + i]),
        before = rgb(bytes[8 + ((f + n - 1) % n) * 533 + i]);
      const y = Math.floor(i / 41),
        x = i % 41;
      let power = (c[0] + c[1] + c[2]) / 765;
      if (x >= 39) arms += power;
      else spine += power;
      light += power;
      for (let k = 0; k < 3; k++) delta += Math.abs(c[k] - before[k]) / 765;
      const pos = sample.indexOf(f);
      if (pos >= 0)
        for (let dy = 0; dy < size - 1; dy++)
          for (let dx = 0; dx < size - 1; dx++) {
            const px = ((pos % 2) * 42 + x) * size + dx,
              py = (Math.floor(pos / 2) * 15 + y) * size + dy;
            png.data.set([...c, 255], 4 * (py * png.width + px));
          }
    }
    if (!light) black++;
    bright += light;
    peak = Math.max(peak, light);
    if (!f) seam = delta;
    total += delta;
    worst = Math.max(worst, delta);
  }
  const pct = (x) => +(100 * x).toFixed(2);
  return {
    metrics: {
      frames: n,
      seconds: p.seconds,
      blackFrames: black,
      meanRGBPercent: pct(bright / n / 533),
      peakRGBPercent: pct(peak / 533),
      armMean: pct(arms / n / 26),
      spineMean: pct(spine / n / 507),
      averageChange: pct(total / n / 533),
      largestChange: pct(worst / 533),
      loopBoundaryChange: pct(seam / 533),
      sampleFrames: sample,
    },
    png: PNG.sync.write(png),
  };
}
