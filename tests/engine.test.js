import { test } from "node:test";
import assert from "node:assert/strict";
import {
  effects,
  project,
  layer,
  render,
  encode,
  value,
} from "../web/engine.js";
import { GifReader } from "omggif";
import { mkdir, writeFile } from "node:fs/promises";
test("render and validate all procedural loops", async () => {
  if (process.env.EXAMPLES)
    await mkdir("web/build/examples", { recursive: true });
  for (const name of [...effects, "Ion drift", "Long"]) {
    const p = project();
    if (name === "Long") {
      p.seconds = 12;
      p.fps = 30;
    } else if (name !== "Ion drift") p.layers = [layer(name)];
    const { gif, n } = encode(p);
    assert(gif.length <= 65535);
    const g = new GifReader(gif);
    assert.equal(g.width, 42);
    assert.equal(g.height, 13);
    assert.equal(g.numFrames(), n);
    let duration = 0;
    for (let i = 0; i < n; i++) {
      const info = g.frameInfo(i);
      duration += info.delay;
      assert.equal(info.disposal, 1);
    }
    assert.equal(duration, p.seconds * 100);
    if (process.env.EXAMPLES)
      await writeFile(
        "web/build/examples/" + name.replace(" ", "") + ".gif",
        gif,
      );
  }
});
test("zone isolation, fades, solo, keyframe ranges and spare column", () => {
  const p = project(),
    l = layer("Solid", {
      zone: "Arm A",
      colors: ["#ff0000"],
      start: 25,
      end: 75,
      fade: 10,
    });
  p.layers = [l];
  assert.equal(render(p, 0.5)[39 * 4], 255);
  assert.equal(render(p, 0.5)[40 * 4], 0);
  assert.equal(render(p, 0.5)[41 * 4], 0);
  assert.equal(render(p, 0.25)[39 * 4], 0);
  assert.equal(render(p, 0.75)[39 * 4], 0);
  l.keys.opacity = [
    [0, 0],
    [1, 100],
  ];
  assert.equal(value(l, "opacity", 0.5), 50);
  l.ease = "Hold";
  assert.equal(value(l, "opacity", 0.5), 0);
  p.layers.unshift(layer("Solid", { solo: true, colors: ["#00ff00"] }));
  assert.equal(render(p, 0.5)[39 * 4 + 1], 255);
});
test("drawings hold until the next cel and follow layer trims", () => {
  const p = project();
  p.level = 100;
  p.layers = [
    layer("Paint", {
      start: 25,
      end: 75,
      cells: { 0: "#ff0000" },
      cels: { 5000: { 0: "#00ff00" }, 7500: {} },
    }),
  ];
  const pixel = (t) => Array.from(render(p, t).slice(0, 3));
  assert.deepEqual(pixel(0.49), [255, 0, 0]);
  assert.deepEqual(pixel(0.5), [0, 255, 0]);
  assert.deepEqual(pixel(0.65), [0, 0, 0]);
});
