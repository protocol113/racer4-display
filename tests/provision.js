import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--disable-background-networking"],
});
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(6000);
  await p.addInitScript(() => {
    let incoming, ssid, active;
    const enc = new TextEncoder(),
      dec = new TextDecoder();
    const reply = (v) => {
      let text = JSON.stringify(v);
      incoming.enqueue(
        enc.encode(
          "R4HTTP 200 " +
            enc.encode(text).length +
            " application/json\n" +
            text +
            "\n",
        ),
      );
    };
    const port = {
      open: async () => {},
      setSignals: async () => {},
      close: async () => {},
      readable: new ReadableStream({
        start(ctrl) {
          incoming = ctrl;
        },
      }),
      writable: new WritableStream({
        write(data) {
          const value = dec.decode(data);
          if (active) {
            ssid = JSON.parse(value).ssid;
            active = false;
            reply({ ok: true });
            return;
          }
          const req = JSON.parse(value.trim().slice(6));
          switch (req.path) {
            case "/api/device":
              return reply({ host: "racer4-1212abcd.local" });
            case "/api/wifi":
              active = true;
              incoming.enqueue(enc.encode("R4READ " + req.len + "\n"));
              return;
            case "/api/network":
              return reply({
                station: true,
                joining: false,
                connected_ssid: ssid,
                ip: "192.0.2.3",
              });
            case "/api/invite":
              incoming.enqueue(
                enc.encode("R4READ 2\nR4HTTP 200 6 text/plain\n123456\n"),
              );
              active = true;
              return;
            default:
              throw Error("Unexpected request");
          }
        },
      }),
    };
    Object.defineProperty(navigator, "serial", {
      value: { requestPort: async () => port },
    });
  });
  await p.goto("http://127.0.0.1:4184/");
  await p.getByText(/Already installed/).click();
  await p.getByText(/Manage Wi-Fi/).click();
  await p.fill("#ssid", "Test café");
  await p.fill("#pw", "example-only");
  await p.getByText("Connect to Wi-Fi").click();
  await p.waitForSelector("a.primary");
  assert.equal(
    await p.getAttribute("a.primary", "href"),
    "http://racer4-1212abcd.local",
  );
  await p.getByText(/Show a five/).click();
  await p.waitForSelector('#status:has-text("123456")');
  console.log("USB onboarding passed with simulated port");
} finally {
  await browser.close();
}
