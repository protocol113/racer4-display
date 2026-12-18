import { listener } from "../agent/listen.js";
// One show per local helper, shared by MCP clients. No microphone on startup.
import { get } from "../agent/library.js";
import { perform, validate, renderer } from "../agent/music.js";
import { z } from "zod";
let active = null,
  last = null;
const score = {
  id: z.string().regex(/^[a-z][a-z0-9-]{0,47}$/),
  revision: z.int().positive(),
};
const start = z.strictObject({
  ...score,
  mic: z.boolean(),
  audio: z.boolean().optional(),
  seconds: z.int().min(5).max(14400),
});
export async function show(action, args) {
  if (action === "status") return active?.state ?? last ?? { running: false };
  if (action === "stop") {
    if (!active) return last ?? { running: false };
    const job = active;
    job.stop = true;
    await job.done;
    return job.state;
  }
  const listen = action === "listen";
  if (!listen && action !== "start") throw Error("Unknown show command");
  const cfg = listen
    ? z
        .strictObject({
          tracks: z.array(z.strictObject(score)).min(1).max(4),
          leadMs: z.int().min(-500).max(500).default(124),
          seconds: start.shape.seconds,
        })
        .parse(args)
    : start.parse(args);
  let music, scores;
  if (listen) {
    cfg.mic = true;
    scores = await Promise.all(
      cfg.tracks.map(async (t) => {
        const s = validate((await get(t.id, t.revision)).project.music);
        if (!s.song) throw Error("Select saved song scores");
        return s;
      }),
    );
    if (new Set(scores.map((s) => s.song.hash)).size !== scores.length)
      throw Error("Choose one revision per recording");
    music = validate({ pure: true });
  } else {
    const { project } = await get(cfg.id, cfg.revision);
    if (!project.music) throw Error("Choose a music score");
    music = validate(project.music);
  }
  if (active) throw Error("Stop the current show first");
  if (cfg.audio && !music.song) throw Error("Select a song score");
  const job = (active = {
    audio: cfg.audio,
    state: { ...cfg, running: true, started: false },
  });
  let ready;
  const started = new Promise((resolve) => (ready = resolve));
  job.report = (data) => {
    Object.assign(job.state, data);
    if (data.started) ready();
  };
  job.done = (async () => {
    if (listen) job.listener = await listener(scores, renderer, cfg.leadMs);
    try {
      if (!job.stop) return await perform(music, cfg.seconds, cfg.mic, job);
    } finally {
      await job.listener?.close();
    }
  })()
    .then(
      (result) => Object.assign(job.state, result),
      (error) => (job.state.error = error.message),
    )
    .finally(() => {
      job.state.running = false;
      if (job.state.recognition) job.state.recognition.state = "stopped";
      last = job.state;
      active = null;
      ready();
    });
  await started;
  if (job.state.error) throw Error(job.state.error);
  return job.state;
}
