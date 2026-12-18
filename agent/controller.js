import { setTimeout as wait } from "node:timers/promises";
const origin = "http://127.0.0.1:4184";
export async function request(path, body, id, attempt = 0) {
  const r = await fetch(origin + "/drone/" + path, {
    method: body ? "POST" : "GET",
    headers: {
      Origin: origin,
      "X-R4-Studio": "1",
      ...(id ? { "X-Session": id } : {}),
    },
    body,
    signal: AbortSignal.timeout(45000),
    redirect: "error",
  });
  const d = await r.json();
  if (
    r.status === 409 &&
    d.error === "Bridge busy" &&
    attempt < 5 &&
    path !== "frame"
  ) {
    await wait(250 * (attempt + 1));
    return request(path, body, id, attempt + 1);
  }
  if (!r.ok) throw Error(d.error || "Studio unavailable");
  return d;
}
export async function preview(buffer, seconds) {
  const { id } = await request("start", Buffer.from([1]));
  let submitted = 0,
    stopped;
  try {
    const data = Buffer.from(buffer),
      n = data.readUInt32LE(),
      ms = data.readUInt32LE(4);
    const start = performance.now();
    while (performance.now() - start < seconds * 1000) {
      const t = performance.now(),
        i = Math.floor((((t - start) % ms) * n) / ms);
      await request("frame", data.subarray(8 + 533 * i, 8 + 533 * (i + 1)), id);
      submitted++;
      // Avoid compounding timer drift against the bridge's 50 ms cadence.
      const due = start + (Math.floor((t - start + 2) / 50) + 1) * 50;
      await wait(Math.max(1, Math.ceil(due - performance.now())));
    }
  } finally {
    stopped = await request("stop", Buffer.alloc(0), id);
    if (!stopped.shown || stopped.errors || stopped.played === 0)
      throw Error("Preview not confirmed. Check the LEDC connection.");
  }
  return {
    submitted,
    ended: true,
    flashWrites: 0,
    previewFrames: stopped.played,
    late: stopped.late,
    missed: stopped.missed,
    skipped: stopped.skips,
    maxGapMs: stopped.wallMax,
    p99Ms: stopped.wallP99,
  };
}
