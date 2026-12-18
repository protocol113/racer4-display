import { decode } from "./concert.js";
import { createHash } from "node:crypto";
// Match the 64-point Hann analysis on the bridge. Reference hop is 10 ms.
export async function fingerprint(song) {
  const check = await decode(song.file);
  if (createHash("sha256").update(check).digest("hex") !== song.hash)
    throw Error("Track changed. Rebuild the score.");
  const pcm = await decode(song.file, 8000),
    data = new Int16Array(pcm.buffer, pcm.byteOffset, pcm.length / 2);
  const N = Math.floor(data.length / 80),
    out = new Float32Array(N * 31);
  const w = Float64Array.from(
      { length: 64 },
      (_, i) => 0.5 - 0.5 * Math.cos((i * Math.PI) / 32),
    ),
    x = new Float64Array(64);
  for (let j = 0; j < N; j++) {
    let mean = 0;
    for (let n = 0; n < 64; n++) mean += data[j * 80 + n] / 64;
    for (let n = 0; n < 64; n++) x[n] = (data[j * 80 + n] - mean) * w[n];
    for (let k = 1; k < 32; k++) {
      let u = 0,
        v = 0,
        c = 2 * Math.cos((k * Math.PI) / 32);
      for (let n = 0; n < 64; n++) {
        const z = x[n] + c * u - v;
        v = u;
        u = z;
      }
      out[j * 31 + k - 1] = Math.sqrt(
        Math.sqrt(Math.max(0, u * u + v * v - c * u * v) / 768),
      );
    }
  }
  return out;
}
// Compare local changes to reject stationary noise and uneven speaker response.
export function features(a, b, scale = 1) {
  let v = new Float32Array(31),
    norm = 0;
  for (let k = 1; k < 28; k++) {
    const d = (a[k] - b[k]) / (scale + 0.25 * (a[k] + b[k]));
    v[k] = d;
    norm += d * d;
  }
  for (let k = 1; k < 28; k++) v[k] /= Math.sqrt(norm + 1);
  return v;
}
export function index(ref) {
  const out = new Float32Array(ref.length);
  for (let i = 31 * 16; i < ref.length; i += 31)
    out.set(
      features(
        ref.subarray(i, i + 31),
        ref.subarray(i - 31 * 16, i - 31 * 15),
        8,
      ),
      i,
    );
  return out;
}
export function search(ref, rows) {
  let end = rows.at(-1).ms;
  let scores = new Float32Array(ref.length / 31);
  let count = 0;
  for (let i = 2; i < rows.length; i++) {
    let r = rows[i],
      p = rows[i - 1];
    for (let j = i - 2; j >= 0 && r.ms - rows[j].ms < 225; j--)
      if (Math.abs(r.ms - rows[j].ms - 160) < Math.abs(r.ms - p.ms - 160))
        p = rows[j];
    if (Math.abs(r.ms - p.ms - 160) > 60) continue;
    let v = features(r.spectrum, p.spectrum, 20),
      offset = Math.round((end - r.ms) / 10);
    for (let j = offset, a = 0; j < scores.length; j++, a += 31) {
      let dot = 0;
      for (let k = 1; k < 28; k++) dot += ref[a + k] * v[k];
      scores[j] += dot;
    }
    count++;
  }
  if (count < 1) return { score: 0, margin: 0, count: 0, at: 0 };
  let best = -1,
    at = 0,
    second = -1;
  for (let i = 1; i < scores.length - 1; i++) {
    const s = (scores[i - 1] + 2 * scores[i] + scores[i + 1]) / 4;
    if (s > best) {
      best = s;
      at = i;
    }
  }
  for (let i = 1; i < scores.length - 1; i++)
    if (Math.abs(i - at) > 35)
      second = Math.max(
        second,
        (scores[i - 1] + 2 * scores[i] + scores[i + 1]) / 4,
      );
  return {
    at: at / 100,
    score: +(best / count).toFixed(4),
    margin: +((best - second) / count).toFixed(4),
    count,
  };
}

import { Worker } from "node:worker_threads";
export class Lock {
  id = null;
  candidate = null;
  offset = 0;
  last = -Infinity;
  update(m) {
    const offset = m.at - m.ms / 1000;
    if (m.count < 44 || m.score < 0.095) return;
    if (this.id === m.id && Math.abs(offset - this.offset) < 0.18) {
      this.offset += 0.35 * (offset - this.offset);
      this.last = m.ms;
      this.candidate = null;
      return;
    }
    if (m.margin < 0.018) return;
    const prev = this.candidate;
    if (
      prev &&
      prev.id === m.id &&
      m.ms - prev.ms >= 450 &&
      m.ms - prev.ms < 2200 &&
      Math.abs(offset - prev.offset) < 0.12
    ) {
      this.id = m.id;
      this.offset = (offset + prev.offset) / 2;
      this.last = m.ms;
      this.candidate = null;
    } else this.candidate = { ...m, offset };
  }
}
export async function listener(scores, render, leadMs = 0) {
  const worker = new Worker(new URL("./match-worker.js", import.meta.url), {
    workerData: scores.map((s) => s.song),
  });
  let busy = false,
    error,
    latest,
    rows = [],
    last = -Infinity,
    active = -Infinity,
    lastSeq = 0,
    draw,
    selected = null,
    previous,
    fade = 0;
  const sent = new Map();
  const lock = new Lock();
  worker.on("error", (e) => (error = e));
  try {
    await new Promise((ok, no) => {
      worker.once("message", ok);
      worker.once("error", no);
    });
  } catch (e) {
    await worker.terminate();
    throw e;
  }
  worker.on("message", (m) => {
    busy = false;
    latest = m;
    if (Math.abs(m.ms - active) < 1250) lock.update(m);
  });
  return {
    close: () => worker.terminate(),
    frame(sound, frames, base, job) {
      if (error) throw error;
      if (!sound) return base;
      if (!sound.spectrum)
        throw Error("Recognition requires bridge 1.10.3 or newer");
      const ms = sound.ms;
      if (sound.seq !== lastSeq) {
        lastSeq = sound.seq;
        if (sound.rms > 32) active = ms;
        rows.push({ ms, spectrum: sound.spectrum });
        while (rows.length && ms - rows[0].ms > 6100) rows.shift();
        if (ms - active > 1250 || (ms - lock.last > 3400 && lock.id !== null)) {
          lock.id = null;
          lock.candidate = null;
          if (ms - active > 1250) rows = [];
        }
        if (
          !busy &&
          ms - last >= 580 &&
          rows.length >= 50 &&
          ms - active < 700
        ) {
          busy = true;
          last = ms;
          worker.postMessage(rows);
        }
      }
      const id = lock.id,
        score = scores[id];
      // Feedback is stamped after acquisition. Project to the incoming frame's queue position.
      const t = score
        ? lock.offset +
          ms / 1000 +
          Math.max(1, Math.min(8, frames + 1 - sound.seq)) * 0.052 +
          (score.offsetMs + leadMs) / 1000
        : null;
      if (score && t >= score.song.bands.length / 20) {
        lock.id = null;
        lock.candidate = null;
        rows = [];
        active = -Infinity;
      }
      if (selected !== lock.id) {
        selected = lock.id;
        draw = selected === null ? null : render(scores[selected]);
        fade = 7;
      }
      const shown = sent.get(sound.shown);
      sent.set(
        frames + 1,
        draw ? { track: score.song.file, seconds: +t.toFixed(3) } : null,
      );
      sent.delete(frames - 32);
      job.report?.({
        recognition: {
          acknowledged: shown
            ? {
                ...shown,
                frame: sound.shown,
                atMs: sound.arrived - (sound.seq - sound.shown) * 52,
              }
            : null,
          state: draw ? "locked" : "listening",
          track: draw ? score.song.file : null,
          seconds: draw ? +t.toFixed(3) : null,
          score: latest?.score,
          margin: latest?.margin,
          ageMs: draw ? ms - lock.last : null,
        },
      });
      const output = draw ? draw(Math.max(0, t)) : base;
      if (fade && previous) {
        for (let j = 0; j < 533; j++) {
          if (draw && score.fourZone && [1, 4, 42, 45, 83].includes(j))
            continue;
          const a = previous[j],
            b = output[j],
            blend = (shift, mask) =>
              Math.round(
                (((a >> shift) & mask) * fade +
                  ((b >> shift) & mask) * (8 - fade)) /
                  8,
              ) << shift;
          output[j] = blend(5, 7) | blend(2, 7) | blend(0, 3);
        }
        fade--;
      }
      previous = output;
      return output;
    },
  };
}
