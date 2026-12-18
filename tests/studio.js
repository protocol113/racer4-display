const site = process.env.R4_TEST_SITE || "http://127.0.0.1:4184/";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { decode } from "../web/patterns.js";
const b = await chromium.launch({
  channel: "chrome",
  args: ["--disable-background-networking"],
});
try {
  for (const width of [1440, 390]) {
    const p = await b.newPage({
      viewport: { width, height: 960 },
      acceptDownloads: true,
    });
    p.setDefaultTimeout(6000);
    const errors = [];
    p.on("pageerror", (e) => {
      console.log(e.message);
      errors.push(e.message);
    });
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 130));
    });
    await p.goto(site + "studio.html");
    await p.waitForSelector("#pixels circle[fill]");
    await p.waitForTimeout(350);
    await p.screenshot({
      path: "web/build/studio-" + width + ".png",
      fullPage: true,
    });
    console.log(
      width,
      await p.evaluate(() => [
        document.documentElement.scrollWidth,
        innerWidth,
      ]),
    );
    await p.click("#play");
    await p.click('button:has-text("Ripple")');
    await p.selectOption("#zone", "Wall left");
    await p.selectOption("#view", { index: 2 });
    await p.waitForSelector('#art[title*="Wall-facing"]');
    await p.selectOption("#view", { index: 0 });
    await p.waitForSelector('#art[title=""]');
    await p.selectOption("#zone", "Arms");
    await p.click('[aria-label="Keyframe opacity"]');
    await p.click("#step");
    await p.fill("#f-opacity", "32");
    await p.click("#draw");
    await p.click("#grid", { position: { x: 45, y: 19 } });
    await p.click("#undo");
    await p.click("#redo");
    await p.click("#step");
    await p.click("#cel");
    assert.equal(await p.locator("#jumpCel option").count(), 3);
    await p.click('button:has-text("Media")');
    await p.click("#letter");
    await p.fill("#caption", "HELLO");
    await p.press("#caption", "Tab");
    await p.click('button:has-text("Eclipse")');
    await p.waitForFunction(
      () => document.querySelector("#rename").value === "Eclipse.gif",
    );
    await p.reload();
    await p.waitForSelector("#pixels circle[fill]");
    assert.equal(await p.locator(".track").count(), 7);
    await p.click("#export");
    await p.waitForSelector("#gif");
    console.log(await p.innerText("#summary"));
    const [download] = await Promise.all([
      p.waitForEvent("download"),
      p.click("#gif"),
    ]);
    const bytes = await readFile(await download.path());
    assert(bytes.length <= 65535 && decode(bytes).length > 1);
    await writeFile("web/build/test-edit.gif", bytes);
    await p.click("#close");
    assert.deepEqual(errors, []);
    await p.close();
  }
} finally {
  await b.close();
}
