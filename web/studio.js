import { validate, packLoop } from "./project.js";
import {
  paintAt,
  layer,
  project,
  render,
  frames,
  value,
  props,
  modes,
  zones,
  effects,
  palettes,
  clamp,
} from "./engine.js";
import { decode } from "./patterns.js";
import { USB, select } from "./usb.js";
const $ = (id) => document.getElementById(id),
  on = (id, fn) => ($(id).onclick = fn),
  esc = (s) =>
    String(s)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll('"', "&quot;");
const opts = (a, v) =>
  a
    .map(
      (x) =>
        "<option " + (x === v ? "selected" : "") + ">" + esc(x) + "</option>",
    )
    .join("");
const cache = "racer4.studio.1",
  stringify = JSON.stringify;
let p = project(),
  sel = 2,
  t = 0,
  playing = !matchMedia("(prefers-reduced-motion: reduce)").matches,
  history = [],
  future = [],
  last,
  tab = "Effects",
  toastTimer,
  dirty = true,
  stage = [],
  grid = $("grid"),
  ctx = grid.getContext("2d"),
  lastFrame = -1,
  stroke = false,
  soloTime = 0;
const current = () => p.layers[sel],
  count = () => frames(p),
  local = () =>
    clamp((t * 100 - current().start) / (current().end - current().start));
const sceneDefs = [
  ["Ion drift", project().layers],
  [
    "Nitro sunset",
    [
      layer("Scanner", {
        width: 26,
        blend: "Add",
        colors: palettes.Afterburner,
      }),
      layer("Fire", { colors: palettes.Afterburner }),
    ],
  ],
  [
    "Ghost signal",
    [
      layer("Radar", { zone: "Arms", colors: palettes.Toxic }),
      layer("Rain", { colors: palettes.Toxic, scale: 120 }),
      layer("Solid", { colors: ["#061919"] }),
    ],
  ],
  [
    "Deep space",
    [
      layer("Sparkle", { blend: "Add", width: 74, colors: palettes.Moonlight }),
      layer("Vortex", { scale: 150, colors: palettes.Ultraviolet }),
    ],
  ],
  [
    "Victory lap",
    [
      layer("Chevron", { zone: "Arms", cycles: 3, width: 80 }),
      layer("Prism", { colors: palettes.Spectrum, scale: 70 }),
    ],
  ],
  [
    "Cold fusion",
    [
      layer("Ripple", {
        mirror: true,
        blend: "Screen",
        colors: palettes.Glacier,
      }),
      layer("Aurora", { width: 93, colors: palettes.Glacier }),
    ],
  ],
  [
    "Redline",
    [
      layer("Comets", {
        zone: "Arms",
        cycles: 3,
        colors: palettes["Signal red"],
      }),
      layer("Scanner", {
        width: 55,
        colors: palettes["Signal red"],
        keys: {
          width: [
            [0, 15],
            [0.5, 90],
            [1, 15],
          ],
        },
      }),
    ],
  ],
  [
    "Candy wire",
    [
      layer("Helix", {
        width: 80,
        blend: "Screen",
        colors: palettes.Ultraviolet,
      }),
      layer("Wave", { colors: palettes.Glacier }),
    ],
  ],
];
function notify(s) {
  clearTimeout(toastTimer);
  $("toast").textContent = s;
  toastTimer = setTimeout(() => ($("toast").textContent = ""), 3300);
}
try {
  const saved = localStorage.getItem(cache);
  if (saved) {
    p = validate(JSON.parse(saved));
    sel = p.layers.length - 1;
  }
} catch {
  notify("Could not open the previous session");
}
function save() {
  const next = stringify(p);
  if (last && next !== last) {
    history.push(last);
    if (history.length > 40) history.shift();
    future = [];
  }
  last = next;
  store();
}

function store() {
  try {
    localStorage.setItem(cache, last);
    $("saved").textContent = "Saved locally";
  } catch {
    $("saved").textContent = "Save a file";
    notify("Storage full. Save a project file.");
  }
  $("undo").disabled = !history.length;
  $("redo").disabled = !future.length;
}
function move(a, b) {
  if (!a.length) return;
  b.push(last);
  last = a.pop();
  p = JSON.parse(last);
  sel = Math.min(p.layers.length - 1, sel);
  store();
  refresh();
}
on("undo", () => move(history, future));
on("redo", () => move(future, history));
function change(fn) {
  fn();
  save();
  refresh();
}
function add(l) {
  if (p.layers.length >= 24) return notify("24 layers per project");
  change(() => {
    p.layers.unshift(l);
    sel = 0;
    t = 0;
  });
}
function pause() {
  playing = false;
  $("play").textContent = "Play";
}
function seek(x) {
  pause();
  t = clamp(x, 0, 1 - 1 / count());
  dirty = true;
  updateFields();
}
on("play", () => {
  playing = !playing;
  $("play").textContent = playing ? "Pause" : "Play";
});
on("first", () => seek(0));
on("step", () =>
  seek(((Math.floor(t * count() + 1e-8) + 1) % count()) / count()),
);
$("fps").innerHTML = [10, 15, 20, 25, 30]
  .map((v) => '<option value="' + v + '">' + v + " fps</option>")
  .join("");
$("fps").onchange = (e) => change(() => (p.fps = +e.target.value));
$("duration").onchange = (e) =>
  change(
    () => (p.seconds = clamp(Math.round(+e.target.value * 10) / 10, 1, 12)),
  );
$("master").oninput = (e) => {
  p.level = +e.target.value;
  $("pct").textContent = p.level + "%";
  dirty = true;
};
$("master").onchange = () => save();
$("title").onchange = (e) =>
  change(() => (p.name = e.target.value.trim() || "Untitled"));
// Reuse the flight model's arm coordinates and LED addresses on the reverse face.
function underside(svg) {
  const arms = [...svg.querySelectorAll('[id^="arm-"]')];
  const props = svg.querySelector("#propellers");
  const belly = document.createElementNS(svg.namespaceURI, "g");
  belly.setAttribute("transform", "scale(-1 1)");
  svg.replaceChildren(svg.querySelector("defs"), belly);
  belly.append(props, ...arms);
  props.setAttribute("transform", "translate(0 39)");
  for (const arm of arms) {
    const motor = arm.querySelector("use:last-child");
    const cap = document.createElementNS(svg.namespaceURI, "g");
    cap.setAttribute(
      "transform",
      motor.getAttribute("transform") + " translate(0 18) scale(1 .74)",
    );
    cap.innerHTML =
      '<circle r="32" fill="url(#rim)"/><circle r="29" fill="url(#carbon)" stroke="#505960"/><circle r="23" fill="url(#weave)"/><circle r="10" fill="#040608" stroke="#626871"/><circle r="5" fill="url(#rim)"/>' +
      [45, 135, 225, 315]
        .map(
          (angle) =>
            '<use href="#bolt" transform="rotate(' +
            angle +
            ') translate(19 0)"/>',
        )
        .join("");
    motor.replaceWith(cap);
  }
  belly.insertAdjacentHTML(
    "beforeend",
    `
 <path d="M-32 -168L0 -141 32 -168 42 -93 61 -40 57 112 42 166 0 181 -42 166 -57 112 -61 -40 -42 -93Z" fill="url(#carbon)" stroke="#12171c" stroke-width="5"/>
`,
  );
  svg.removeAttribute("aria-labelledby");
  svg.setAttribute(
    "aria-label",
    "Underside • shared arm LEDs, estimated orientation",
  );
}
let revision = 0,
  reverse = false;
async function model() {
  const token = ++revision,
    index = $("view").selectedIndex,
    back = index === 2;
  const path = index === 1 ? "Racer4-overhead" : "Racer4";
  const s = await (await fetch("assets/" + path + ".svg")).text();
  if (token !== revision) return;
  const art = new DOMParser().parseFromString(
    s,
    "image/svg+xml",
  ).documentElement;
  if (back) underside(art);
  const host = $("art");
  const spin =
    reverse !== back && !matchMedia("(prefers-reduced-motion: reduce)").matches;
  host.getAnimations().forEach((a) => a.cancel());
  const direction = back ? 1 : -1;
  async function whirl(incoming) {
    const motion = host.animate(
      Array.from({ length: 13 }, (_, i) => {
        const k = i / 12,
          speed = incoming ? 1 - k : k,
          angle = direction * (incoming ? -1 : 1) * speed * speed;
        return {
          transform:
            "perspective(950px) rotateZ(" +
            angle * 180 +
            "deg) rotateY(" +
            angle * 90 +
            "deg) scale(" +
            (1 - 0.35 * speed * speed) +
            ")",
          filter: "blur(" + speed ** 3 * 9 + "px)",
        };
      }),
      { duration: 360, fill: "forwards" },
    );
    await motion.finished.catch(() => {});
    motion.cancel();
  }
  if (spin) await whirl(false);
  if (token !== revision) return;
  reverse = back;
  host.replaceChildren(document.importNode(art, true));
  host.title = back ? "Shared arm samples • estimated underside layout" : "";
  stage = [];
  const dots = host.querySelectorAll("#pixels circle");
  dots.forEach((el, i) => {
    const x = Math.floor(i / 13),
      y = i % 13;
    stage.push([
      el,
      x,
      y,
      Math.round((Math.round((x * 24) / 38) * 38) / 24) !== x,
    ]);
  });
  for (const el of document.querySelectorAll("[data-arm]")) {
    const [x, y] = el.dataset.arm.split(",").map(Number);
    stage.push([el, x, 12 - y, false]);
  }
  for (const [el, x, y] of stage) el.dataset.pixel = x + 42 * y;
  dirty = true;
  if (spin) {
    display(render(p, t));
    await whirl(true);
  }
}
$("view").onchange = model;
$("map").onchange = () => (dirty = true);
function display(data) {
  const race = $("map").selectedIndex === 0;
  for (const [el, x, y, gap] of stage) {
    const j = (x + y * 42) * 4;
    el.setAttribute(
      "fill",
      race && gap
        ? "none"
        : "rgb(" + data[j] + "," + data[j + 1] + "," + data[j + 2] + ")",
    );
  }
  ctx.fillStyle = "#05070a";
  ctx.fillRect(0, 0, 420, 130);
  for (let i = 0; i < 546; i++) {
    const j = i * 4;
    ctx.fillStyle =
      "rgb(" + data[j] + "," + data[j + 1] + "," + data[j + 2] + ")";
    ctx.fillRect((i % 42) * 10, Math.floor(i / 42) * 10, 9, 9);
  }
}
let livePixels;
function tick(now) {
  if (!document.hidden && playing && !$("modal").open)
    t = (t + Math.min(120, now - (soloTime || now)) / 1000 / p.seconds) % 1;
  soloTime = now;
  const f = Math.floor(t * count() + 1e-8);
  if (dirty || f !== lastFrame) {
    display((livePixels = render(p, f / count())));
    dirty = false;
    lastFrame = f;
    $("clock").textContent =
      (f / p.fps).toFixed(2) + " / " + Number(p.seconds).toFixed(2) + " s";
    const r = $("ruler");
    $("needle").style.left = r.offsetLeft + r.clientWidth * t + "px";
    updateFields();
  }
  requestAnimationFrame(tick);
}
function thumbnail(canvas, layers, track = false) {
  let c = canvas.getContext("2d"),
    w = (canvas.width = track ? 100 : 41),
    h = (canvas.height = track ? 5 : 13);
  const o = { layers, level: 100 };
  const img = c.createImageData(w, h);
  for (let a = 0; a < (track ? 20 : 1); a++) {
    let d = render(o, track ? a / 20 : 0.18);
    if (track) {
      for (let x = 0; x < 5; x++)
        for (let y = 0; y < 5; y++) {
          const pos =
            4 *
            (42 * (2 + y * 2) +
              (layers[0].zone.startsWith("Arm")
                ? layers[0].zone === "Arm B"
                  ? 40
                  : 39
                : x * 8 + 3));
          img.data.set(d.subarray(pos, pos + 4), 4 * (a * 5 + x + w * y));
        }
    } else
      for (let y = 0; y < h; y++)
        img.data.set(d.subarray(168 * y, 168 * y + 4 * w), w * y * 4);
  }
  c.putImageData(img, 0, 0);
}
function shelf() {
  document.querySelectorAll("[data-tab]").forEach((b) => {
    b.classList.toggle("selected", b.dataset.tab === tab);
    b.onclick = () => {
      tab = b.dataset.tab;
      shelf();
    };
  });
  const box = $("shelf");
  box.innerHTML = "";
  if (tab === "Effects" || tab === "Scenes") {
    box.innerHTML =
      '<div class="copy">' +
      (tab === "Effects"
        ? "Click to add a layer."
        : "Load a complete look. Undo to return.") +
      '</div><div class="cards"></div>';
    const list =
      tab === "Effects"
        ? effects.map((v, i) => [
            v,
            [
              layer(v, {
                colors:
                  v === "Fire"
                    ? palettes.Afterburner
                    : Object.values(palettes)[i % 8],
              }),
            ],
          ])
        : sceneDefs;
    for (const [name, layers] of list) {
      const el = document.createElement("button");
      el.innerHTML = "<canvas></canvas>" + name;
      thumbnail(el.firstChild, layers);
      el.onclick = () =>
        tab === "Effects"
          ? add(structuredClone(layers[0]))
          : change(() => {
              p = project(name);
              p.layers = structuredClone(layers);
              sel = p.layers.length - 1;
              t = 0;
            });
      box.lastChild.append(el);
    }
  } else {
    box.innerHTML =
      '<button class="wide green" id="import">Import GIF</button><button class="wide" id="letter">+ Scrolling text</button><button class="wide" id="pixel">+ Paint layer</button><button class="wide" id="audio">+ Audio envelope</button><p>Audio maps the first loop of a local track to light intensity. Only the envelope is saved.</p><h3>Original GIFs</h3>';
    on("import", () => pick("image/gif", importGIF));
    on("letter", () =>
      add(layer("Text", { text: "RACER 4", zone: "Spine", blend: "Screen" })),
    );
    on("pixel", newPaint);
    on("audio", () => pick("audio/*", audio));
    for (const name of [
      "Eclipse",
      "Aurora",
      "TwinComets",
      "NeonGrid",
      "Reactor",
      "SolarTide",
      "PrismHelix",
    ]) {
      const b = document.createElement("button");
      b.className = "wide";
      b.textContent = name;
      b.onclick = async () =>
        importGIF(
          new File(
            [await (await fetch("assets/" + name + ".gif")).blob()],
            name + ".gif",
          ),
        );
      box.append(b);
    }
  }
}
const fields = {
  opacity: ["Opacity", 0, 100],
  gain: ["Gain", 0, 200],
  scale: ["Scale", 10, 500],
  width: ["Width", 1, 100],
  phase: ["Phase", 0, 100],
  offset: ["Offset", -100, 100],
  spin: ["Angle", -180, 180],
  hue: ["Palette", 0, 360],
};
function setKey(k, v, remove = false) {
  const l = current(),
    time = +local().toFixed(5);
  let points = (l.keys[k] || []).filter((a) => Math.abs(a[0] - time) > 0.0001);
  if (!remove) points.push([time, v]);
  else l[k] = v;
  l.keys[k] = points.sort((a, b) => a[0] - b[0]);
}
function updateFields() {
  for (const el of document.querySelectorAll(".field")) {
    const k = el.dataset.key,
      l = current(),
      val = Math.round(value(l, k, local()));
    el.querySelector("output").textContent = val;
    if (document.activeElement !== el.querySelector("input"))
      el.querySelector("input").value = val;
    const b = el.querySelector("button"),
      key = l.keys[k]?.some((a) => Math.abs(a[0] - local()) < 0.0001);
    b.textContent = key ? "◆" : "◇";
    b.classList.toggle("key", !!l.keys[k]?.length);
  }
}
function inspect() {
  const l = current(),
    paint = l.type === "Paint",
    media = paint || l.type === "GIF";
  $("paintTools").hidden = !paint;
  $("art").classList.toggle("paintable", paint);
  const root = $("inspector");
  const sliders = media
    ? ["opacity", "gain"]
    : l.type === "Text"
      ? ["opacity", "phase", "scale", "gain", "offset", "hue"]
      : props;
  root.innerHTML =
    '<div class="row"><small>LAYER ' +
    (p.layers.length - sel) +
    " / " +
    l.type.toUpperCase() +
    '</small><div class="flex"></div><button id="copy">Copy</button><button id="del" aria-label="Delete layer">×</button></div><input type="text" aria-label="Layer name" maxlength="36" id="rename" class="wide" value="' +
    esc(l.name) +
    '">' +
    '<div class="row"><select id="zone" aria-label="LED zone">' +
    opts(zones, l.zone) +
    '</select><select id="blend" aria-label="Blend mode">' +
    opts(modes, l.blend) +
    "</select></div>" +
    (paint
      ? '<h3>Frame animation</h3><div class="row"><button id="cel">Copy here</button><button id="blank">Blank</button><button id="removeCel">Remove</button></div><select class="wide" id="jumpCel" aria-label="Go to drawing"><option value="">Jump to drawing…</option>' +
        [0, ...Object.keys(l.cels || {})]
          .map(
            (k) =>
              '<option value="' +
              k +
              '">Frame ' +
              (1 +
                Math.ceil(
                  ((l.start + ((l.end - l.start) * k) / 10000) * count()) /
                    100 -
                    0.019,
                )) +
              "</option>",
          )
          .join("") +
        "</select><p>Move forward and copy or start blank. Each drawing holds until the next.</p>"
      : "") +
    (l.type === "Text"
      ? '<input type="text" aria-label="Scrolling text" id="caption" class="wide" value="' +
        esc(l.text) +
        '" maxlength="60">'
      : "") +
    (media
      ? ""
      : '<h3>Color palette</h3><div class="row"><select id="pal" aria-label="Color palette"><option disabled selected>Choose palette</option>' +
        opts(Object.keys(palettes)) +
        '</select><button id="random">Shuffle</button></div><div class="swatches">' +
        l.colors
          .map(
            (c, i) =>
              '<input type="color" aria-label="Color ' +
              (i + 1) +
              '" value="' +
              c +
              '">',
          )
          .join("") +
        "</div>") +
    "<h3>Animation</h3>" +
    sliders
      .map(
        (k) =>
          '<div class="field" data-key="' +
          k +
          '"><label for="f-' +
          k +
          '">' +
          fields[k][0] +
          '</label><input type="range" id="f-' +
          k +
          '" min="' +
          fields[k][1] +
          '" max="' +
          fields[k][2] +
          '"><output></output><button title="Toggle keyframe" aria-label="Keyframe ' +
          k +
          '">◇</button></div>',
      )
      .join("") +
    (paint
      ? ""
      : '<div class="toggle">' +
        ["reverse", "ping", ...(!media ? ["mirror"] : [])]
          .map(
            (k) =>
              '<label><input type="checkbox" id="' +
              k +
              '" ' +
              (l[k] ? "checked" : "") +
              ">" +
              (k === "ping" ? "Ping-pong" : k) +
              "</label>",
          )
          .join("") +
        "</div>") +
    '<div class="row">' +
    (paint
      ? ""
      : '<label>Cycles <input id="cycles" type="number" min="1" max="16" value="' +
        l.cycles +
        '"></label>') +
    '<label>Fade % <input id="fade" type="number" min="0" max="50" value="' +
    l.fade +
    '"></label></div><hr><div class="row"><small>KEYFRAMES</small><select id="ease">' +
    opts(["Smooth", "Linear", "Hold"], l.ease) +
    '</select></div><div id="keys"></div><p>Pause and tap ◇ to set a key. Move the playhead and adjust the same slider to animate it.</p>';
  on("copy", () => add({ ...structuredClone(l), name: l.name + " copy" }));
  on("del", () =>
    change(() => {
      p.layers.splice(sel, 1);
      if (!p.layers.length) p.layers.push(layer("Paint", { cells: {} }));
      sel = Math.min(sel, p.layers.length - 1);
    }),
  );
  for (const k of [
    "zone",
    "blend",
    "ease",
    "cycles",
    "fade",
    "rename",
    "caption",
    "mirror",
    "reverse",
    "ping",
  ])
    if ($(k))
      $(k).onchange = (e) =>
        change(() => {
          const el = e.target;
          l[k === "rename" ? "name" : k === "caption" ? "text" : k] =
            el.type === "checkbox"
              ? el.checked
              : el.type === "number"
                ? Math.round(clamp(+el.value, +el.min, +el.max))
                : el.value;
        });
  if (!media) {
    $("pal").onchange = (e) =>
      change(() => (l.colors = [...palettes[e.target.value]]));
    on("random", () =>
      change(
        () =>
          (l.colors = l.colors.map(
            () =>
              "#" +
              Math.floor(Math.random() * 16777216)
                .toString(16)
                .padStart(6, "0"),
          )),
      ),
    );
    root.querySelectorAll(".swatches input").forEach((el, i) => {
      el.oninput = () => {
        l.colors[i] = el.value;
        dirty = true;
      };
      el.onchange = () => {
        save();
        tracks();
      };
    });
  }
  for (const row of root.querySelectorAll(".field")) {
    const k = row.dataset.key,
      input = row.querySelector("input");
    input.oninput = () => {
      if (l.keys[k]?.length) {
        pause();
        setKey(k, +input.value);
      } else l[k] = +input.value;
      dirty = true;
    };
    input.onchange = () => {
      save();
      tracks();
      keyList();
    };
    row.querySelector("button").onclick = () => {
      pause();
      setKey(
        k,
        +input.value,
        l.keys[k]?.some((a) => Math.abs(a[0] - local()) < 0.0001),
      );
      save();
      tracks();
      keyList();
      updateFields();
      dirty = true;
    };
  }
  keyList();
  updateFields();
}
function keyList() {
  const l = current();
  $("keys").replaceChildren();
  for (const [k, pts] of Object.entries(l.keys))
    for (const [x, v] of pts) {
      const b = document.createElement("button");
      b.textContent =
        fields[k][0] + " " + v + " · " + (x * 100).toFixed(0) + "%";
      b.onclick = () => seek((l.start + x * (l.end - l.start)) / 100);
      $("keys").append(b);
    }
}
function tracks() {
  const root = $("tracks");
  root.innerHTML =
    '<div id="ruler">' +
    Array.from(
      { length: 9 },
      (_, i) =>
        "<span>" +
        (i % 2 ? "·" : +((i * p.seconds) / 8).toFixed(2) + "s") +
        "</span>",
    ).join("") +
    '</div><div id="needle"></div>';
  function scrub(e) {
    const r = $("ruler").getBoundingClientRect();
    seek((e.clientX - r.left) / r.width);
  }
  $("ruler").onpointerdown = (e) => {
    const el = $("ruler");
    el.setPointerCapture(e.pointerId);
    scrub(e);
    el.onpointermove = scrub;
    el.onlostpointercapture = () => (el.onpointermove = null);
  };
  p.layers.forEach((l, i) => {
    const row = document.createElement("div");
    row.className = "track" + (i === sel ? " active" : "");
    row.innerHTML =
      '<div class="name"><button title="Visibility">' +
      (l.hidden ? "○" : "●") +
      '</button><button title="Solo" style="color:' +
      (l.solo ? "var(--g)" : "#818a97") +
      '">S</button><span>' +
      esc(l.name) +
      '</span><button title="Move up">↑</button><button title="Move down">↓</button></div><div class="lane"><div class="clip"><canvas></canvas><span class="handle left"></span><span class="handle right"></span></div></div>';
    root.append(row);
    const [eye, solo, up, down] = row.querySelectorAll("button");
    eye.onclick = () => change(() => (l.hidden = !l.hidden));
    solo.onclick = () => change(() => (l.solo = !l.solo));
    function reorder(d) {
      change(() => {
        p.layers.splice(i, 1);
        p.layers.splice(i + d, 0, l);
        sel = i + d;
      });
    }
    up.disabled = i === 0;
    down.disabled = i === p.layers.length - 1;
    up.onclick = () => reorder(-1);
    down.onclick = () => reorder(1);
    const lane = row.querySelector(".lane"),
      clip = row.querySelector(".clip");
    const select = () => {
      sel = i;
      document
        .querySelectorAll(".track")
        .forEach((el) => el.classList.toggle("active", el === row));
      inspect();
      bindCels();
    };
    row.querySelector(".name span").onclick = select;
    lane.onpointerdown = (e) => {
      if (e.target === lane) {
        select();
        scrub(e);
      }
    };
    const place = () => {
      clip.style.left = l.start + "%";
      clip.style.width = l.end - l.start + "%";
    };
    place();
    clip.style.opacity = l.hidden ? 0.3 : 1;
    thumbnail(
      clip.querySelector("canvas"),
      [
        {
          ...l,
          start: 0,
          end: 100,
          hidden: false,
          solo: false,
          blend: "Normal",
        },
      ],
      true,
    );
    for (const x of new Set(
      Object.values(l.keys)
        .flat()
        .map((k) => k[0]),
    ))
      clip.insertAdjacentHTML(
        "beforeend",
        '<span class="marker" style="left:' + x * 100 + '%"></span>',
      );
    clip.onpointerdown = (e) => {
      select();
      pause();
      clip.setPointerCapture(e.pointerId);
      const { start, end } = l,
        left = e.target.classList.contains("left"),
        right = e.target.classList.contains("right");
      let dragged = false;
      clip.onpointermove = (m) => {
        const dx = m.clientX - e.clientX;
        if (!dragged && Math.abs(dx) < 3) return;
        dragged = true;
        const d = Math.round((dx / lane.clientWidth) * 100);
        if (left) l.start = clamp(start + d, 0, end - 2);
        else if (right) l.end = clamp(end + d, start + 2, 100);
        else {
          l.start = clamp(start + d, 0, 100 - end + start);
          l.end = l.start + end - start;
        }
        place();
        dirty = true;
      };
      clip.onpointerup = (m) => {
        if (!dragged) scrub(m);
      };
      clip.onlostpointercapture = () => {
        clip.onpointermove = null;
        if (dragged) {
          save();
          tracks();
        }
      };
    };
  });
  dirty = true;
}
function refresh() {
  $("title").value = p.name;
  $("duration").value = p.seconds;
  $("fps").value = p.fps;
  $("master").value = p.level;
  $("pct").textContent = p.level + "%";
  $("play").textContent = playing ? "Pause" : "Play";
  inspect();
  bindCels();
  tracks();
  dirty = true;
}
function bindCels() {
  if ($("cel")) {
    const l = current();
    for (const id of ["cel", "blank", "removeCel"])
      on(id, () => {
        pause();
        const a = paintTime(),
          k = Math.round(a * 10000);
        if (t * 100 < l.start || t * 100 >= l.end)
          return notify("Move inside the paint layer");
        const held = paintAt(l, a);
        if (id === "removeCel") {
          if (held === l.cells)
            return notify("Use Clear for the first drawing");
          return change(
            () =>
              delete l.cels[
                Object.keys(l.cels).find((key) => l.cels[key] === held)
              ],
          );
        }
        if (!k || l.cels?.[k]) return notify("Already a drawing here");
        change(() => {
          l.cels ??= {};
          l.cels[k] = id === "blank" ? {} : { ...held };
        });
      });
    $("jumpCel").onchange = (e) => {
      if (e.target.value !== "")
        seek(
          Math.ceil(
            ((l.start + ((l.end - l.start) * Number(e.target.value)) / 10000) *
              count()) /
              100 -
              0.019,
          ) / count(),
        );
      e.target.value = "";
    };
  }
}
function newPaint() {
  pause();
  add(layer("Paint", { cells: {}, name: "Pixel ink" }));
}
on("draw", newPaint);
function paintTime() {
  const l = current();
  return clamp(
    ((Math.floor(t * count() + 1e-8) * 100) / count() - l.start) /
      (l.end - l.start),
  );
}
on("clear", () => {
  pause();
  change(() => {
    const d = paintAt(current(), paintTime());
    for (const i in d) delete d[i];
  });
});
function strokeAt(e) {
  const l = current();
  if (l.type !== "Paint") return;
  const cells = paintAt(l, paintTime());
  let n;
  if (e.currentTarget === grid) {
    const b = grid.getBoundingClientRect();
    n =
      clamp(Math.floor(((e.clientX - b.left) / b.width) * 42), 0, 40) +
      42 * clamp(Math.floor(((e.clientY - b.top) / b.height) * 13), 0, 12);
  } else {
    const el = document
      .elementFromPoint(e.clientX, e.clientY)
      ?.closest("[data-pixel]");
    if (!el) return;
    n = +el.dataset.pixel;
  }
  const brush = $("brush").value;
  if (brush === "Pick") {
    $("ink").value =
      "#" +
      Array.from(render(p, t).slice(n * 4, n * 4 + 3), (x) =>
        x.toString(16).padStart(2, "0"),
      ).join("");
    return;
  }
  if (brush === "Fill") {
    for (let i = 0; i < 546; i++) if (i % 42 < 41) cells[i] = $("ink").value;
  } else
    for (const i of [
      n,
      ...($("mirrorInk").checked
        ? [(12 - Math.floor(n / 42)) * 42 + (n % 42)]
        : []),
    ]) {
      if (brush === "Erase") delete cells[i];
      else cells[i] = $("ink").value;
    }
  dirty = true;
}
for (const el of [grid, $("art")]) {
  el.onpointerdown = (e) => {
    if (current().type !== "Paint") {
      if (el !== grid) return;
      newPaint();
    }
    pause();
    el.setPointerCapture(e.pointerId);
    stroke = true;
    strokeAt(e);
  };
  el.onpointermove = (e) => {
    if (stroke) strokeAt(e);
  };
  el.onlostpointercapture = () => {
    stroke = false;
    save();
    tracks();
  };
}
function pick(accept, fn) {
  const file = $("file");
  file.value = "";
  file.accept = accept;
  file.onchange = () => {
    if (file.files.length)
      Promise.resolve()
        .then(() => fn(file.files[0]))
        .catch((e) => notify(e.message));
  };
  file.click();
}
async function importGIF(file) {
  if (file.size > 65535)
    throw Error("Choose a 42 × 13 GIF under 65,536 bytes.");
  const bytes = new Uint8Array(await file.arrayBuffer()),
    decoded = decode(bytes);
  const src = btoa(Array.from(bytes, (c) => String.fromCharCode(c)).join(""));
  add(layer("GIF", { src, name: file.name.slice(0, 36) }));
  notify("GIF stretched to the current loop · " + decoded.length + " frames");
}
async function audio(file) {
  if (file.size > 32e6) throw Error("Choose an audio file under 32 MB.");
  const ac = new AudioContext();
  try {
    const buf = await ac.decodeAudioData(await file.arrayBuffer()),
      samples = buf.getChannelData(0);
    const env = Array.from({ length: count() }, (_, i) => {
      let total = 0,
        n = 0;
      for (
        let j = Math.floor((i * buf.sampleRate) / p.fps);
        j < ((i + 1) * buf.sampleRate) / p.fps && j < samples.length;
        j++
      ) {
        total += samples[j] ** 2;
        n++;
      }
      return Math.sqrt(total / Math.max(n, 1));
    });
    const max = Math.max(0.0001, ...env);
    add(
      layer("Equalizer", {
        name: "Audio · " + file.name.slice(0, 20),
        audio: env.map((x) => +(x / max).toFixed(4)),
        blend: "Screen",
      }),
    );
  } finally {
    await ac.close();
  }
}
const modal = $("modal"),
  content = $("content");
function open(html) {
  content.innerHTML = html;
  modal.showModal();
}
on("close", () => modal.close());
function download(data, name, type) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([data], { type }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
function saveFile() {
  download(stringify(p), p.name + ".r4.json", "application/json");
}
async function restore(file) {
  if (file.size > 5e6) throw Error("Project exceeds 5 MB.");
  const loaded = validate(JSON.parse(await file.text()));
  change(() => {
    p = loaded;
    sel = 0;
    t = 0;
  });
  modal.close();
}
on("files", () => {
  open(
    '<h2>Project</h2><p>Your current session is saved in this browser. Save a project file to keep multiple versions.</p><button id="saveFile" class="wide green">Save project file</button><button class="wide" id="loadFile">Open project</button><button class="wide" id="blank">New blank canvas</button><button class="wide" id="default">Reset to Ion drift</button><hr><div class="row"><a href="patterns.html">GIF viewer</a><a href="./">Installer</a></div>',
  );
  on("saveFile", saveFile);
  on("loadFile", () => pick(".json", restore));
  on("blank", () => {
    modal.close();
    change(() => {
      p = project("Untitled");
      p.layers = [layer("Paint", { cells: {} })];
      sel = 0;
      t = 0;
    });
    pause();
  });
  on("default", () => {
    modal.close();
    change(() => {
      p = project();
      sel = 2;
      t = 0;
    });
  });
});
on("help", () =>
  open(
    "<h2>Motion Studio</h2><p>Click an effect to stack it above the existing layers. Scenes replace the stack. Media adds GIFs, scrolling text, painting or an audio envelope.</p><p>Drag clip edges to trim. Drag the middle to move. Click the ruler to scrub. Set a diamond beside a slider, move to another time and adjust the slider for a second key. Click a key in the inspector to jump there.</p><p>Paint on the drone or the map. Columns 0–38 feed the spine, 39 and 40 drive paired arms, and 41 stays black. Race mode samples 25 spine rows. Arm orientation is an estimate.</p><p>Space plays or pauses. Arrow keys step. ⌘/Ctrl Z undoes, Shift Z with the same modifier redoes, and ⌘/Ctrl S saves. Drop a GIF, audio clip or project onto the stage.</p>",
  ),
);
let cached;
function encodeLoop(draft = false) {
  const key = (draft ? "draft" : "full") + stringify(p);
  if (cached?.key === key) return cached.job;
  const worker = new Worker(new URL("./encode-worker.js", import.meta.url), {
    type: "module",
  });
  let deadline;
  const job = new Promise((resolve, reject) => {
    deadline = setTimeout(
      () => reject(Error("GIF encoding timed out. Try a shorter loop.")),
      60000,
    );
    worker.onmessage = ({ data }) =>
      data.error ? reject(Error(data.error)) : resolve(data);
    worker.onerror = () => reject(Error("Could not start GIF encoder"));
    worker.postMessage({ project: p, draft });
  })
    .catch((e) => {
      if (cached?.key === key) cached = null;
      throw e;
    })
    .finally(() => {
      clearTimeout(deadline);
      worker.terminate();
    });
  cached = { key, job };
  return job;
}
let proofTimer;
modal.onclose = () => {
  modal.classList.remove("exporting");
  clearTimeout(proofTimer);

  dirty = true;
};
on("export", () => {
  modal.classList.add("exporting");
  open("<h2>Export for Racer4</h2><p>Encoding and checking the loop…</p>");
  setTimeout(async () => {
    try {
      const { gif, n, colors } = await encodeLoop(),
        fs = decode(gif);
      if (!modal.open) return;

      content.innerHTML =
        '<h2>Export for Racer4</h2><canvas id="proof" width="42" height="13" aria-label="Encoded GIF"></canvas><p id="summary">' +
        n +
        " frames · " +
        colors +
        " colors · " +
        gif.length.toLocaleString() +
        " / 65,535 bytes</p><p>" +
        (n !== count()
          ? "Reduced from " +
            count() +
            " frames to preserve the loop duration within board storage. "
          : "") +
        'The drone preview is playing the decoded export.</p><button id="gif" class="wide green">Save 42 × 13 GIF</button><button id="archive" class="wide">Save editable project</button><hr><p>Optional · Use a community bridge connected by USB. Writes to the first free slot and preserves existing GIFs.</p><button class="wide" id="send">Connect USB and add GIF</button><div id="result" role="status"></div>';
      const proofCtx = $("proof").getContext("2d");
      let i = 0;
      function proof() {
        if (!modal.open) return;
        display(fs[i].rgba);
        proofCtx.putImageData(
          new ImageData(new Uint8ClampedArray(fs[i].rgba), 42, 13),
          0,
          0,
        );
        const delay = fs[i].delay;
        i = (i + 1) % n;
        proofTimer = setTimeout(proof, delay);
      }
      proof();
      on("gif", () => download(gif, p.name + ".gif", "image/gif"));
      on("archive", saveFile);
      on("send", async () => {
        let usb;
        const result = $("result");
        $("send").disabled = true;
        $("close").disabled = true;
        modal.oncancel = (e) => e.preventDefault();
        try {
          usb = new USB(await select());
          await usb.open();
          await usb.api("device");
          await usb.api("control", { cmd: "probe" });
          const s = await usb.api("status");
          const slot = Array.from({ length: 32 }, (_, j) => j).find(
            (j) => !(s.slots & (1 << j)),
          );
          if (!s.extended || slot === undefined)
            throw Error("Check LED connection and free slots.");
          await usb.api(
            "gif",
            gif,
            { "X-Slot": String(slot), "X-Replace": "no" },
            (x) =>
              (result.textContent =
                "Uploading to slot " +
                slot +
                " · " +
                Math.round(x * 100) +
                "%"),
          );
          await usb.api("control", { cmd: "probe" });
          if (!((await usb.api("status")).slots & (1 << slot)))
            throw Error("Slot unconfirmed. Check before retrying.");
          result.textContent = "Verified in slot " + slot;
        } catch (e) {
          result.textContent = e.message;
          $("send").disabled = false;
        } finally {
          await usb?.close().catch(() => {});
          $("close").disabled = false;
          modal.oncancel = null;
        }
      });
    } catch (e) {
      content.textContent = e.message;
    }
  }, 50);
});
window.onkeydown = (e) => {
  if (modal.open || ["INPUT", "SELECT", "TEXTAREA"].includes(e.target.tagName))
    return;
  if (e.ctrlKey || e.metaKey) {
    if (e.key.toLowerCase() === "s") {
      e.preventDefault();
      saveFile();
    }
    if (e.key.toLowerCase() === "z") {
      e.preventDefault();
      $(e.shiftKey ? "redo" : "undo").click();
    }
  } else if (e.code === "Space") {
    e.preventDefault();
    $("play").click();
  } else if (e.key === "ArrowRight") $("step").click();
  else if (e.key === "ArrowLeft") seek(t - 1 / count());
};
window.ondragover = (e) => e.preventDefault();
window.ondrop = async (e) => {
  e.preventDefault();
  if (modal.open) return;
  try {
    const f = e.dataTransfer.files[0];
    if (!f) return;
    if (f.name.endsWith(".json")) await restore(f);
    else if (f.type.startsWith("audio/")) await audio(f);
    else await importGIF(f);
  } catch (err) {
    notify(err.message);
  }
};
window.onresize = () => (dirty = true);
save();
refresh();
shelf();
await model();
requestAnimationFrame(tick);

// The local helper keeps bridge credentials outside the page and project files.
if (
  ["localhost", "127.0.0.1"].includes(location.hostname) ||
  location.search === "?paired"
) {
  const live = $("live");
  let session,
    frameBusy = false,
    statsJob = null,
    liveTimer,
    lastSeen = 0;
  async function push() {
    if (frameBusy || !session || !livePixels) return;
    frameBusy = true;
    try {
      const frame = new Uint8Array(533);
      for (let i = 0; i < 533; i++) {
        const j = 4 * (i + Math.floor(i / 41));
        frame[i] =
          (livePixels[j] & 224) |
          ((livePixels[j + 1] >> 3) & 28) |
          (livePixels[j + 2] >> 6);
      }
      const r = await fetch("/drone/frame", {
        method: "POST",
        body: frame,
        headers: { "X-R4-Studio": "1", "X-Session": session },
      });
      if (!r.ok) throw Error("Stream expired");
      await r.arrayBuffer();
    } catch (e) {
      if (session) endLive();
    } finally {
      frameBusy = false;
    }
  }
  async function endLive() {
    if (!session) return;
    const id = session;
    session = null;
    clearInterval(liveTimer);
    live.disabled = true;
    if (statsJob) await statsJob.catch(() => {});
    try {
      const result = await fetch("/drone/stop", {
        method: "POST",
        headers: { "X-R4-Studio": "1", "X-Session": id },
        keepalive: true,
      });
      await result.text();
    } catch {}
    busy = false;
    live.textContent = "Live preview";
    discover();
  }
  live.onclick = async () => {
    if (session) return endLive();
    if (busy || !online) return;
    busy = true;
    live.disabled =
      replay.disabled =
      archive.disabled =
      send.disabled =
      cycle.disabled =
        true;
    state.textContent = "Connecting…";
    try {
      if (polling) await pollJob;
      session = (await api("start", new Uint8Array([1]))).id;
      if (document.hidden) return endLive();
      live.disabled = false;
      live.textContent = "Stop live";
      state.textContent = "● Streaming · RAM only";
      lastSeen = 0;
      push();
      liveTimer = setInterval(push, 50);
    } catch (e) {
      notify(e.message);
      busy = false;
      discover();
    }
  };
  setInterval(async () => {
    if (!session || statsJob) return;
    statsJob = api("stats");
    const id = session;
    try {
      const d = await statsJob;
      if (id !== session) return;
      if (!d.live) {
        notify("Stream ended");
        return endLive();
      }
      state.textContent =
        d.shown > lastSeen ? "● Live · frame " + d.shown : "Waiting for LEDs…";
      lastSeen = d.shown;
    } catch {
    } finally {
      statsJob = null;
    }
  }, 3000);
  const state = $("droneState"),
    send = $("air"),
    cycle = $("cycle");
  $("wifiBar").hidden = false;
  let busy = false,
    online = false,
    polling = false,
    pollJob = null;
  async function api(action, body) {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      action === "send" ? 420000 : 60000,
    );
    try {
      const response = await fetch("/drone/" + action, {
        signal: controller.signal,
        method: body ? "POST" : "GET",
        headers: {
          "X-R4-Studio": "1",
          ...(body ? { "Content-Type": "image/gif" } : {}),
        },
        body,
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error);
      return result;
    } finally {
      clearTimeout(timeout);
    }
  }
  const info = document.createElement("div");
  info.setAttribute("role", "status");
  info.style.cssText =
    "flex-basis:100%;font-size:12px;color:#d1dce7;line-height:1.5";
  $("wifiBar").append(info);
  const library = document.createElement("button");
  library.textContent = "Agent projects";
  info.before(library);
  library.onclick = async () => {
    try {
      const items = await api("projects");
      open(
        '<h2>Agent projects</h2><p>Share a copy on this Mac or open the latest revision. Undo returns to your previous draft.</p><input id="agentName" placeholder="blue-comet" maxlength="48" aria-label="New project ID"><button id="shareAgent" class="green">Share copy</button><hr><div id="agentItems"></div>',
      );
      $("agentName").value =
        p.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, "-")
          .slice(0, 38) +
        "-" +
        Date.now().toString(36);
      on("shareAgent", async () => {
        try {
          const id = $("agentName").value;
          if (!/^[a-z][a-z0-9-]{0,47}$/.test(id))
            throw Error("Use lowercase letters, numbers and dashes");
          await api("projects/" + id, stringify(p));
          modal.close();
          notify("Shared " + id);
        } catch (e) {
          notify(e.message);
        }
      });
      for (const item of items) {
        const b = document.createElement("button");
        b.className = "wide";
        b.textContent = item.id + " · revision " + item.revision;
        b.onclick = async () => {
          try {
            const d = await api("projects/" + item.id);
            const next = validate(d.project);
            change(() => {
              p = next;
              sel = 0;
              t = 0;
            });
            modal.close();
          } catch (e) {
            notify(e.message);
          }
        };
        $("agentItems").append(b);
      }
    } catch (e) {
      notify(e.message);
    }
  };
  let follow,
    fast = false;
  const archive = document.createElement("button"),
    replay = document.createElement("button");
  archive.textContent = "Save to LEDC (slow)";
  replay.textContent = "Replay saved loop";
  archive.hidden = replay.hidden = true;
  archive.onclick = () => execute("send");
  replay.onclick = () => execute("replay");
  info.before(replay, archive);
  function displayStatus(d) {
    clearTimeout(follow);
    if (d.transfer) {
      live.disabled =
        replay.disabled =
        archive.disabled =
        send.disabled =
        cycle.disabled =
          true;
      state.textContent =
        d.transfer.phase +
        " " +
        (d.transfer.slot ?? "") +
        " · " +
        d.elapsed +
        "s";
      info.textContent =
        "Lights may pause while saving. Playback starts automatically.";
      follow = setTimeout(discover, 2000);
      return;
    }
    info.textContent = "";
    fast = !!d.fast;
    archive.hidden = !fast;
    replay.hidden = !d.savedLoop || d.quick;
    replay.disabled = archive.disabled = !d.brightness;
    online = true;
    state.classList.add("online");
    state.textContent =
      "● Racer4 · " +
      Math.round((d.brightness * 100) / 255) +
      "% · " +
      (d.quick
        ? "Studio loop"
        : (d.cycling ? "Playlist · GIF " : "Repeating GIF ") + d.slot);
    state.title =
      d.host + " • " + d.playlist.length + " in playlist. Click to refresh.";
    live.disabled = !d.brightness;
    send.disabled = busy || !d.brightness;
    send.title = fast
      ? "Replaces the last Studio loop on the ESP32. Up to 122 frames."
      : "Writes this loop to the first free slot and starts it. Existing GIFs are preserved.";
    cycle.disabled = busy || d.cycling;
  }
  async function discover() {
    if (busy || polling || document.hidden) return;
    polling = true;
    try {
      pollJob = api("status");
      const result = await pollJob;
      if (!busy) displayStatus(result);
    } catch (e) {
      live.disabled = true;
      online = false;
      state.classList.remove("online");
      state.textContent = "○ Racer4 offline · Retry";
      state.title = e.message;
      replay.disabled =
        archive.disabled =
        send.disabled =
        cycle.disabled =
          true;
    } finally {
      polling = false;
    }
  }
  async function execute(action) {
    if (busy || !online) return;
    busy = true;
    live.disabled =
      replay.disabled =
      archive.disabled =
      send.disabled =
      cycle.disabled =
        true;
    let timer,
      stage = "Preparing GIF",
      started = Date.now(),
      checking = false;
    const update = () => {
      state.textContent =
        stage + " · " + Math.floor((Date.now() - started) / 1000) + "s";
    };
    try {
      if (polling) await pollJob;
      let body = new Uint8Array();
      if (action === "loop" || action === "replay") {
        stage = action === "loop" ? "Sending loop" : "Starting loop";
        update();
        info.textContent = "Waiting for LED confirmation…";
        timer = setInterval(update, 1000);
        if (action === "loop") body = packLoop(p);
      } else if (action === "send") {
        update();
        timer = setInterval(update, 1000);
        info.textContent = "Encoding animation…";
        body = (await encodeLoop()).gif;
        stage = "Sending GIF";
        update();
        info.textContent =
          "Lights may pause while saving. Playback starts automatically.";
        clearInterval(timer);
        timer = setInterval(async () => {
          update();
          if (checking || document.hidden) return;
          checking = true;
          try {
            const d = await api("status");
            if (timer && d.transfer) {
              stage = d.transfer.phase + " " + (d.transfer.slot ?? "");
              update();
            }
          } catch {
          } finally {
            checking = false;
          }
        }, 2000);
      } else state.textContent = "Restoring playlist…";
      const d = await api(action, body);
      busy = false;
      displayStatus(d);
      notify(
        action === "loop" || action === "replay"
          ? "Studio loop playing"
          : action === "send"
            ? "Playing GIF " + d.slot + " on Racer4"
            : "Playlist resumed",
      );
    } catch (e) {
      state.textContent = "Check drone · Retry";
      info.textContent =
        e.message + " · Tap Retry to check playback before sending again.";
      online = false;
    } finally {
      clearInterval(timer);
      timer = null;
      busy = false;
    }
  }
  state.onclick = discover;
  send.onclick = () => execute(fast ? "loop" : "send");
  cycle.onclick = () => execute("cycle");
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) endLive();
    else discover();
  });
  setInterval(discover, 20000);
  discover();
}
