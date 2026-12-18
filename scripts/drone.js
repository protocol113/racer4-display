import { exchange } from "../agent/library.js";
import dgram from "node:dgram";
import https from "node:https";
import { readFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createHash, X509Certificate } from "node:crypto";
import { isIPv4 } from "node:net";
import { decode } from "../web/patterns.js";
const run = promisify(execFile);
let stream, transfer;
const saved = new Map();
let active = false,
  device,
  last,
  checked = 0;
export async function connect() {
  const dir = process.env.R4_KEYS;
  let pairing;
  if (!dir) {
    try {
      pairing = JSON.parse(
        await readFile(process.env.R4_PAIR || "private/studio.r4pair", "utf8"),
      );
    } catch (e) {
      if (e.code === "ENOENT" && !process.env.R4_PAIR) return;
      throw e;
    }
    if (!/^[a-f0-9]{64}$/.test(pairing.token))
      throw Error("Invalid Studio pairing file");
  }
  const ca = pairing ? pairing.cert : await readFile(dir + "/cert.pem"),
    cert = new X509Certificate(ca);
  const host = cert.subject.match(/CN=(racer4(?:-[a-z0-9]+)?\.local)/i)?.[1];
  if (!host) throw Error("Expected a Racer4 certificate");
  const token = pairing
    ? pairing.token
    : (await readFile(dir + "/admin.token", "utf8")).trim();
  const agent = new https.Agent({ keepAlive: true, maxSockets: 1 });
  async function request(path, body, headers = {}) {
    let address = process.env.R4_IP;
    if (process.env.R4_MAC) {
      const { stdout } = await run("/usr/sbin/arp", ["-an"]);
      const line = stdout
        .split("\n")
        .find((l) => l.includes(" at " + process.env.R4_MAC + " "));
      address = line?.match(/\(([0-9.]+)\)/)?.[1] || address;
    }
    if (address && !isIPv4(address)) throw Error("Invalid address");
    return new Promise((resolve, reject) => {
      const req = https.request(
        {
          hostname: address || host,
          servername: host,
          ca,
          agent,
          path: "/api/" + path,
          method: body ? "POST" : "GET",
          headers: {
            Host: host,
            Authorization: "Bearer " + token,
            ...(body ? { "Content-Length": body.length } : {}),
            ...headers,
          },
          checkServerIdentity: (name, c) =>
            c.raw.equals(cert.raw) ? undefined : Error("Certificate changed"),
        },
        (res) => {
          let raw = "";
          res.on("data", (c) => (raw += c));
          res.on("error", reject);
          res.on("end", () => {
            try {
              if (res.statusCode !== 200)
                throw Error(
                  "Bridge rejected " + path + " (" + res.statusCode + ")",
                );
              resolve(JSON.parse(raw));
            } catch (e) {
              reject(e);
            }
          });
        },
      );
      req.on("error", reject);
      req.setTimeout(path === "gif" ? 360000 : 18000, () =>
        req.destroy(Error("Bridge timeout")),
      );
      req.end(body);
    });
  }
  device = { host, request };
}
export async function drone(req, res) {
  const send = (code, obj) => {
    res.writeHead(code, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
      "Cross-Origin-Resource-Policy": "same-origin",
    });
    res.end(JSON.stringify(obj));
  };
  if (
    req.headers["x-r4-studio"] !== "1" ||
    (req.method === "POST" &&
      req.headers.origin !== "http://" + req.headers.host)
  )
    return send(403, { error: "Local Studio only" });
  if (req.url.startsWith("/drone/show/") && req.method === "POST") {
    try {
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 512) throw Error("Oversized show command");
      }
      const { show } = await import("./music.js");
      return send(
        200,
        await show(req.url.slice("/drone/show/".length), JSON.parse(body)),
      );
    } catch (e) {
      return send(400, { error: e.message });
    }
  }
  if (req.url === "/drone/projects" || req.url.startsWith("/drone/projects/"))
    return exchange(req, res);
  if (!device) return send(503, { error: "No paired bridge configured" });
  if (req.url === "/drone/frame" && req.method === "POST") {
    const session = stream;
    if (!session || req.headers["x-session"] !== session.id)
      return send(409, { error: "Stream closed" });
    if (req.headers["content-length"] !== "533")
      return send(400, { error: "Frame size" });
    const packet = Buffer.alloc(553);
    session.key.copy(packet);
    let at = 20;
    try {
      for await (const chunk of req) {
        chunk.copy(packet, at);
        at += chunk.length;
      }
      if (stream !== session || at !== 553) throw Error("Stream ended");
      packet.writeUInt32LE(++session.seq, 16);
      session.socket.send(packet, 42147, session.ip);
      session.last = Date.now();
      return send(200, { seq: session.seq, sound: session.sound });
    } catch (e) {
      return send(409, { error: e.message });
    }
  }
  if (transfer && req.method === "GET" && req.url === "/drone/status")
    return send(200, {
      transfer,
      elapsed: Math.floor((Date.now() - transfer.started) / 1000),
    });
  if (active) return send(409, { error: "Bridge busy" });
  active = true;
  try {
    const request = device.request;
    async function status() {
      const s = await request("status");
      if (!s.extended || s.swd || !Number.isInteger(s.slots))
        throw Error("LED controller unavailable");
      checked = Date.now();
      return (last = {
        host: device.host,
        quick: s.quick,
        savedLoop: s.savedLoop,
        fast: typeof s.savedLoop === "boolean",
        slots: s.slots,
        slot: s.slot,
        cycling: s.cycling,
        brightness: s.brightness,
        playlist: s.playlist,
        seconds: s.seconds,
        shuffle: s.shuffle,
      });
    }
    if (req.method === "GET" && req.url === "/drone/status?fresh=1")
      return send(200, await status());
    if (req.method === "GET" && req.url === "/drone/status")
      return send(200, Date.now() - checked < 8000 ? last : await status());
    if (req.url === "/drone/stats" && req.method === "GET")
      return send(200, await request("live"));
    if (
      req.method === "POST" &&
      ["/drone/start", "/drone/music"].includes(req.url)
    ) {
      if (stream) throw Error("Another preview is running");
      const s = await request("status");
      if (
        (s.version !== "1.7.0-c3" && typeof s.savedLoop !== "boolean") ||
        !s.brightness ||
        !isIPv4(s.ip) ||
        s.swd ||
        !s.extended
      )
        throw Error("Start a GIF and check firmware, power and brightness");
      const music = req.url === "/drone/music";
      if (music && typeof (await request("live")).music !== "boolean")
        throw Error("This bridge has no mic support");
      const r = await request("live", Buffer.from([music ? 2 : 1]));
      if (!/^[a-f0-9]{32}$/.test(r.key)) throw Error("Invalid session");
      const socket = dgram.createSocket("udp4");
      const session = (stream = {
        socket,
        key: Buffer.from(r.key, "hex"),
        ip: s.ip,
        id: crypto.randomUUID(),
        seq: 0,
        last: Date.now(),
      });
      if (music)
        socket.on("message", (b, from) => {
          if (
            stream !== session ||
            from.address !== session.ip ||
            from.port !== 42147 ||
            ![44, 48, 79].includes(b.length) ||
            b.readUInt32LE() !== 0x314d3452
          )
            return;
          const [, seq, ms, hits, last, rms, body, air, env, errors, shown] =
            Array.from({ length: 11 }, (_, i) => b.readUInt32LE(i * 4));
          if (seq <= (session.sound?.seq || 0) || rms > 65536 || env > 1024)
            return;
          session.sound = {
            arrived: Date.now(),
            seq,
            ms,
            hits,
            age: (ms - last) >>> 0,
            rms: rms / 16,
            body: body / 16,
            spectrum: b.length === 79 ? Array.from(b.subarray(48)) : undefined,
            mid: b.length >= 48 ? b.readUInt32LE(44) / 16 : undefined,
            air: air / 16,
            env: env / 1024,
            errors,
            shown,
          };
        });
      socket.on("error", () => {
        if (stream === session) stream = null;
        socket.close();
      });
      const timer = setInterval(() => {
        if (stream !== session) clearInterval(timer);
        else if (Date.now() - session.last > 3500) {
          socket.close();
          stream = null;
          clearInterval(timer);
        }
      }, 500);
      return send(200, { id: session.id });
    }
    if (req.method === "POST" && req.url === "/drone/stop") {
      if (stream && req.headers["x-session"] !== stream.id)
        throw Error("Different session");
      stream?.socket.close();
      stream = null;
      checked = 0;
      return send(200, await request("live", Buffer.from([0])));
    }
    if (stream) throw Error("End live preview first");
    if (req.method !== "POST") return send(405, { error: "POST required" });
    const control = async (c) => {
      const r = await request("control", Buffer.from(JSON.stringify(c)), {
        "Content-Type": "application/json",
      });
      if (!r.ok) throw Error("Playback was not acknowledged");
    };
    const s = Date.now() - checked < 8000 ? last : await status();
    if (req.url === "/drone/control") {
      let body = "";
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 256) throw Error("Invalid command");
      }
      const { cmd, value, slot } = JSON.parse(body);
      if (
        cmd === "brightness" &&
        Number.isInteger(value) &&
        value >= 0 &&
        value <= 255
      )
        await control({ cmd, value });
      else if (
        cmd === "play" &&
        Number.isInteger(slot) &&
        slot >= 0 &&
        slot < 32 &&
        s.slots & (1 << slot)
      )
        await control({ cmd, slot });
      else if (["on", "off", "next", "resume"].includes(cmd))
        await control({ cmd });
      else throw Error("Unsupported lighting command");
      return send(200, await status());
    }
    if (req.url === "/drone/loop" || req.url === "/drone/replay") {
      if (!s.fast) throw Error("Update the bridge first");
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (size > 65034) throw Error("Loop too large");
        chunks.push(chunk);
      }
      const data = Buffer.concat(chunks);
      if (
        req.url === "/drone/loop" &&
        (size < 541 || size !== 8 + 533 * data.readUInt32LE())
      )
        throw Error("Invalid loop");
      if (req.url === "/drone/replay" && size) throw Error("Unexpected data");
      const result = await request("loop", data, {
        "Content-Type": "application/octet-stream",
      });
      if (!result.ok) throw Error("Playback unconfirmed");
      checked = Date.now();
      return send(
        200,
        (last = { ...s, cycling: false, quick: true, savedLoop: true }),
      );
    }
    if (req.url === "/drone/cycle") {
      await control({ cmd: "cycle", seconds: s.seconds, shuffle: s.shuffle });
      return send(200, await status());
    }
    if (
      req.url !== "/drone/send" ||
      req.headers["content-type"] !== "image/gif"
    )
      throw Error("Invalid upload");
    let slot = Array.from({ length: 32 }, (_, i) => i).find(
      (i) => !(s.slots & (1 << i)),
    );
    transfer = { started: Date.now(), slot, phase: "Receiving GIF" };
    const chunks = [];
    let size = 0;
    for await (const b of req) {
      size += b.length;
      if (size > 65535) throw Error("GIF too large");
      chunks.push(b);
    }
    const gif = Buffer.concat(chunks);
    if (!decode(gif).length) throw Error("Empty GIF");
    const hash = createHash("sha256").update(gif).digest("hex");
    if (saved.has(hash) && s.slots & (1 << saved.get(hash)))
      slot = saved.get(hash);
    else {
      if (slot === undefined)
        throw Error("No free slots. Existing GIFs were preserved.");
      transfer.phase = "Saving GIF";
      const r = await request("gif", gif, {
        "Content-Type": "application/octet-stream",
        "X-Slot": String(slot),
        "X-Replace": "no",
      });
      if (!r.ok) throw Error("Upload not acknowledged");
      saved.set(hash, slot);
    }
    transfer.slot = slot;
    transfer.phase = "Starting GIF";
    await control({ cmd: "play", slot });
    transfer.phase = "Checking playback";
    const after = await status();
    if (after.slot !== slot || !(after.slots & (1 << slot)))
      throw Error("Check slot " + slot + " on the drone");
    return send(200, after);
  } catch (e) {
    checked = 0;
    send(502, { error: e.message });
  } finally {
    transfer = undefined;
    active = false;
  }
}
