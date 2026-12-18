import test from "node:test";
import assert from "node:assert/strict";
import { Clock, midi, validate, renderer, draft } from "../agent/music.js";
import { inspect } from "../agent/inspect.js";
test("MIDI running status, tempo, note-off, bounds and truncation", () => {
  const track = Buffer.from(
    "00ff510307a12000992478602a50602a0000ff2f00",
    "hex",
  );
  const b = Buffer.concat([
    Buffer.from("4d546864000000060000000100604d54726b000000", "hex"),
    Buffer.from([track.length]),
    track,
  ]);
  assert.deepEqual(midi(b), {
    notes: [
      [0, 36, 120],
      [1, 42, 80],
    ],
    bpm: 120,
    beats: 2,
  });
  assert.throws(() => midi(b.subarray(0, -1)));
  assert.throws(() => validate({ notes: [[8, 50, 99]] }));
  assert.throws(() => validate({ pure: true, notes: [[1, 60, 50]] }));
});
test("music renderers remain lit and respond to sound", () => {
  for (const look of ["tide", "orbit", "rain"]) {
    const s = validate({ look, pure: true });
    const draw = renderer(s),
      quiet = draw(0);
    assert(quiet.some(Boolean));
    assert.deepEqual(draw(0), quiet);
    const loud = draw(0.1, { env: 1, body: 60, air: 50 });
    assert.notDeepEqual(loud, quiet);
    assert.equal(inspect(draft("sample", s)).metrics.blackFrames, 0);
  }
});
test("phase correction is bounded, positive and coasts through silence", () => {
  const clock = new Clock(validate({}));
  let p = 0;
  for (let i = 0; i < 200; i++) {
    const next = clock.step(
      0.05,
      i < 100 ? { hits: 1 + Math.floor(i / 10), age: 0, env: 0.9 } : undefined,
    );
    assert(next > p);
    assert(clock.rate >= 0.96 && clock.rate <= 1.04);
    p = next;
  }
  assert(clock.corrections > 0);
});
import { analyze, audioName, song } from "../agent/concert.js";
import { spawnSync } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
test("band isolation, quiet floor and alternating arm delays", () => {
  const s = validate({ pure: true }),
    quiet = { body: 5, mid: 10, air: 13 };
  const draw = renderer(s),
    base = draw(0, quiet);
  assert.deepEqual(draw(0, { body: 7, mid: 12, air: 15 }), base);
  const arm = (b) => b.filter((_, i) => i % 41 >= 39);
  const mid = draw(0, { ...quiet, mid: 65 });
  assert.deepEqual(arm(base), arm(mid));
  assert.notDeepEqual(mid, base);
  const bass = draw(0, { ...quiet, body: 50 });
  assert.notDeepEqual(arm(base), arm(bass));
  assert(bass.some((v, j) => j % 41 === 39 && v !== bass[j + 1]));
  assert.throws(() => audioName.parse("../song.mp3"));
});
test(
  "song cues locate a delayed attack and reject invalid order",
  { skip: spawnSync("ffmpeg", ["-version"]).status !== 0 },
  async () => {
    const dir = await mkdtemp(join(tmpdir(), "r4score-")),
      old = process.env.R4_AUDIO;
    try {
      process.env.R4_AUDIO = dir;
      const wav = spawnSync("ffmpeg", [
        "-v",
        "error",
        "-f",
        "lavfi",
        "-i",
        "sine=frequency=200:duration=2",
        "-af",
        "adelay=2400",
        "-f",
        "wav",
        "pipe:1",
      ]);
      assert.equal(wav.status, 0);
      await writeFile(join(dir, "cue.wav"), wav.stdout);
      const track = await analyze("cue.wav");
      assert.equal(track.cues[1].at, 2.4);
      assert.throws(() => song.parse({ ...track, cues: track.cues.reverse() }));
    } finally {
      if (old === undefined) delete process.env.R4_AUDIO;
      else process.env.R4_AUDIO = old;
      await rm(dir, { recursive: true });
    }
  },
);

import { Lock, index, search } from "../agent/listen.js";
test("recognition finds an unknown offset, rejects an ambiguous repeat and needs two coherent fixes", () => {
  let seed = 3;
  const ref = Float32Array.from(
    { length: 31 * 1700 },
    () => ((seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) >>> 20) / 100,
  );
  const rows = Array.from({ length: 90 }, (_, i) => ({
    ms: i * 50,
    spectrum: ref.slice(31 * (610 + i * 5), 31 * (611 + i * 5)),
  }));
  const m = search(index(ref), rows);
  assert.equal(m.at, 10.55);
  assert(m.score > 0.095 && m.margin > 0.018);
  const twice = new Float32Array(ref.length * 2);
  twice.set(ref);
  twice.set(ref, ref.length);
  assert(search(index(twice), rows).margin < 0.018);
  const l = new Lock();
  l.update({ ...m, id: 0, ms: 4450 });
  assert.equal(l.id, null);
  l.update({ ...m, id: 0, ms: 5100, at: 11.2 });
  assert.equal(l.id, 0);
  l.update({ ...m, id: 1, ms: 5800, at: 32, margin: 0.001 });
  assert.equal(l.id, 0);
});
import { videoId, hints } from "../agent/song-import.js";
test("single track import ignores playlist and rejects other hosts", () => {
  assert.equal(
    videoId("https://music.youtube.com/watch?v=abcdefghijk&list=extra"),
    "abcdefghijk",
  );
  for (const url of [
    "https://youtube.com.example.com/watch?v=abcdefghijk",
    "file:///tmp/test",
    "https://youtu.be/a/b",
    "https://www.youtube.com/playlist?list=test",
  ])
    assert.throws(() => videoId(url));
  const bands = Array.from({ length: 50 }, (_, i) => [
    0,
    i === 28 ? 205 : 0,
    0,
  ]);
  assert.equal(hints({ bands, cues: [] }, 1, 2).accents[0].at, 1.4);
});
test("brass notes launch from arm tips and reach the spine", () => {
  const score = validate({
    song: {
      file: "Test.wav",
      hash: "0".repeat(64),
      bands: Array.from({ length: 80 }, () => [0, 0, 0]),
      cues: [{ at: 0, scene: "veil", strength: 1 }],
      horns: [[1, 65, 1, 0.6]],
    },
  });
  const draw = renderer(score);
  const start = draw(0.8),
    on = draw(1.16);
  assert(start[39] !== start[39 + 41 * 12]);
  assert(on.some((v, j) => j % 41 < 39 && v > 130));
});
test("four-zone score pulls the arms dark for the word and lights the wall on impact", () => {
  const s = validate({
    fourZone: true,
    level: 100,
    song: {
      file: "Test.wav",
      hash: "0".repeat(64),
      bands: Array.from({ length: 120 }, () => [190, 110, 40]),
      cues: [
        { at: 0, scene: "veil", strength: 1 },
        {
          at: 3,
          scene: "crown",
          strength: 1,
          tequila: true,
          sweepSeconds: 1,
          burst: "nova",
        },
      ],
    },
  });
  const draw = renderer(s);
  for (let i = 0; i < 50; i++) draw(i / 20);
  const title = draw(2.5),
    impact = draw(3);
  assert.equal(title[83], 76);
  for (const x of [7, 9, 12, 15, 18, 20, 23, 26])
    for (let y = 0; y < 13; y++) assert.equal(title[x + 41 * y], 0);
  assert.equal(impact[7], 255);
  assert.notEqual(impact[7], impact[18]);
});
