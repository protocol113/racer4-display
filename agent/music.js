import { importSong, hints } from "./song-import.js";
import { song, analyze, concert, player, audioName, cue } from "./concert.js";
import { z } from "zod";
import { readFile, realpath, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join, dirname } from "node:path";
import { setTimeout as wait } from "node:timers/promises";
import { project, layer } from "../web/engine.js";
import { request } from "./controller.js";
import { get, save } from "./library.js";
import { inspect } from "./inspect.js";

export const ideas = [
  "Tidal glass • Let low notes roll cyan rings out across the arms. Keep an indigo current moving through quiet passages.",
  "Twin orbit • Wrap two coral and violet ribbons around the spine. Make high notes trade sides, then dissolve into Tidal glass over four beats.",
  "Prism rain • Turn a drum loop into falling sparks. Kick launches the arms, snare opens the center and hats scatter along the edges.",
];
const looks = z.enum(["tide", "orbit", "rain"]),
  color = z.string().regex(/^#[0-9a-f]{6}$/i);
const note = z.tuple([
  z.number().min(0).max(128),
  z.int().min(0).max(127),
  z.int().min(1).max(127),
]);
const options = {
  fourZone: z.boolean().optional(),
  pure: z.boolean(),
  song: song.optional(),
  gains: z.array(z.number().min(0).max(3)).length(3),
  look: looks,
  bpm: z.number().min(45).max(220),
  beats: z.int().min(1).max(128),
  colors: z.array(color).length(3),
  sensitivity: z.number().min(0.1).max(4),
  release: z.number().min(0.1).max(2),
  motion: z.number().min(0.2).max(3),
  level: z.number().min(5).max(100),
  sync: z.number().min(0).max(1),
  offsetMs: z.number().min(-500).max(500),
  notes: z.array(note).max(1024),
  changes: z
    .array(
      z.strictObject({
        beat: z.number().min(0).max(128),
        look: looks,
        fade: z.number().min(0.25).max(16),
      }),
    )
    .max(32),
};
export const defaults = {
  pure: false,
  gains: [1, 1, 1],
  look: "tide",
  bpm: 120,
  beats: 8,
  colors: ["#180c59", "#00eacb", "#ff547e"],
  sensitivity: 1,
  release: 0.48,
  motion: 1,
  level: 85,
  sync: 0.58,
  offsetMs: 0,
  notes: [],
  changes: [],
};
export function validate(input) {
  const s = z.strictObject(options).parse({ ...defaults, ...input });
  if (
    s.notes.some((n) => n[0] >= s.beats) ||
    s.changes.some(
      (c, i) => c.beat >= s.beats || (i && c.beat <= s.changes[i - 1].beat),
    )
  )
    throw Error(
      "Use increasing change positions and put events inside the loop",
    );
  if (s.song && (s.pure || s.notes.length || s.changes.length))
    throw Error("Song mode uses timestamp cues only");
  if (s.pure && (s.notes.length || s.changes.length))
    throw Error("Pure mic mode uses no notes or timeline");
  return s;
}
// SMF 0/1. Preserve beats rather than converting them to wall time.
export function midi(b) {
  let i = 0,
    end = b.length;
  const byte = () => {
    if (i >= end) throw Error("Truncated MIDI");
    return b[i++];
  };
  const n = (k) => {
    let x = 0;
    while (k--) x = x * 256 + byte();
    return x;
  };
  const vl = () => {
    let v = 0;
    for (let j = 0; j < 4; j++) {
      let a = byte();
      v = v * 128 + (a & 127);
      if (a < 128) return v;
    }
    throw Error("Bad MIDI length");
  };
  if (n(4) !== 0x4d546864 || n(4) !== 6 || n(2) > 1)
    throw Error("Expected standard MIDI format 0 or 1");
  const tracks = n(2),
    ppq = n(2);
  if (!tracks || tracks > 128 || !ppq || ppq >= 32768)
    throw Error("Expected MIDI beat division");
  let tempo = 0,
    length = 0,
    notes = [];
  for (let j = 0; j < tracks; j++) {
    end = b.length;
    if (n(4) !== 0x4d54726b) throw Error("Missing MIDI track");
    const size = n(4);
    end = i + size;
    if (end > b.length) throw Error("Truncated track");
    let tick = 0,
      last = 0;
    while (i < end) {
      tick += vl();
      length = Math.max(length, tick / ppq);
      let code = byte();
      if (code < 128) {
        if (!last) throw Error("Missing MIDI status");
        code = last;
        i--;
      }
      if (code === 255) {
        const type = byte(),
          len = vl();
        if (type === 81 && len === 3) {
          const t = n(3);
          if (!t || (tempo && tempo !== t))
            throw Error("Use a constant tempo MIDI clip");
          tempo = t;
        } else i += len;
      } else if (code === 240 || code === 247) {
        const len = vl();
        i += len;
        last = 0;
      } else {
        if (code >= 240) throw Error("Unsupported MIDI message");
        last = code;
        const key = byte(),
          v = [12, 13].includes(code >> 4) ? 0 : byte();
        if (key > 127 || v > 127) throw Error("Invalid note");
        if (code >> 4 === 9 && v) {
          notes.push([tick / ppq, key, v]);
          if (notes.length > 1024) throw Error("Trim to 1024 note attacks");
        }
      }
      if (i > end) throw Error("Truncated event");
    }
  }
  if (!notes.length) throw Error("No note attacks found");
  notes.sort((a, b) => a[0] - b[0]);
  return {
    notes,
    bpm: tempo ? Math.round(600000000 / tempo) / 10 : 120,
    beats: Math.max(Math.ceil(length), Math.floor(notes.at(-1)[0]) + 1),
  };
}
async function clip(file) {
  const root = await realpath(
    process.env.R4_MIDI ||
      fileURLToPath(new URL("../private/midi", import.meta.url)),
  );
  const path = await realpath(join(root, file));
  if (
    dirname(path) !== root ||
    !(await stat(path)).isFile() ||
    (await stat(path)).size > 1048576
  )
    throw Error("Use a small .mid in the MIDI folder");
  return midi(await readFile(path));
}
const clamp = (x) => Math.max(0, Math.min(1, x)),
  mod = (x, n) => ((x % n) + n) % n,
  turn = (x) => Math.sin(2 * Math.PI * x),
  bell = (x) => Math.exp(-x * x);
export class Clock {
  constructor(s) {
    this.s = s;
    this.phase = 0;
    this.rate = 1;
    this.last = -1;
    this.hits = 0;
    this.corrections = 0;
    this.debt = 0;
    this.offsets = [];
  }
  step(dt, sound) {
    const bps = this.s.bpm / 60;
    const correction =
      Math.sign(this.debt) * Math.min(Math.abs(this.debt), dt * 0.24);
    this.phase += dt * bps * this.rate + correction;
    this.debt -= correction;
    if (sound && sound.hits > this.hits) {
      this.hits = sound.hits;
      const hit = this.phase - ((sound.age + 50) * bps) / 1000;
      const error = Math.round(hit) - hit;
      if (
        sound.env > 0.32 &&
        this.s.sync &&
        (this.last < 0 || hit - this.last > 0.7) &&
        Math.abs(error) < (this.corrections >= 2 ? 0.21 : 0.36)
      ) {
        this.debt = error * this.s.sync * 0.62;
        this.rate = Math.max(
          0.96,
          Math.min(1.04, this.rate + error * this.s.sync * 0.018),
        );
        this.last = hit;
        this.corrections++;
        if (this.offsets.length >= 24) this.offsets.shift();
        this.offsets.push(Math.round((Math.abs(error) * 1000) / bps));
      }
    }
    if (this.phase - this.last > 5) this.rate += (1 - this.rate) * dt * 0.6;
    return this.phase + ((this.s.offsetMs + 150) * bps) / 1000;
  }
}
function scene(s, beat) {
  if (!s.changes.length) return [s.look, s.look, 0];
  const list =
    s.changes[0].beat === 0
      ? s.changes
      : [{ beat: 0, look: s.look, fade: 1 }, ...s.changes];
  const i = list.findLastIndex((c) => c.beat <= beat),
    v = list[i];
  const k = clamp((beat - v.beat) / v.fade);
  return [
    list[(i + list.length - 1) % list.length].look,
    v.look,
    k * k * (3 - 2 * k),
  ];
}
export function renderer(s) {
  const rgb = s.colors.map((hex) =>
    [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)),
  );
  if (s.song || s.pure) return concert(s, rgb);
  const prev = new Float32Array(533 * 3);
  let env = 0,
    initial = true;
  return (phase, sound = {}) => {
    const beat = mod(phase, s.beats),
      [from, to, mix] = scene(s, beat);
    const energy = clamp((sound.env || 0) * s.sensitivity);
    env +=
      (energy - env) * (energy > env ? 0.65 : 1 - Math.exp(-0.05 / s.release));
    const notes = [0, 0, 0];
    let pitch = 0;
    for (const [at, key, v] of s.notes) {
      const age = (mod(beat - at, s.beats) * 60) / s.bpm;
      if (age > 3 * s.release) continue;
      const amp = (v / 127) * Math.exp(-age / s.release);
      const band =
        key === 38 || key === 40
          ? 1
          : [42, 44, 46].includes(key)
            ? 2
            : key < 48
              ? 0
              : key < 69
                ? 1
                : 2;
      if (amp > notes[band]) {
        notes[band] = amp;
        if (band === 1) pitch = (key % 12) / 12;
      }
    }
    const bass = clamp(notes[0] + env * clamp((sound.body || 0) / 36)),
      spark = clamp(notes[2] + env * clamp((sound.air || 0) / 48));
    const t = (phase * s.motion) / 8;
    const frame = Buffer.alloc(533);
    for (let j = 0; j < 533; j++) {
      const x = j % 41,
        y = (j / 41) | 0,
        arm = x >= 39,
        u = arm ? 1 - y / 12 : x / 38,
        v = y / 12,
        lane = x === 39 ? 1 : -1;
      const wave = turn(u - t),
        center = arm ? 0.5 : v;
      const ribbon = bell((center - 0.5 - 0.29 * wave) / (0.18 + 0.13 * env));
      const head = bell((u - 0.5 - 0.43 * turn(t * 2 + lane * 0.12)) / 0.17);
      const ring = bell(
        (mod(u * 0.75 - t * 2 + 0.5, 1) - 0.5) / (0.13 + 0.14 * bass),
      );
      const falling = bell(
        (mod(u - t * 3 + 0.14 * turn(v + pitch) + 0.5, 1) - 0.5) / 0.14,
      );
      const points = Math.pow(
        0.5 + 0.5 * turn(x * 0.618 + y * 0.37 + t * 4),
        7,
      );
      function field(look) {
        if (look === "orbit")
          return [
            0.16 + 0.65 * head + 0.25 * env,
            0.1 + 0.7 * ribbon + 0.3 * notes[1] + spark * points * 0.45,
          ];
        if (look === "rain")
          return [
            0.1 + 0.85 * falling + 0.26 * bass,
            0.06 + 0.7 * points * (0.35 + spark) + 0.32 * head,
          ];
        return [
          0.12 + 0.64 * ring + 0.22 * ribbon + 0.28 * bass,
          0.06 + 0.47 * head + 0.41 * spark * points + 0.22 * notes[1],
        ];
      }
      const a = field(from),
        b = field(to);
      const cold = a[0] + (b[0] - a[0]) * mix,
        hot = a[1] + (b[1] - a[1]) * mix;
      const light = s.pure
        ? 0.3 + 0.68 * env + 0.3 * (arm ? bass : spark)
        : 0.72 + 0.28 * env + 0.24 * (arm ? bass : notes[1]);
      let packed = 0;
      for (let k = 0; k < 3; k++) {
        const target = Math.min(
          255,
          ((rgb[0][k] * 0.65 + rgb[1][k] * cold + rgb[2][k] * hot) *
            light *
            s.level) /
            100,
        );
        const at = j * 3 + k;
        prev[at] += (target - prev[at]) * (initial ? 1 : 0.56);
        const max = k === 2 ? 3 : 7;
        packed =
          (packed << (k === 2 ? 2 : 3)) | Math.round((prev[at] * max) / 255);
      }
      frame[j] = packed;
    }
    initial = false;
    return frame;
  };
}
export function draft(id, s) {
  const p = project(id),
    paint = layer("Paint", { name: "Music • " + s.look, cells: {}, cels: {} });
  const draw = renderer(s);
  p.music = s;
  p.level = 100;
  p.seconds = Math.max(
    1,
    Math.min(12, s.song ? s.song.bands.length / 20 : (60 * s.beats) / s.bpm),
  );
  p.layers = [paint];
  const count = Math.round(p.seconds * 20);
  for (let f = 0; f < count; f++) {
    const buf = draw(
        s.song ? f / 20 : (f / count) * s.beats,
        s.pure
          ? { env: 0.46 + 0.36 * turn((f / count) * 4), body: 32, air: 29 }
          : undefined,
      ),
      cells = {};
    for (const [j, c] of buf.entries()) {
      cells[j + Math.floor(j / 41)] =
        "#" +
        [
          Math.round(((c >> 5) * 255) / 7),
          Math.round((((c >> 2) & 7) * 255) / 7),
          (c & 3) * 85,
        ]
          .map((x) => x.toString(16).padStart(2, "0"))
          .join("");
    }
    if (f === 0) paint.cells = cells;
    else paint.cels[Math.round((f / count) * 10000)] = cells;
  }
  return p;
}
export async function perform(s, seconds, useMic, job = {}) {
  if (s.pure && !useMic) throw Error("Pure mode requires the board mic");
  let child,
    failed = false;
  const launch = job.audio && s.song ? await player(s.song) : null;
  if (s.song && useMic) throw Error("Use track timing with mic false");
  if (s.song) seconds = Math.min(seconds, s.song.bands.length / 20);
  const replyHook = job.measure;
  const draw = renderer(s),
    clock = new Clock(s);
  const { id } = await request(
    useMic ? "music" : "start",
    Buffer.from([useMic ? 2 : 1]),
  );
  let sound,
    last = 0,
    updates = 0,
    peak = 0,
    frames = 0,
    stopped,
    blank = 0,
    lag = 0;
  try {
    const start = performance.now();
    let before = start,
      due = start;
    while (!job.stop && performance.now() - start < seconds * 1000) {
      const now = performance.now(),
        dt = (now - before) / 1000;
      before = now;
      if (failed) throw Error("Local song playback failed");
      if (launch && !child && frames === 1) {
        child = launch();
        child.on("error", () => (failed = true));
        child.on("exit", (code) => {
          if (code) failed = true;
        });
      }
      let frame = draw(
        s.song
          ? Math.max(0, (now - start + s.offsetMs) / 1000)
          : s.pure
            ? 0
            : clock.step(dt, sound),
        sound,
      );
      if (job.listener) frame = job.listener.frame(sound, frames, frame, job);
      if (replyHook) replyHook(sound, frame, now - start);
      if (!frame.some(Boolean)) blank++;
      const reply = await request("frame", frame, id);
      frames++;
      if (reply.sound && reply.sound.seq > last) {
        sound = reply.sound;
        last = sound.seq;
        updates++;
        peak = Math.max(peak, sound.rms);
        lag = 0;
        if (sound.errors >= 3) throw Error("Microphone acquisition stopped");
      } else if (useMic && ++lag > 25)
        throw Error(
          "No microphone feedback. Check the bridge version and Wi-Fi.",
        );
      if ((!useMic && frames >= 5) || sound?.shown)
        job.report?.({
          started: true,
          bands: sound ? [sound.body, sound.mid, sound.air] : undefined,
          rms: sound?.rms,
          frames,
          updates,
          peakRms: peak,
          phaseCorrections: clock.corrections,
          estimatedBpm:
            s.pure || s.song ? null : +(s.bpm * clock.rate).toFixed(2),
          micErrors: sound?.errors,
        });
      const depth = frames - last;
      const delay =
        useMic && last
          ? 51.5 + Math.max(-3, Math.min(4, (depth - 4) * 0.65))
          : 50;
      due = Math.max(due + delay, performance.now() + 8);
      await wait(Math.max(1, due - performance.now()));
    }
  } finally {
    child?.kill();
    stopped = await request("stop", Buffer.alloc(0), id);
  }
  if (
    !stopped.shown ||
    stopped.errors ||
    (useMic && (!updates || stopped.music || stopped.micErrors))
  )
    throw Error("Unconfirmed show. Check diagnostics.");
  return {
    frames,
    played: stopped.played,
    shown: stopped.shown,
    missed: stopped.missed,
    skips: stopped.skips,
    late: stopped.late,
    blank,
    updates,
    peakRms: peak,
    detectedAttacks: sound?.hits,
    phaseCorrections: clock.corrections,
    acceptedPhaseErrorMs: clock.offsets.slice(-24),
    estimatedBpm: s.pure || s.song ? null : +(s.bpm * clock.rate).toFixed(2),
    p95Ms: stopped.wallP95,
    maxMs: stopped.wallMax,
    micErrors: stopped.micErrors,
    flashWrites: 0,
  };
}
export function registerMusic(tool, name) {
  const command = (name, data = {}) =>
    request("show/" + name, Buffer.from(JSON.stringify(data)));
  tool(
    "music_listen",
    "With permission, listen on the board for saved songs. Join the current position and return to reactive lighting between songs. Stop with music_stop.",
    {
      leadMs: z.int().min(-500).max(500).optional(),
      tracks: z
        .array(z.strictObject({ id: name, revision: z.int().positive() }))
        .min(1)
        .max(4),
      seconds: z.int().min(5).max(14400),
    },
    (a) => command("listen", a),
    "device",
  );
  tool(
    "music_start",
    "Start a timed show on the local helper, up to 4 hours. Only enable mic with user permission.",
    {
      id: name,
      revision: z.int().positive(),
      audio: z.boolean().optional(),
      seconds: z.int().min(5).max(14400),
      mic: z.boolean(),
    },
    (a) => command("start", a),
    "device",
  );
  tool(
    "music_status",
    "Check active show and timing, or the previous result.",
    {},
    () => command("status"),
  );
  tool(
    "music_stop",
    "Stop a background show and release the mic and LEDs.",
    {},
    () => command("stop"),
    "device",
  );
  tool(
    "song_import",
    "Download one authorized YouTube Music recording to private audio. Return scene suggestions and strongest band attacks. Optional start and end in seconds focus cueing.",
    {
      url: z.string().max(2048),
      start: z.number().min(0).max(600).optional(),
      end: z.number().min(0).max(600).optional(),
    },
    importSong,
    "draft",
  );
  tool(
    "song_analyze",
    "Analyze a local track in private/audio. Return timestamp cues. No device.",
    {
      file: audioName,
      start: z.number().min(0).max(600).optional(),
      end: z.number().min(0).max(600).optional(),
    },
    async ({ file, start, end }) => {
      return hints(await analyze(file), start, end);
    },
  );
  tool(
    "song_score",
    "Draft or revise a song show. Cues replace the timeline starting at zero. No playback.",
    {
      id: name,
      revision: z.int().positive().optional(),
      file: audioName.optional(),
      cues: z.array(cue).optional(),
      horns: z
        .array(z.tuple([z.number(), z.int(), z.number(), z.number()]))
        .max(3000)
        .optional(),
      colors: options.colors.optional(),
      gains: options.gains.optional(),
      level: options.level.optional(),
      fourZone: options.fourZone,
      offsetMs: options.offsetMs.optional(),
    },
    async ({ id, revision, file, cues, horns, ...edits }) => {
      const prior = revision
        ? (await get(id, revision)).project.music
        : defaults;
      const track = file ? await analyze(file) : prior?.song;
      if (!track) throw Error("Select a track first");
      const s = validate({
        ...prior,
        ...edits,
        song: {
          ...track,
          horns: horns ?? track.horns,
          cues: cues ?? track.cues,
        },
      });
      const p = draft(id, s),
        metrics = inspect(p).metrics;
      if (metrics.blackFrames) throw Error("Raise the base color or level");
      return {
        ...(await save(id, p, revision || 0)),
        seconds: track.bands.length / 20,
        cues: s.song.cues,
        metrics,
      };
    },
    "draft",
  );
  const file = z.string().regex(/^[a-zA-Z0-9_ -]+\.mid(i)?$/i);
  tool(
    "music_guide",
    "Suggest three concrete looks, then ask about rhythm, feel and colors. Read before arranging.",
    {},
    async () => ({
      ideas,
      defaults,
      workflow:
        "Use music_listen with tracks [{id,revision}] and seconds for automatic recognition. For mic only set pure true with empty notes and changes. Adjust gains [low,mid,high]. Use song_import for a YouTube Music link. For files use song_analyze then song_score. With permission use music_start with mic false and audio true to play track on Mac. Use music_status and music_stop. Optional music_midi reads a local clip. music_arrange creates a draft or revises one. Use inspect and music_score. Ask before music_play uses the board mic and physical LEDs. Set mic false for MIDI alone. Preview reverts automatically.",
      timing:
        "Beat zero starts the loop. Changes crossfade in beats. Match a known BPM. Mic follows nearby attacks, not song position. Positive offsetMs advances the lights.",
      notes:
        "[beat, MIDI key, velocity]. Kick 36, snare 38, hat 42. Colors are base, moving ribbon, accents.",
    }),
  );
  tool(
    "music_midi",
    "Analyze a constant-tempo .mid in private/midi. No hardware.",
    { file },
    async ({ file }) => {
      const s = validate(await clip(file));
      return {
        bpm: s.bpm,
        beats: s.beats,
        count: s.notes.length,
        keys: [...new Set(s.notes.map((n) => n[1]))],
        first: s.notes.slice(0, 12),
      };
    },
  );
  tool(
    "music_score",
    "Read music controls for a specific revision.",
    { id: name, revision: z.int().positive().optional() },
    async ({ id, revision }) => {
      const r = await get(id, revision);
      if (!r.project.music) throw Error("Expected a music score");
      const { song, ...rest } = validate(r.project.music);
      return {
        revision: r.revision,
        ...rest,
        track: song && {
          file: song.file,
          cues: song.cues,
          seconds: song.bands.length / 20,
        },
      };
    },
  );
  tool(
    "music_arrange",
    "Create a score, or revise with current revision. A new MIDI file replaces notes and tempo. Rebuilds the Studio preview layer. No device changes.",
    {
      id: name,
      revision: z.int().positive().optional(),
      file: file.optional(),
      ...z.object(options).omit({ song: true }).partial().shape,
    },
    async ({ id, revision, file, ...edits }) => {
      const prior = revision
        ? (await get(id, revision)).project.music
        : defaults;
      if (!prior) throw Error("Choose a new music project ID");
      const s = validate({
        ...prior,
        ...(file ? await clip(file) : {}),
        ...edits,
      });
      const p = draft(id, s),
        m = inspect(p).metrics;
      if (m.blackFrames)
        throw Error(
          "Black frames found. Raise the level or choose brighter colors.",
        );
      return {
        ...(await save(id, p, revision || 0)),
        beats: s.beats,
        bpm: s.bpm,
        notes: s.notes.length,
        metrics: m,
      };
    },
    "draft",
  );
  tool(
    "music_play",
    "Temporary real light show. mic true activates the LEDC sound sensor. No audio recording or flash writes. Returns to playback when finished.",
    {
      id: name,
      revision: z.int().positive(),
      seconds: z.number().min(3).max(30),
      mic: z.boolean(),
    },
    async ({ id, revision, seconds, mic }) => {
      const { project } = await get(id, revision);
      if (!project.music) throw Error("Expected a music score");
      return perform(validate(project.music), seconds, mic);
    },
    "device",
  );
}
