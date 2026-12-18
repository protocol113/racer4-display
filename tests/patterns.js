const site = process.env.R4_TEST_SITE || "http://127.0.0.1:4184/";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const b = await chromium.launch({ channel: "chrome" });
try {
  for (const width of [1280, 390]) {
    const p = await b.newPage({ viewport: { width, height: 850 } });
    p.setDefaultTimeout(5000);
    p.on("pageerror", (e) => console.log(e.message));
    await p.goto(site + "patterns.html");
    await p.waitForSelector("#pixels circle[fill]");
    await p.click("#play");
    const count = () => p.locator('#pixels circle:not([fill="none"])').count();
    assert.equal(await count(), 325);
    await p.selectOption("#library", "1");
    await p.waitForSelector('#fx:has-text("Aurora")');
    await p.screenshot({
      path: "web/build/patterns-" + width + ".png",
      fullPage: true,
    });
    assert(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await p.selectOption("#mapping", "full");
    assert.equal(await count(), 507);
    await p.setInputFiles("#choose", "web/assets/TwinComets.gif");
    await p.waitForSelector('#fx:has-text("TwinComets.gif")');
    await p.fill("#seek", "20");
    assert.match(await p.innerText("#count"), /21 \/ 64/);
    await p.fill("#brightness", "0");
    assert.equal(
      await p.locator("[data-arm]").first().getAttribute("fill"),
      "rgb(0,0,0)",
    );
    await p.setInputFiles("#choose", {
      name: "invalid.gif",
      mimeType: "image/gif",
      buffer: Buffer.from("no"),
    });
    await p.waitForSelector("#error:not(:empty)");
    console.log(width, "passed");
    await p.close();
  }
} finally {
  await b.close();
}
