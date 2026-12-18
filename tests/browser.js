const site = process.env.R4_TEST_SITE || "http://127.0.0.1:4184/";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--disable-background-networking"],
});
try {
  for (const width of [1280, 390]) {
    const p = await browser.newPage({ viewport: { width, height: 850 } });
    const errors = [];
    p.on("pageerror", (e) => {
      errors.push(e.message);
      console.log(e.message);
    });
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 200));
    });
    p.setDefaultTimeout(4500);
    await p.route("**/*", (r) =>
      r.request().url().startsWith(site) ? r.continue() : r.abort(),
    );
    await p.addInitScript(() =>
      Object.defineProperty(navigator, "serial", {
        value: {
          requestPort() {
            throw Error("No serial in demo");
          },
        },
      }),
    );
    await p.goto(site);
    await p.waitForSelector("h1");
    await p.waitForSelector("#pixels circle[fill]");
    const signature = () =>
      p.evaluate(() => document.querySelector("#pixels").innerHTML);
    const before = await signature();
    await p.waitForTimeout(200);
    assert.notEqual(before, await signature());
    await p.screenshot({
      path: "web/build/preview-" + width + ".png",
      fullPage: true,
    });
    const click = async (text) => {
      assert(
        await p.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      await p.getByRole("button", { name: text }).first().click();
    };
    await click("Next effect");
    await click("Try the demo");
    await click("Choose XIAO");
    await p.waitForSelector("#status.error");
    await p.check("#erase");
    await click("Choose XIAO");
    await p.waitForFunction(
      () => document.querySelector(".harness img")?.naturalWidth === 1440,
    );
    await click("Connect the installed");
    await click("Restore Original Firmware");
    await click("Resume interrupted restore");
    await click("Cancel");
    await click("Restore Original Firmware");
    await click("Check board and files");
    await p.waitForSelector("#status.error");
    await p.check("#same");
    await click("Check board and files");
    await click("Restore and verify");
    await p.waitForSelector("#status.error");
    await p.check("#overwrite");
    await click("Restore and verify");
    await p.getByText("Demo restore complete").waitFor();
    await p.goto(site);
    await click("Try the demo");
    await click("Back");
    await click("Already installed");
    await p.check("#revision");
    await click("Check board");
    await click("Prepare display");
    await click("Install and verify");
    await click("Add Eclipse");
    await click("Connect to Wi-Fi");
    await click("Show a five");
    assert.match(await p.innerText("#status"), /123456/);
    assert.deepEqual(errors, []);
    console.log(width, "passed");
    await p.close();
  }
} finally {
  await browser.close();
}
