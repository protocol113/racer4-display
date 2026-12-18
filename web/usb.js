import { hex, hash, check } from "./image.js";
const enc = new TextEncoder(),
  dec = new TextDecoder();
export function crc(s) {
  let n = -1;
  for (let b of enc.encode(s)) {
    n ^= b;
    for (let i = 0; i < 8; i++) n = (n >>> 1) ^ (n & 1 ? 0xedb88320 : 0);
  }
  return (~n >>> 0).toString(16).padStart(8, "0");
}
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export async function select(reconnect = false) {
  check(
    navigator.serial,
    "Open this page on a computer in Chrome or Edge using localhost or HTTPS.",
  );
  if (reconnect && navigator.serial.getPorts) {
    const known = (await navigator.serial.getPorts()).filter(port => {
      const info = port.getInfo();
      return info.usbVendorId === 0x303a && info.usbProductId === 0x1001;
    });
    if (known.length === 1) return known[0];
  }
  return navigator.serial.requestPort({
    filters: [{ usbVendorId: 0x303a, usbProductId: 0x1001 }],
  });
}
export class USB {
  constructor(port) {
    this.port = port;
    this.buf = "";
  }
  async open() {
    await this.port.open({ baudRate: 115200, bufferSize: 16384 });
    this.writer = this.port.writable.getWriter();
    this.reader = this.port.readable.getReader();
    await this.port.setSignals({
      dataTerminalReady: true,
      requestToSend: false,
    });
  }
  async close() {
    try {
      await this.reader?.cancel();
    } catch {}
    this.reader?.releaseLock();
    this.writer?.releaseLock();
    await this.port.close();
  }
  async line(end) {
    while (!this.buf.includes("\n")) {
      let timer;
      try {
        this.pending ??= this.reader.read();
        const { value, done } = await Promise.race([
          this.pending,
          new Promise(
            (_, reject) =>
              (timer = setTimeout(
                () =>
                  reject(
                    Error("USB timed out. Check the cable and reconnect."),
                  ),
                Math.max(0, end - Date.now()),
              )),
          ),
        ]);
        this.pending = null;
        check(!done, "USB disconnected.");
        this.buf += dec.decode(value, { stream: true });
        check(this.buf.length < 65536, "Unexpected serial data.");
      } finally {
        clearTimeout(timer);
      }
    }
    let i = this.buf.indexOf("\n"),
      s = this.buf.slice(0, i).trim();
    this.buf = this.buf.slice(i + 1);
    return s;
  }
  async api(path, data, headers = {}, progress = () => {}) {
    const bytes =
      data instanceof Uint8Array
        ? data
        : enc.encode(data ? JSON.stringify(data) : "");
    const meta = {
      path: "/api/" + path,
      method: data ? "POST" : "GET",
      len: bytes.length,
      ...headers,
    };
    await this.writer.write(
      enc.encode("\nR4WEB " + JSON.stringify(meta) + "\n"),
    );
    let offset = 0,
      end = Date.now() + 12000;
    while (Date.now() < end) {
      let line = await this.line(end);
      if (line.startsWith("R4READ ")) {
        let n = Number(line.split(" ")[1]);
        check(
          n > 0 && n <= 384 && offset + n <= bytes.length,
          "Bad USB request.",
        );
        await this.writer.write(bytes.slice(offset, offset + n));
        offset += n;
        progress(offset / bytes.length);
        end = Date.now() + 65000;
      }
      if (line.startsWith("R4HTTP ")) {
        const [, status, len] = line.split(" "),
          answer = await this.line(end);
        check(status === "200", answer || "Controller rejected the request.");
        check(
          enc.encode(answer).length === Number(len),
          "Incomplete controller response.",
        );
        return path === "invite" ? answer : JSON.parse(answer);
      }
    }
    throw Error(
      "No response from the display firmware. Connect the flashed XIAO.",
    );
  }
  async frame(payload) {
    const id = hex(crypto.getRandomValues(new Uint8Array(8))),
      body = "R4DAP " + id + " " + payload;
    for (let attempt = 0; attempt < 3; attempt++) {
      await this.writer.write(enc.encode("\n" + body + " " + crc(body) + "\n"));
      let end = Date.now() + 3000;
      try {
        while (Date.now() < end) {
          const line = await this.line(end);
          if (
            line.startsWith("R4ACK " + id + " ") &&
            crc(line.slice(0, -9)) === line.slice(-8)
          )
            return line.split(" ")[2];
        }
      } catch (e) {
        if (!e.message.startsWith("USB timed")) throw e;
      }
    }
    throw Error("Lost contact with the bridge. Keep power connected.");
  }
  async dap(packet) {
    this.nonce ??= await this.frame("hello");
    check(/^[0-9a-f]{8}$/.test(this.nonce), "Bridge handshake failed.");
    const answer = await this.frame(this.nonce + " " + hex(packet));
    check(/^([a-f0-9]{2})+$/.test(answer), "Bridge rejected the request.");
    return Uint8Array.from(answer.match(/../g), (s) => parseInt(s, 16));
  }
}
