import { encode } from "./engine.js";
self.onmessage = ({ data }) => {
  try {
    const { project, draft } = data;
    if (draft)
      project.fps = Math.min(
        project.fps,
        Math.max(2, Math.floor(16 / project.seconds)),
      );
    const out = encode(project, draft ? 32 : 128);
    self.postMessage(out, [out.gif.buffer]);
  } catch (e) {
    self.postMessage({ error: e.message });
  }
};
