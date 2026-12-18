import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
import { validate } from "../web/project.js";
const root =
  process.env.R4_LIBRARY ||
  fileURLToPath(new URL("../private/animations/", import.meta.url));
export function folder(id) {
  if (!/^[a-z][a-z0-9-]{0,47}$/.test(id) || typeof id !== "string")
    throw Error("Use lowercase project IDs like blue-comet");
  return join(root, id);
}
export async function history(id) {
  try {
    return (await readdir(folder(id)))
      .filter((x) => /^\d+\.json$/.test(x))
      .map((x) => parseInt(x))
      .sort((a, b) => b - a);
  } catch (e) {
    if (e.code === "ENOENT") return [];
    throw e;
  }
}
export async function list() {
  await mkdir(root, { recursive: true, mode: 0o700 });
  const ids = (await readdir(root)).filter((x) =>
    /^[a-z][a-z0-9-]{0,47}$/.test(x),
  );
  return (
    await Promise.all(
      ids.map(async (id) => ({ id, revision: (await history(id))[0] })),
    )
  ).filter((x) => x.revision);
}
export async function get(id, revision) {
  const rev = revision ?? (await history(id))[0];
  if (!Number.isSafeInteger(rev) || rev < 1)
    throw Error("Unknown project or revision");
  const p = JSON.parse(await readFile(join(folder(id), rev + ".json"), "utf8"));
  return { id, revision: rev, project: validate(p) };
}
export async function save(id, project, base = 0) {
  validate(project);
  const text = JSON.stringify(project);
  if (Buffer.byteLength(text) > 4900000)
    throw Error("Project too large. Reduce frames or layers.");
  const rev = (await history(id))[0] || 0;
  if (base !== rev)
    throw Error(
      "Revision conflict. Read " + id + " revision " + rev + " before editing.",
    );
  await mkdir(folder(id), { recursive: true, mode: 0o700 });
  await writeFile(join(folder(id), rev + 1 + ".json"), text, {
    flag: "wx",
    mode: 0o600,
  });
  return {
    id,
    revision: rev + 1,
    name: project.name,
    layers: project.layers.map((l) => l.name),
  };
}
export async function exchange(req, res) {
  function reply(status, value) {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(value));
  }
  try {
    const [, , cmd, id] = req.url.split("/");
    if (req.method === "GET" && cmd === "projects")
      return reply(200, id ? await get(id) : await list());
    if (req.method === "POST" && cmd === "projects" && id) {
      let size = 0,
        chunks = [];
      for await (const c of req) {
        if ((size += c.length) > 5000000) throw Error("Too large");
        chunks.push(c);
      }
      return reply(200, await save(id, JSON.parse(Buffer.concat(chunks))));
    }
    throw Error("Unknown action");
  } catch (e) {
    reply(400, { error: e.message });
  }
}
