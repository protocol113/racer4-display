import { startPreview } from "./patterns.js";
import { Board } from "./board.js";
import { USB, select, sleep } from "./usb.js";
import { flash } from "./bridge.js";
import {
  prepare,
  hash,
  identify,
  check,
  equal,
  size,
  plan,
  recoveryPlan,
  restorePlan,
} from "./image.js";
const $ = (id) => document.getElementById(id),
  panel = $("panel"),
  status = $("status"),
  bar = document.querySelector("progress");
let demo = false,
  usb,
  board,
  backup,
  target,
  host,
  step = 0,
  working = false,
  deviceIP;
window.addEventListener("beforeunload", (e) => {
  if (working && !demo) {
    e.preventDefault();
    e.returnValue = true;
  }
});
const manifest = await (await fetch("build/manifest.json")).json();
startPreview();
$("help").onclick = () => document.querySelector("dialog").showModal();
$("close").onclick = () => document.querySelector("dialog").close();
function report(text, fraction) {
  status.className = "";
  status.textContent = text;
  bar.hidden = fraction === undefined;
  if (!bar.hidden) bar.value = fraction;
}
function screen(n, heading, content) {
  step = n;
  document.querySelector("main").classList.toggle("wiring", n === 1);
  report("");
  document.querySelector("nav").innerHTML = [
    "Bridge",
    "Wiring",
    "Backup",
    "Display",
    "Wi-Fi",
  ]
    .map(
      (x, i) =>
        '<span class="' +
        (i === n ? "current" : i < n ? "done" : "") +
        '">' +
        (i < n ? "✓ " : i + 1 + " ") +
        x +
        "</span>",
    )
    .join("");
  panel.innerHTML = "<h1>" + heading + "</h1>" + content;
}
function button(text, fn, kind = "primary") {
  const b = document.createElement("button");
  b.type = "button";
  b.className = kind;
  b.textContent = text;
  b.onclick = async () => {
    if (working) return;
    working = true;
    report("");
    $("demo").disabled = true;
    const active = [...panel.querySelectorAll("button")];
    active.forEach((x) => (x.disabled = true));
    try {
      await fn();
    } catch (e) {
      report(
        e.name === "NotFoundError"
          ? "No port selected. Try again when connected."
          : e.message,
      );
      status.className = "error";
    } finally {
      active.forEach((x) => (x.disabled = false));
      working = false;
      $("demo").disabled = !demo && (step !== 0 || !!usb);
    }
  };
  panel.append(b);
  return b;
}
async function simulate(label) {
  for (let i = 0; i <= 5; i++) {
    report(label, i / 5);
    await sleep(65);
  }
}
$("demo").onclick = () => {
  if (demo) {
    history.replaceState(null, "", location.pathname);
    return location.reload();
  }
  demo = true;
  $("banner").hidden = false;
  $("demo").textContent = "Exit demo";
  confirmFlash();
};
function home() {
  screen(
    0,
    "Light up your Racer4.",
    `<p>Installer 1.11.0 · Turn your Racer4 into a Wi-Fi wall display. Set up the lights here, then control them from your phone.</p>
 <ul><li>Seeed XIAO ESP32-C3 and USB-C data cable</li><li>Racer4 V8 LED board and five-pin J3 cable</li><li>Desktop Chrome or Edge and 2.4 GHz Wi-Fi</li></ul>`,
  );
  button("Set up a new XIAO →", confirmFlash);
  button("Already installed? Connect over USB", connect, "text");
  if (!navigator.serial)
    report(
      "Use Chrome or Edge on a computer for USB setup. The demo works without USB.",
    );
}
function confirmFlash() {
  screen(
    0,
    "Connect the XIAO.",
    `<p>Hardware test build. Use a spare board. Leave the drone disconnected. Plug the XIAO into this computer with USB-C. If needed, hold BOOT, tap RESET and release BOOT.</p>
 <p>Choose the Espressif USB device in the next window. The installer checks the chip and flash size before writing.</p>
 <label><input id="erase" type="checkbox"> This is my dedicated XIAO. Erase all its files and settings.</label>`,
  );
  button("Choose XIAO and install", async () => {
    check($("erase").checked, "Confirm that this XIAO can be erased first.");
    if (demo) await simulate("Installing the bridge");
    else await flash(await select(), manifest, report);
    wiring();
  });
  button("Back", home, "text");
}
function wiring() {
  screen(
    1,
    "Connect the LED board.",
    `<p>Unplug USB and remove all power before wiring. On J3, pin 1 is beside the dot and J3 label. Count from that end. Wire colors can vary.</p>
 <a class="harness" href="assets/wiring.svg" target="_blank" rel="noopener"><img src="assets/wiring.svg" alt="MicroSD side, J3 pin 1 by the dot. Insulate 1. Connect 2 to GND, 3 to D4, 4 to D3 and 5 to D2."><span>Open full-size wiring diagram ↗</span></a>
 <details><summary>Pin list</summary><table><tr><td>1 · 3V3</td><td>Leave insulated</td></tr><tr><td>2 · Ground</td><td>GND</td></tr><tr><td>3 · Reset</td><td>D4</td></tr><tr><td>4 · Clock</td><td>D3</td></tr><tr><td>5 · Data</td><td>D2</td></tr></table></details>
 <p>For this test, use USB for the XIAO and the original LED board supply. Keep the motors disconnected. Reconnect USB and apply steady board power.</p>`,
  );
  button("Connect the installed bridge →", connect);
}
async function connect() {
  if (!demo) {
    const port = await select(true);
    const next = new USB(port);
    try {
      await next.open();
      report("Checking bridge firmware…");
      const info = await next.api("device");
      check(
        /^racer4-[a-f0-9]{8}\.local$/.test(info.host),
        "This bridge needs display firmware.",
      );
      check(
        info.version === manifest.version ||
          info.version === "1.10.3-display" ||
          info.version === "1.9.10-display" ||
          info.version === "1.9.9-display",
        "Use the matching 1.11.0 community bridge. Older partition layouts require a fresh XIAO setup with the drone disconnected.",
      );
      host = info.host;
      usb = next;
      board = new Board(usb);
    } catch (e) {
      await next.close().catch(() => {});
      throw e;
    }
  } else host = "racer4-demo.local";
  scanScreen();
}
function scanScreen() {
  screen(
    2,
    "Save your original firmware.",
    `<p>We’ll read the LED controller twice and compare both copies. Keep USB and board power connected. The backup stays on this computer.</p><p>Only the V8 board with the A/B LED layout is supported. Look for DRL-R4-EA-LCC-03 V8. This marking identifies the PCB only. Confirm the layout after reading.</p><label><input id="revision" type="checkbox"> I checked the V8 board marking.</label>`,
  );
  button("Check board and save backup", async () => {
    check($("revision").checked, "Confirm the board revision before reading.");
    if (demo) {
      await simulate("Comparing both reads");
      backup = {
        digest: "demo",
        before: new Uint8Array(),
        row: new Uint8Array(),
      };
      return review("Stock v23");
    }
    backup = await board.scan((x) =>
      report("Reading the LED board · " + Math.floor(100 * x) + "%", x),
    );
    download();
    await review(await identify(backup.before));
  });
  button("Manage Wi-Fi or get a pairing code", wifi, "text");
  button("Restore Original Firmware", () => restoreScreen(), "text");
  button("Recover an interrupted install", recovery, "text");
}
function restoreScreen(resume = false) {
  screen(
    2,
    resume ? "Resume a restore" : "Restore Original Firmware",
    `<p>Return the LED controller to stock v22 or v23, including its saved settings. This leaves the XIAO and external GIF storage unchanged.</p>
    ${
      demo
        ? "<p>Demo only. No hardware or files required.</p>"
        : `<label>Original stock .r4backup<input type="file" id="saved" accept=".r4backup"></label>
    ${resume ? '<label>Display backup from just before this restore<input type="file" id="previous" accept=".r4backup"></label>' : "<p>We’ll save the current Display firmware before writing.</p>"}
    <p>Backup files don’t contain a unique chip ID. Never use another board’s files.</p>`
    }
    <label><input type="checkbox" id="same"> I confirmed V8 A/B and these files belong to this board.</label>`,
  );
  button("Check board and files", async () => {
    check($("same").checked, "Confirm the board and backup first.");
    if (demo) {
      await simulate("Checking backups");
      return confirmRestore(
        null,
        null,
        null,
        { type: "Stock v23", remaining: Array(8) },
        resume,
      );
    }
    const stock = await readBackup();
    const previous = resume ? await readBackup("previous") : null;
    const current = await board.scan((x) => report("Comparing two reads", x));
    const display = previous || current;
    const result = await restorePlan(display, current, stock);
    if (!resume) download(display, "pre-restore-");
    confirmRestore(display, current, stock, result, resume);
  });
  if (!resume)
    button("Resume interrupted restore", () => restoreScreen(true), "text");
  button("Cancel", scanScreen, "text");
}
function confirmRestore(display, current, stock, { type, remaining }, resume) {
  if (!remaining.length) return restored(type);
  screen(
    3,
    "Restore " + type + "?",
    `<p>This replaces the Display application and current LED settings in ${remaining.length} blocks. Wi-Fi lighting control will stop. Keep power and USB connected.</p>
    ${!resume && !demo ? '<label>Select the pre-restore backup you just saved<input type="file" id="previous" accept=".r4backup"></label>' : ""}
    <label><input type="checkbox" id="overwrite"> Replace Display with my original firmware and settings.</label>`,
  );
  if (!resume && !demo)
    button(
      "Save another copy",
      () => download(display, "pre-restore-"),
      "text",
    );
  button("Restore and verify", async () => {
    check($("overwrite").checked, "Confirm replacement before restoring.");
    if (!resume && !demo) {
      const copy = await readBackup("previous");
      check(
        equal(display.before, copy.before) && equal(display.row, copy.row),
        "Select the pre-restore backup just saved.",
      );
    }
    try {
      if (demo) await simulate("Restoring");
      else
        await board.restore(display, current, stock, (x) =>
          report("Restoring and verifying · " + Math.floor(x * 100) + "%", x),
        );
      restored(type);
    } catch (e) {
      restoreScreen(true);
      throw Error(
        e.message + " If writing started, resume with the same two files.",
      );
    }
  });
  button("Cancel", scanScreen, "text");
}
function restored(type) {
  screen(
    3,
    demo ? "Demo restore complete" : "Original firmware verified",
    `<p>${type} firmware and settings match the original backup. The bootloader and user row are unchanged.</p><p>Power down before disconnecting J3. Disconnect the XIAO before returning to the original wiring.</p>`,
  );
}
function download(snapshot = backup, prefix = "") {
  const a = document.createElement("a");
  a.download = "racer4-" + prefix + snapshot.digest.slice(0, 12) + ".r4backup";
  a.href = URL.createObjectURL(new Blob([snapshot.before, snapshot.row]));
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function review(type) {
  if (type === "Display") return verify();
  screen(
    2,
    "Backup verified.",
    `<p>Detected ${type} firmware. Both reads match. Physical layout cannot be detected. Select the saved .r4backup file to confirm you can recover it.</p>
 ${demo ? "" : '<input id="saved" type="file" accept=".r4backup"><label><input id="ab" type="checkbox"> I confirmed A/B layout. Stop for C or unknown hardware.</label>'}<p>The installer fetches the Open DRL v22 base from GitHub and checks its fingerprint. Your firmware never leaves this browser.</p><details><summary>Use a local v22 base file</summary><input id="base" type="file" accept=".bin"></details>`,
  );
  button("Prepare display firmware", async () => {
    if (demo) {
      await simulate("Checking firmware");
      return installScreen(14);
    }
    check($("ab").checked, "Confirm the A/B layout first.");
    const saved = await readBackup();
    check(
      equal(saved.before, backup.before) && equal(saved.row, backup.row),
      "Select the matching backup you just saved.",
    );
    await makeTarget();
    installScreen(plan(backup.before, target).length);
  });
  if (!demo) button("Save another copy", download, "text");
}
async function readBackup(id = "saved") {
  const file = $(id).files[0];
  check(file?.size === size + 512, "Choose the 524,800-byte backup.");
  const bytes = new Uint8Array(await file.arrayBuffer()),
    before = bytes.slice(0, size),
    digest = await hash(before);
  check(
    file.name.includes(digest.slice(0, 12)),
    "The backup filename and contents do not match.",
  );
  return { before, row: bytes.slice(size), digest };
}
async function makeTarget() {
  report("Verifying the v22 base…");
  const src =
    $("base").files[0] ||
    (await fetch(
      "https://raw.githubusercontent.com/Open-DRL-Project/DRL-Racer4/8e33bba1bf783a73dc6af8d0380d3d19af4589df/firmware/baselines/ledc_v22.bin",
      { credentials: "omit" },
    ));
  target = await prepare(
    backup.before,
    new Uint8Array(await src.arrayBuffer()),
    manifest.delta,
  );
}
function recovery() {
  screen(
    2,
    "Resume an interrupted install.",
    `<p>Use the original backup from this board. The installer checks its user row, bootloader and all unchanged blocks. Only interrupted writes from this build are supported.</p><input type="file" id="saved" accept=".r4backup"><details><summary>Local v22 base</summary><input id="base" type="file"></details>`,
  );
  button("Check recovery file", async () => {
    if (demo) return installScreen(3);
    backup = await readBackup();
    await makeTarget();
    const current = await board.scan((x) => report("Checking board", x));
    const remaining = recoveryPlan(backup, current, target);
    backup = current;
    installScreen(remaining.length, true);
  });
  button("Back", scanScreen, "text");
}
function installScreen(count, recover = false) {
  screen(
    3,
    "Install display mode.",
    `<p>Ready to update ${count} blocks. The bootloader and user row stay intact. This replaces the lighting application, including any customizations. Stock v23 settings are converted to v22.</p><p>Keep the board powered and this tab open until verification finishes.</p>`,
  );
  button("Install and verify →", async () => {
    try {
      if (demo) await simulate("Writing and verifying");
      else
        await board.install(
          backup,
          target,
          (x) => report("Installing · " + Math.floor(x * 100) + "%", x),
          recover,
        );
      await verify();
    } catch (e) {
      scanScreen();
      throw Error(
        e.message +
          " If writing started, choose recovery with your original backup.",
      );
    }
  });
  button("Cancel", scanScreen, "text");
}
async function verify() {
  if (!demo) {
    report("Waiting for the LED controller…");
    let ready = false;
    for (let i = 0; i < 10 && !ready; i++) {
      await sleep(1400);
      try {
        await usb.api("control", { cmd: "probe" });
        ready =
          (await usb.api("status")).extended &&
          (await usb.api("fades")).clockOK === 1;
      } catch {}
    }
    check(
      ready,
      "No LED reply. After verification, restart both boards and reconnect over USB.",
    );
  }
  starter();
}
function starter() {
  screen(
    3,
    "Your lights are ready.",
    `<p>The display firmware is responding. Add Eclipse to the first free animation slot, or keep the existing animations. Uploading can take several minutes.</p>`,
  );
  button("Add Eclipse and continue", async () => {
    if (demo) await simulate("Adding Eclipse");
    else {
      const state = await usb.api("status");
      const slot = Array.from({ length: 32 }, (_, i) => i).find(
        (i) => !(state.slots & (1 << i)),
      );
      check(
        slot !== undefined,
        "No free slot. Continue with your existing animations.",
      );
      await usb.api(
        "gif",
        new Uint8Array(await (await fetch("assets/Eclipse.gif")).arrayBuffer()),
        { "X-Slot": String(slot), "X-Replace": "no" },
        (x) => report("Sending Eclipse · " + Math.floor(x * 100) + "%", x),
      );
      await usb.api("control", { cmd: "probe" });
      check(
        (await usb.api("status")).slots & (1 << slot),
        "Check the animation list before retrying.",
      );
    }
    wifi();
  });
  button("Keep existing animations", wifi, "text");
}
function wifi() {
  screen(
    4,
    "Join your Wi-Fi.",
    `<p>Use a 2.4 GHz network you trust. Anyone on it can control the lights. Uploads and updates require pairing.</p>
 <div class="scanRow"><select aria-label="Nearby networks" id="nearby"><option value="">Choose a network or type below</option></select><button id="scan" type="button">Scan networks</button></div>
 <form id="wifiForm"><label>Network name<input id="ssid" autocomplete="off" maxlength="32" value="${demo ? "Demo Wi-Fi" : ""}"></label>
 <label>Password<input id="pw" maxlength="63" type="password" autocomplete="new-password" value="${demo ? "simulated" : ""}"></label></form>`,
  );
  const join = button("Connect to Wi-Fi", async () => {
    check(
      $("ssid").value && $("pw").value.length >= 8,
      "Enter the network name and at least eight password characters.",
    );
    const ssid = $("ssid").value;
    const enc = new TextEncoder();
    check(
      enc.encode(ssid).length <= 32 && enc.encode($("pw").value).length <= 63,
      "Check the network name and password length.",
    );
    if (demo) await simulate("Joining the network");
    else {
      await usb.api("wifi", { ssid: $("ssid").value, password: $("pw").value });
      $("pw").value = "";
      report("Waiting for a network address…");
      for (let i = 0; i < 22; i++) {
        await sleep(1800);
        let s = await usb.api("network");
        if (!s.joining) {
          check(
            s.station && s.connected_ssid === ssid,
            "Could not connect. Check the network details.",
          );
          check(
            /^([0-9]{1,3}\.){3}[0-9]{1,3}$/.test(s.ip),
            "Invalid IP response.",
          );
          deviceIP = s.ip;
          return finish();
        }
      }
      throw Error("Wi-Fi connection timed out.");
    }
    finish();
  });
  const form = $("wifiForm"),
    nearby = $("nearby"),
    scan = $("scan");
  join.type = "submit";
  form.append(join);
  // The shared button handler owns validation, USB transport and busy state.
  const submit = join.onclick;
  join.onclick = null;
  form.onsubmit = (e) => {
    e.preventDefault();
    if (!join.disabled) submit();
  };
  nearby.onchange = () => {
    $("ssid").value = nearby.value;
    $(nearby.value ? "pw" : "ssid").focus();
  };
  $("ssid").oninput = () => {
    nearby.value = $("ssid").value;
  };
  scan.onclick = async () => {
    if (working) return;
    working = true;
    const controls = [...panel.querySelectorAll("button")];
    controls.forEach((b) => (b.disabled = true));
    scan.textContent = "Scanning…";
    report("Looking for nearby 2.4 GHz networks…");
    try {
      for (let i = 0; i < 40; i++) {
        const r = demo
          ? { networks: ["Demo Wi-Fi", "Workshop"] }
          : await usb.api("networks");
        if (r.scanning) {
          await sleep(400);
          continue;
        }
        nearby.replaceChildren(
          new Option("Type a name manually", ""),
          ...r.networks.map((n) => new Option(n, n)),
        );
        nearby.value = $("ssid").value;
        if (nearby.selectedIndex < 0) nearby.selectedIndex = 0;
        report(
          r.networks.length
            ? "Choose a network or enter its name below."
            : "No networks found. Type a name or scan again.",
        );
        nearby.focus();
        return;
      }
      report("Scan timed out. Enter a network name or retry.");
    } catch {
      report(
        "Scan unavailable. Type the network name or update the XIAO to 1.11.0.",
      );
    } finally {
      working = false;
      controls.forEach((b) => (b.disabled = false));
      scan.textContent = "Scan again";
    }
  };
  button(
    "Already connected? Get a pairing PIN",
    async () => {
      if (!demo) {
        const s = await usb.api("network");
        check(s.station, "Join your Wi-Fi first.");
        check(
          /^([0-9]{1,3}\.){3}[0-9]{1,3}$/.test(s.ip),
          "Invalid IP response.",
        );
        deviceIP = s.ip;
      }
      finish();
    },
    "text",
  );
}
function finish() {
  screen(
    4,
    demo ? "Demo complete." : "Your display is online.",
    `<p>Use <code>${host}</code> on your home network for everyday controls. Add it to your phone’s home screen.</p>${demo ? "" : `<a class="primary" href="http://${host}" target="_blank" rel="noopener">Open controls ↗</a><p>Or use ${deviceIP}. Settings uses a self-signed HTTPS certificate.</p>`}`,
  );
  button(
    "Show a five-minute pairing PIN",
    async () => {
      report(
        "Pairing PIN · " +
          (demo ? "123456" : await usb.api("invite", new Uint8Array())),
      );
      setTimeout(() => report(""), 300000);
    },
    "text",
  );
  if (!demo)
    button(
      "Save private Studio pairing file",
      async () => {
        const { cert, token } = await usb.api("studio");
        check(
          cert?.startsWith("-----BEGIN CERTIFICATE-----") &&
            /^[0-9a-f]{64}$/.test(token),
          "Update your XIAO with the 1.11.0 installer first.",
        );
        const link = document.createElement("a");
        link.download = "studio.r4pair";
        link.href = URL.createObjectURL(
          new Blob([JSON.stringify({ cert, token })]),
        );
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
        report(
          "Keep this file private. Move it to private/studio.r4pair in the local Studio folder, then restart Studio.",
        );
      },
      "text",
    );
  button(
    demo ? "Exit demo" : "Disconnect USB session",
    async () => {
      await usb?.close();
      location.reload();
    },
    "text",
  );
}
home();
if (location.hash === "#demo") $("demo").click();
