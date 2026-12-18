import forge from "node-forge";
import { Transport, ESPLoader } from "esptool-js";
import { check, hash, hex } from "./image.js";
const random = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
export async function identity() {
  const host = "racer4-" + random(4),
    token = random(32),
    ap = random(12);
  const { pki, md } = forge;
  const keys = await new Promise((resolve, reject) =>
    pki.rsa.generateKeyPair({ bits: 2048, workers: 0 }, (e, k) =>
      e ? reject(e) : resolve(k),
    ),
  );
  const c = pki.createCertificate();
  c.publicKey = keys.publicKey;
  c.serialNumber = "01" + random(15);
  c.validity.notBefore = new Date(Date.now() - 86400000);
  c.validity.notAfter = new Date(Date.now() + 3650 * 86400000);
  const attrs = [{ name: "commonName", value: host + ".local" }];
  c.setSubject(attrs);
  c.setIssuer(attrs);
  c.setExtensions([
    {
      name: "subjectAltName",
      altNames: [
        { type: 2, value: host + ".local" },
        { type: 7, ip: "192.168.4.1" },
      ],
    },
  ]);
  c.sign(keys.privateKey, md.sha256.create());
  const cert = pki.certificateToPem(c),
    key = pki.privateKeyToPem(keys.privateKey);
  const encoded = new TextEncoder().encode(
    JSON.stringify({ host, token, ap, cert, key }),
  );
  check(
    encoded.length < 4096 && cert.length < 1800 && key.length < 2000,
    "Device certificate is too large.",
  );
  const data = new Uint8Array(4096);
  data.set(encoded);
  return { host, data };
}
export function md5(data) {
  const digest = forge.md.md5.create();
  for (let i = 0; i < data.length; i += 16384)
    digest.update(forge.util.binary.raw.encode(data.subarray(i, i + 16384)));
  return digest.digest().toHex();
}
export async function flash(port, manifest, report) {
  const transport = new Transport(port, false);
  const loader = new ESPLoader({
    transport,
    baudrate: 460800,
    romBaudrate: 115200,
    terminal: { clean() {}, writeLine() {}, write() {} },
  });
  try {
    report("Checking the XIAO", 0);
    await loader.main("usb_reset");
    check(
      loader.chip.CHIP_NAME === "ESP32-C3" &&
        (await loader.detectFlashSize()) === "4MB",
      "Select a 4 MB XIAO ESP32-C3.",
    );
    check(loader.IS_STUB, "Flash loader did not start. Reconnect the XIAO.");
    const ids = await identity();
    let fileArray = [];
    for (const { name, address, sha } of manifest.files) {
      const data = new Uint8Array(
        await (await fetch("build/" + name)).arrayBuffer(),
      );
      check(
        (await hash(data)) === sha,
        "Installer file failed verification. Rebuild the installer.",
      );
      fileArray.push({ address, data });
    }
    fileArray.push({ address: 0x3d0000, data: ids.data });
    const total = fileArray.reduce((n, f) => n + f.data.length, 0);
    await loader.writeFlash({
      fileArray,
      flashMode: "keep",
      flashFreq: "keep",
      flashSize: "keep",
      eraseAll: true,
      compress: true,
      calculateMD5Hash: md5,
      reportProgress: (i, n, m) =>
        report(
          "Installing the bridge",
          (fileArray.slice(0, i).reduce((t, f) => t + f.data.length, 0) +
            (fileArray[i].data.length * n) / m) /
            total,
        ),
    });
    await loader.after("hard_reset");
    return ids.host;
  } finally {
    await transport.disconnect().catch(() => {});
  }
}
