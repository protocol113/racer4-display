import { parentPort, workerData } from "node:worker_threads";
import { index, fingerprint, search } from "./listen.js";
const refs = [];
for (const song of workerData) refs.push(index(await fingerprint(song)));
parentPort.on("message", (rows) => {
  const results = refs
    .map((ref, id) => ({ ...search(ref, rows), id }))
    .sort((a, b) => b.score - a.score);
  const best = results[0];
  if (results.length > 1)
    best.margin = Math.min(best.margin, best.score - results[1].score);
  parentPort.postMessage({ ...best, ms: rows.at(-1).ms });
});
parentPort.postMessage("ready");
