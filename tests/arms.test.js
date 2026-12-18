import test from "node:test";
import assert from "node:assert/strict";
import { arms, lengths } from "../agent/arms.js";
test("live extension preserves all 25 race spine samples and separates four arms", () => {
  const src = Buffer.alloc(533, 123);
  const strips = lengths.map((_, j) =>
    Buffer.from(Array.from({ length: 26 }, (_, i) => 26 * j + i)),
  );
  const f = arms(src, strips);
  for (let i = 0; i < 25; i++)
    for (let y = 0; y < 13; y++)
      assert.equal(f[y * 41 + Math.round((i * 38) / 24)], 123);
  for (const [i, x] of [7, 9, 12, 15, 18, 20, 23, 26].entries())
    for (let y = 0; y < 13; y++) assert.equal(f[y * 41 + x], 13 * i + y);
  assert.equal(f[83], 0x4c);
  assert(src.every((v) => v === 123));
});
test("raw mapping has 224 separately selectable pixels", () => {
  let k = 0;
  const strips = lengths.map((n) =>
    Buffer.from(Array.from({ length: n }, () => ++k)),
  );
  const f = arms(Buffer.alloc(533), strips, true);
  assert.equal(f[83], 0x4d);
  assert.equal(k, 224);
  for (let j = 0; j < 4; j++)
    assert.deepEqual(
      f.subarray(123 + 60 * j, 123 + 60 * j + lengths[j]),
      strips[j],
    );
  assert.throws(() => arms(Buffer.alloc(533), strips));
});
import { layer, project, render } from "../web/engine.js";
import { packFrame, packLoop } from "../web/project.js";
import { index } from "../web/arm-zones.js";
test("Studio and saved loops route all four sides in physical order", () => {
  const p = project("sides");
  p.level = 100;
  const colors = ["#ff0000", "#00ff00", "#0000ff", "#ffffff"];
  p.layers = ["Wall right", "Wall left", "Room right", "Room left"].map(
    (zone, i) =>
      layer("Solid", { zone, colors: [colors[i], colors[i]], fade: 0 }),
  );
  const f = packFrame(p, 0);
  assert.deepEqual(f, packLoop(p).slice(8, 541));
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 26; i++)
      assert.equal(f[index(j, i)], [224, 28, 3, 255][j]);
  assert.equal(f[83], 76);
  assert.notDeepEqual(render(p, 0), render(p, 0, true));
});
