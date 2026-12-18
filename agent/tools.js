import { z } from "zod";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { list, get, save, folder, history } from "./library.js";
import { guide, bake } from "./script.js";
import { request, preview } from "./controller.js";
import { inspect } from "./inspect.js";
import {
  layer,
  project,
  effects,
  palettes,
  zones,
  modes,
  props,
  encode,
} from "../web/engine.js";
import { packLoop } from "../web/project.js";
const name = z.string().regex(/^[a-z][a-z0-9-]{0,47}$/),
  num = z.number(),
  index = z.int().min(0).max(23),
  ref = { id: name, revision: z.int().positive().optional() },
  edit = { id: name, revision: z.int().positive() },
  color = z.string().regex(/^#[0-9a-fA-F]{6}$/);
const settings = {
  name: z.string().max(100),
  level: num.min(0).max(100),
  seconds: num.min(1).max(12),
  fps: z.literal([10, 15, 20, 25, 30]),
};
const options = z
  .strictObject({
    type: z.enum(effects),
    name: z.string().max(80),
    colors: z.array(color).min(1).max(8),
    palette: z.enum(Object.keys(palettes)),
    zone: z.enum(zones),
    blend: z.enum(modes),
    opacity: num.min(0).max(100),
    cycles: num.min(-60).max(60),
    width: num.min(0).max(500),
    gain: num.min(0).max(500),
    scale: num.min(0).max(1000),
    spin: num,
    phase: num,
    offset: num,
    hue: num,
    start: num.min(0).max(100),
    end: num.min(0).max(100),
    fade: num.min(0).max(50),
    hidden: z.boolean(),
    mirror: z.boolean(),
    ping: z.boolean(),
    reverse: z.boolean(),
    solo: z.boolean(),
    ease: z.enum(["Smooth", "Linear", "Hold"]),
  })
  .partial();
function style({ palette, ...o }) {
  return palette ? { ...o, colors: palettes[palette] } : o;
}
function at(p, i) {
  if (!p.layers[i]) throw Error("Layer does not exist");
  return p.layers[i];
}
const revision = async (a, fn) => {
  const { project: p } = await get(a.id, a.revision);
  await fn(p);
  return save(a.id, p, a.revision);
};
export const tools = {};
function tool(key, description, schema, run, kind = "read") {
  tools[key] = { description, schema: z.strictObject(schema), run, kind };
}
import { registerMusic } from "./music.js";
registerMusic(tool, name);
tool(
  "catalog",
  "Start here. Get effects, controls, map, scripting guide and limits.",
  {},
  async () => ({
    music:
      "Use music_guide, song_import, song_analyze, song_score, music_midi, music_arrange, music_score, inspect, music_play, music_start, music_listen, music_status, music_stop.",
    effects,
    palettes,
    zones,
    modes,
    keyframes: props,
    defaults: layer("Comets"),
    order:
      "Top layer is index 0. Layer trims in percent, key times 0..1 within trim. Script and custom paint share the 41x13 map.",
    workflow:
      "Read status and list. Create or edit a revision, inspect, preview temporarily, then deploy only when requested. Send & play replaces one ESP32 loop. No need to use LEDC flash.",
    guide,
  }),
);
tool(
  "projects",
  "List IDs and current revisions shared with Studio.",
  {},
  list,
);
tool(
  "history",
  "List previous revision numbers, newest first.",
  { id: name },
  (a) => history(a.id),
);
tool(
  "read",
  "Read editable layers and script sources. Heavy pixels and media omitted by default.",
  { ...ref, full: z.boolean().optional() },
  async (a) => {
    const r = await get(a.id, a.revision);
    if (!a.full)
      for (const l of r.project.layers)
        for (const k of ["src", "cells", "cels", "audio"])
          if (l[k]) {
            l[k + "Count"] = Object.keys(l[k]).length;
            delete l[k];
          }
    return r;
  },
);
tool(
  "create",
  "Create a named Studio draft. First layer is topmost. No hardware change.",
  {
    id: name,
    ...z.object(settings).partial().shape,
    layers: z.array(options).min(1).max(24).optional(),
  },
  async ({ id, layers, ...args }) => {
    const p = { ...project(id), ...args };
    if (layers)
      p.layers = layers.map((o) => layer(o.type || "Solid", style(o)));
    return save(id, p);
  },
  "draft",
);
tool(
  "fork",
  "Make a separate variation from a saved revision.",
  { ...ref, to: name },
  async (a) =>
    save(a.to, { ...(await get(a.id, a.revision)).project, name: a.to }),
  "draft",
);
tool(
  "restore",
  "Copy an old revision forward without deleting later work.",
  { ...edit, from: z.int().positive() },
  async (a) => save(a.id, (await get(a.id, a.from)).project, a.revision),
  "draft",
);
tool(
  "timing",
  "Change project name, brightness, duration or rate. Script cels stretch to fit.",
  { ...edit, ...z.object(settings).partial().shape },
  (a) =>
    revision(a, (p) => {
      const { id, revision, ...changes } = a;
      Object.assign(p, changes);
    }),
  "draft",
);
tool(
  "layer",
  "Add, edit, remove, duplicate or move a layer. Zero-based indexes. Editing keeps unspecified values.",
  {
    ...edit,
    op: z.enum(["add", "edit", "remove", "duplicate", "move"]),
    index,
    to: index.optional(),
    values: options.optional(),
  },
  (a) =>
    revision(a, (p) => {
      const v = style(a.values || {}),
        i = a.index,
        L = p.layers;
      if (a.op === "add") {
        if (i > L.length) throw Error("Index beyond end");
        L.splice(i, 0, layer(v.type || "Solid", v));
        return;
      }
      const l = at(p, i);
      if (a.op === "edit") Object.assign(l, v);
      if (a.op === "remove") L.splice(i, 1);
      if (a.op === "duplicate") L.splice(i, 0, { ...structuredClone(l), ...v });
      if (a.op === "move") {
        at(p, a.to);
        L.splice(a.to, 0, L.splice(i, 1)[0]);
      }
    }),
  "draft",
);
tool(
  "keyframes",
  "Set a parameter curve with [time,value] pairs. Time 0..1 inside layer. Empty array clears curve.",
  {
    ...edit,
    index,
    property: z.enum(props),
    points: z
      .array(z.tuple([num.min(0).max(1), num.min(-10000).max(10000)]))
      .max(256),
  },
  (a) =>
    revision(a, (p) => {
      if (a.points.some(([t], i) => i && t <= a.points[i - 1][0]))
        throw Error("Key times must increase");
      at(p, a.index).keys[a.property] = a.points;
    }),
  "draft",
);
tool(
  "script",
  "Bake isolated JavaScript into an editable Paint layer. Omit index to add on top. Supply index to revise an existing script, including parameter-only edits. Call catalog for API.",
  {
    ...edit,
    index: index.optional(),
    source: z.string().max(24000).optional(),
    params: z.record(z.string(), z.json()).optional(),
    seed: z.int().optional(),
    name: z.string().optional(),
  },
  (a) =>
    revision(a, async (p) => {
      const old = a.index === undefined ? null : at(p, a.index);
      if (old && !old.script)
        throw Error("Choose a script layer or omit index to add");
      const l = await bake(
        p,
        a.source ?? old?.script.source,
        { ...old?.script.params, ...a.params },
        a.seed ?? old?.script.seed ?? 1,
      );
      if (old)
        Object.assign(old, {
          cells: l.cells,
          cels: l.cels,
          script: l.script,
          name: a.name ?? old.name,
        });
      else p.layers.unshift({ ...l, name: a.name || "Script" });
    }),
  "draft",
);
tool(
  "inspect",
  "Render six frames and measure blackout frames, brightness, motion and loop seam after RGB332 quantization. No device writes.",
  ref,
  async (a) => {
    const { project, revision } = await get(a.id, a.revision),
      { metrics, png } = inspect(project);
    const file = join(folder(a.id), revision + ".png");
    await writeFile(file, png);
    return { file, revision, ...metrics };
  },
);
tool(
  "export",
  "Save an editable Studio project or verified GIF locally.",
  { ...ref, format: z.enum(["project", "gif"]) },
  async (a) => {
    const { project, revision } = await get(a.id, a.revision);
    const file = join(
      folder(a.id),
      revision + (a.format === "gif" ? ".gif" : ".r4.json"),
    );
    const data =
      a.format === "gif"
        ? encode(project).gif
        : Buffer.from(JSON.stringify(project));
    await writeFile(file, data);
    return { file, bytes: data.length };
  },
);
tool(
  "status",
  "Read paired controller state, occupied slots, playback and brightness.",
  {},
  async () => {
    const s = await request("status");
    return {
      ...s,
      brightnessPercent: Math.round((s.brightness * 100) / 255),
      occupied: Array.from({ length: 32 }, (_, i) => i).filter(
        (i) => s.slots & (1 << i),
      ),
    };
  },
);
tool("diagnostics", "Read live stream sequence numbers and errors.", {}, () =>
  request("stats"),
);
tool(
  "preview",
  "Temporarily show a draft on the physical LEDs via RAM. Returns to prior playback automatically.",
  { ...ref, seconds: num.min(1).max(30).default(5) },
  async (a) =>
    preview(packLoop((await get(a.id, a.revision)).project), a.seconds),
  "device",
);
tool(
  "deploy",
  "Save and play this exact revision on the ESP32. Replaces the last Studio loop and preserves LEDC GIF slots.",
  edit,
  async (a) => request("loop", packLoop((await get(a.id, a.revision)).project)),
  "device",
);
tool(
  "playback",
  "Control lights. Brightness percent 0..100, play uses an occupied GIF slot. Playlist restarts saved order. Replay recalls ESP32 loop.",
  {
    action: z.enum([
      "on",
      "off",
      "brightness",
      "play",
      "playlist",
      "next",
      "replay",
      "resume",
    ]),
    percent: num.min(0).max(100).optional(),
    slot: z.int().min(0).max(31).optional(),
  },
  async (a) => {
    if (["playlist", "replay"].includes(a.action))
      return request(
        a.action === "playlist" ? "cycle" : "replay",
        Buffer.alloc(0),
      );
    if (
      (a.action === "brightness" && a.percent === undefined) ||
      (a.action === "play" && a.slot === undefined)
    )
      throw Error("Specify percent or slot");
    return request(
      "control",
      JSON.stringify({
        cmd: a.action,
        value: Math.round((a.percent * 255) / 100),
        slot: a.slot,
      }),
    );
  },
  "device",
);
export async function call(key, args = {}) {
  if (!Object.hasOwn(tools, key)) throw Error("Unknown tool");
  const t = tools[key];
  return t.run(t.schema.parse(args));
}
