const { chromium } = require("playwright-core"),
  fs = require("fs"),
  assert = require("assert");
const html = fs
  .readFileSync("bridge/src/ui.h", "utf8")
  .split('R"WEB(')[1]
  .split(')WEB"')[0];
(async () => {
  const browser = await chromium.launch({
    channel: "chrome",
    args: [
      "--disable-background-networking",
      "--host-resolver-rules=MAP * ~NOTFOUND",
    ],
  });
  try {
    for (const width of [390, 1024]) {
      const p = await browser.newPage({ viewport: { width, height: 844 } }),
        errors = [],
        calls = [];
      p.setDefaultTimeout(2500);
      p.on("pageerror", (e) => errors.push(e.message));
      let state = {
          station: true,
          brightness: 64,
          slot: 2,
          slots: 255,
          seconds: 20,
          playlist: [0, 1, 2, 3, 4, 5, 6, 7],
          cycling: true,
          shuffle: false,
          last_ack_ms_ago: 50,
          mode: 3,
        },
        paired = false;
      await p.route("**/*", (r) => {
        let req = r.request(),
          u = new URL(req.url()),
          path = u.pathname;
        if (u.hostname !== "racer4.invalid") return r.abort();
        if (path === "/")
          return r.fulfill({ contentType: "text/html", body: html });
        if (path === "/api/pair") paired = req.postData() === "123456";
        if (path === "/api/networks")
          return r.fulfill({ json: { networks: ["Demo café", "Other"] } });
        if (path === "/api/wifi") {
          assert.equal(JSON.parse(req.postData()).ssid, "Demo café");
          return r.fulfill({ json: { ok: true } });
        }
        if (path === "/api/control") {
          let j = JSON.parse(req.postData());
          calls.push(j);
          if (j.cmd === "play") state.slot = j.slot;
        }
        return r.fulfill({
          status:
            !paired && ["/api/admin", "/api/pair"].includes(path) ? 401 : 200,
          body: JSON.stringify(state),
        });
      });
      await p.goto("http://racer4.invalid/");
      await p.waitForSelector("#grid button");
      assert.equal(await p.innerText("#now"), "GIF 2");
      assert.equal(await p.locator("#grid button").count(), 8);
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (width === 390)
        await p.screenshot({
          path: "web/build/portal-preview.png",
          fullPage: true,
        });
      await p.click('[data-slot="1"]');
      await p.waitForFunction(
        () => document.querySelector("#now").textContent === "GIF 1",
      );
      await p.click("#power");
      await p.press("#light", "ArrowRight");
      await p.click("section summary");
      await p.check("#mix");
      await p.click("#autoBtn");
      await p.click("text=Next →");
      await p.waitForFunction(() => !busy);
      assert.deepEqual(
        calls.map((c) => c.cmd),
        ["play", "off", "brightness", "cycle", "next"],
      );
      assert(calls[3].shuffle);
      await p.click("text=＋ Upload");
      await p.fill("#pin", "123456");
      await p.click("#pairing .go");
      await p.waitForSelector("#asset");
      assert(paired);
      await p.click("#wifi4 summary");
      await p.click("#scanButton");
      await p.selectOption("#networks", "Demo café");
      assert.equal(await p.inputValue("#ssid"), "Demo café");
      await p.fill("#pw", "test-only");
      const sent = p.waitForRequest((r) => r.url().endsWith("/api/wifi"));
      await p.press("#pw", "Enter");
      await sent;
      assert.deepEqual(errors, []);
      console.log(width, "passed");
      await p.close();
    }
  } finally {
    await browser.close();
  }
})();
