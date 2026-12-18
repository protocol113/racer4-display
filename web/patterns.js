import { GifReader } from "omggif";
const $ = (id) => document.getElementById(id);
const effects = [
  "Eclipse",
  "Aurora",
  "TwinComets",
  "NeonGrid",
  "Reactor",
  "SolarTide",
  "PrismHelix",
];
export function decode(data) {
  if (data.length > 65535)
    throw Error("The LED board accepts GIFs up to 65,535 bytes.");
  if (data.at(-1) !== 59) throw Error("Choose a complete GIF file.");
  const gif = new GifReader(data);
  if (gif.width !== 42 || gif.height !== 13)
    throw Error(
      `This file is ${gif.width} × ${gif.height}. Use a 42 × 13 GIF.`,
    );
  if (!gif.numFrames()) throw Error("No frames in this file.");
  const rgba = new Uint8Array(42 * 13 * 4),
    frames = [];
  for (let i = 0; i < gif.numFrames(); i++) {
    const f = gif.frameInfo(i);
    if (!f.width || !f.height || f.x + f.width > 42 || f.y + f.height > 13)
      throw Error("Invalid frame bounds.");
    const prev = f.disposal === 3 ? rgba.slice() : null;
    gif.decodeAndBlitFrameRGBA(i, rgba);
    frames.push({ rgba: rgba.slice(), delay: (f.delay || 5) * 10 });
    if (prev) rgba.set(prev);
    if (f.disposal === 2)
      for (let y = f.y; y < f.y + f.height; y++)
        rgba.fill(0, (42 * y + f.x) * 4, (42 * y + f.x + f.width) * 4);
  }
  return frames;
}
export async function startPreview() {
  const viewer = !!$("choose"),
    stage = $("stage");
  const vector = await (await fetch("assets/Racer4.svg")).text();
  const art = new DOMParser().parseFromString(
    vector,
    "image/svg+xml",
  ).documentElement;
  $("silhouette").replaceWith(document.importNode(art, true));
  const dots = Array.from($("pixels").querySelectorAll("circle"));
  const arms = Array.from(document.querySelectorAll("[data-arm]"), (el) => [
    el,
    ...el.dataset.arm.split(",").map(Number),
  ]);
  let frame = 0,
    frames = [],
    index = 0,
    request = 0,
    timer,
    playing = !matchMedia("(prefers-reduced-motion: reduce)").matches,
    level = 1;
  function paint() {
    if (!frames.length) return;
    const data = frames[frame].rgba;
    function color(x, y) {
      const i = 4 * (42 * y + x);
      return (
        "rgb(" +
        [0, 1, 2].map((c) => Math.round(data[i + c] * level)).join(",") +
        ")"
      );
    }
    const full = viewer && $("mapping").value === "full";
    for (let x = 0; x < 39; x++) {
      const visible =
        full || Math.round((Math.round((x * 24) / 38) * 38) / 24) === x;
      for (let y = 0; y < 13; y++)
        dots[13 * x + y].setAttribute("fill", visible ? color(x, y) : "none");
    }
    for (const [el, x, y] of arms) el.setAttribute("fill", color(x, 12 - y));
    if (viewer) {
      $("seek").value = frame;
      $("count").textContent = frame + 1 + " / " + frames.length;
      $("play").textContent = playing ? "Pause" : "Play";
      const ctx = $("source").getContext("2d");
      ctx.putImageData(
        new ImageData(new Uint8ClampedArray(data.buffer), 42, 13),
        0,
        0,
      );
    }
  }
  function tick() {
    clearTimeout(timer);
    paint();
    if (playing && frames.length > 1 && !document.hidden)
      timer = setTimeout(() => {
        frame = (frame + 1) % frames.length;
        tick();
      }, frames[frame].delay);
  }
  document.addEventListener("visibilitychange", tick);
  async function load(i, file) {
    const key = ++request;
    try {
      if (file && file.size > 65535)
        throw Error("The LED board accepts GIFs up to 65,535 bytes.");
      const data = new Uint8Array(
        await (
          file || (await fetch("assets/" + effects[i] + ".gif"))
        ).arrayBuffer(),
      );
      if (key !== request) return;
      const next = decode(data);
      frames = next;
      frame = 0;
      index = i;
      $("fx").textContent = file
        ? file.name
        : effects[i].replace(/([a-z])([A-Z])/g, "$1 $2");
      if (viewer) {
        $("error").textContent = "";
        $("seek").max = frames.length - 1;
        $("duration").textContent =
          (frames.reduce((n, f) => n + f.delay, 0) / 1000).toFixed(2) +
          " s loop · " +
          (data.length / 1024).toFixed(1) +
          " KB";
        $("library").value = file ? "" : String(i);
      }
      tick();
    } catch (e) {
      if (viewer)
        $("error").textContent = e.message || "That GIF could not be decoded.";
    }
  }
  $("change").onclick = () => load((index + 1) % effects.length);
  if (viewer) {
    effects.forEach((name, i) =>
      $("library").add(new Option(name.replace(/([a-z])([A-Z])/g, "$1 $2"), i)),
    );
    $("library").onchange = (e) => load(+e.target.value);
    $("open").onclick = () => $("choose").click();
    $("choose").onchange = (e) => {
      if (e.target.files.length) load(-1, e.target.files[0]);
      e.target.value = "";
    };
    stage.ondragover = (e) => {
      e.preventDefault();
      stage.classList.add("drag");
    };
    stage.ondragleave = () => stage.classList.remove("drag");
    stage.ondrop = (e) => {
      e.preventDefault();
      stage.classList.remove("drag");
      if (e.dataTransfer.files.length) load(-1, e.dataTransfer.files[0]);
    };
    $("play").onclick = () => {
      playing = !playing;
      tick();
    };
    $("seek").oninput = (e) => {
      playing = false;
      frame = +e.target.value;
      tick();
    };
    $("mapping").onchange = paint;
    $("brightness").oninput = (e) => {
      level = e.target.value / 100;
      $("percent").textContent = e.target.value + "%";
      paint();
    };
  }
  await load(0);
}
