import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdir, mkdtemp, link, rm, access } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { analyze } from "./concert.js";
const run = promisify(execFile);
export function videoId(input) {
  const url = new URL(input);
  if (url.protocol !== "https:" || url.username || url.password || url.port)
    throw Error("Expected HTTPS YouTube link");
  const id =
    url.hostname === "youtu.be"
      ? url.pathname.slice(1)
      : [
            "youtube.com",
            "www.youtube.com",
            "music.youtube.com",
            "m.youtube.com",
          ].includes(url.hostname) && url.pathname === "/watch"
        ? url.searchParams.get("v")
        : "";
  if (!/^[\w-]{11}$/.test(id || ""))
    throw Error("Paste a single YouTube Music or YouTube track");
  return id;
}
export function hints(song, start = 0, end = 600) {
  const { bands } = song,
    events = [];
  for (
    let i = Math.max(3, Math.ceil(start * 20));
    i < Math.min(end * 20, bands.length);
    i++
  ) {
    const change = bands[i].map((v, k) => v - bands[i - 3][k]),
      peak = Math.max(...change);
    if (peak < 35) continue;
    const event = {
      at: i / 20,
      band: ["bass", "mid", "high"][change.indexOf(peak)],
      rise: peak,
    };
    if (events.length && event.at - events.at(-1).at < 0.25) {
      if (peak > events.at(-1).rise) events.pop();
      else continue;
    }
    events.push(event);
  }
  return {
    seconds: bands.length / 20,
    cues: song.cues.filter((c) => c.at >= start && c.at < end),
    accents: events
      .sort((a, b) => b.rise - a.rise)
      .slice(0, 48)
      .sort((a, b) => a.at - b.at),
  };
}
export async function importSong({ url, start, end }) {
  const id = videoId(url),
    root =
      process.env.R4_AUDIO ||
      fileURLToPath(new URL("../private/audio/", import.meta.url));
  await mkdir(root, { recursive: true, mode: 0o700 });
  const file = "yt-" + id + ".wav",
    path = join(root, file);
  let cached = true;
  try {
    await access(path);
  } catch {
    cached = false;
    const dir = await mkdtemp(join(root, ".fetch-"));
    try {
      const local = fileURLToPath(
        new URL("../private/song-tools/bin/yt-dlp", import.meta.url),
      );
      const bin = await access(local).then(
        () => local,
        () => "yt-dlp",
      );
      await run(
        bin,
        [
          "--ignore-config",
          "--no-playlist",
          "--no-progress",
          "--no-cache-dir",
          "--js-runtimes",
          "node",
          "--match-filter",
          "!is_live & duration <= 600",
          "--max-filesize",
          "145M",
          "--socket-timeout",
          "12",
          "--retries",
          "1",
          "-f",
          "bestaudio/best",
          "-x",
          "--audio-format",
          "wav",
          "--postprocessor-args",
          "ExtractAudio+ffmpeg_o:-ac 1 -ar 48000",
          "-o",
          join(dir, "audio.%(ext)s"),
          "https://www.youtube.com/watch?v=" + id,
        ],
        { timeout: 150000 },
      );
      await link(join(dir, "audio.wav"), path);
    } catch (e) {
      if (e.code !== "EEXIST")
        throw Error(
          "Could not import track. Check public availability, 10 minute limit, yt-dlp, JS runtime and FFmpeg.",
        );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
  const track = await analyze(file);
  return {
    file,
    cached,
    ...hints(track, start, end),
    next: "Use song_score with file and a fresh id. Refine cues by timestamp. No playback or listening was started.",
  };
}
