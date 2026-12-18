# Racer4 Display

**1.9.10 hardware test build · [Open the installer and try the demo](https://protocol113.github.io/racer4-display/) · [Read the illustrated conversion guide](INSTALL.md) · [Open Motion Studio](https://protocol113.github.io/racer4-display/studio.html)**

Turn a compatible DRL Racer4 into a stationary Wi-Fi light display. Design animations, upload GIFs, set brightness and automate playback. The XIAO ESP32-C3 talks directly to the original LED controller. No flight controller firmware changes are needed.

![Racer4 flight view](web/assets/Racer4.svg)

**New here?** Start with the browser demo. The original prototype works on one drone. The community installer and its recovery path still need independent testing on spare hardware. Do not use a one-of-a-kind controller for first testing. [Test checklist](TESTING.md) · [Animation guide](STUDIO.md)

## What ships in 1.9.10

The browser installer builds the LEDC image on your computer. The controller blends legacy GIFs, saved Studio loops and live preview in both directions. The XIAO stores one Studio loop in alternating flash banks and sends live preview frames through RAM. The local helper provides [Wi-Fi editing](STUDIO.md), [agent scripting](AGENT.md) and playback statistics. See [prototype measurements](PERFORMANCE.md) and the [release checklist](RELEASE.md).

To undo a conversion, use [Restore Original Firmware](INSTALL.md#restore-original-firmware) with the original stock backup from that board. Restore has been tested in simulation only.

## Owner experience

Use desktop Chrome or Edge on a computer with USB. The installer should be served over HTTPS or loopback. Once the installer is running, owners need no compiler, Python, separate programmer or command line.

1. Connect a dedicated 4 MB Seeed XIAO ESP32-C3 with a USB data cable. New setup erases that XIAO. Use **Already installed** for a matching 1.9.10 community bridge. See [upgrading](INSTALL.md#upgrading-to-1910) for earlier builds.
2. Follow the wiring screen with all power removed. Use the V8 controller and A/B layout only. See [Bench wiring](BENCH.md).
3. Select the bridge again. Save the controller backup and select the same file when prompted. Keep the filename intact. The file contains internal flash and the user row. External animation storage is separate.
4. Review the proposed changes. Keep the tab open and both devices powered. The installer compares two reads, checks the target again, writes changed blocks and verifies the final image. It checks for a live display reply before offering Eclipse in a free slot.
5. Choose **Scan networks** and select your 2.4 GHz network, or type its name. Enter the password and press Enter or click **Connect to Wi-Fi**. Bookmark the address shown at the end. Each controller gets its own name. Use the pairing PIN for settings and updates. For direct Wi-Fi preview, choose **Save private Studio pairing file** and follow [Studio setup](STUDIO.md#local-wi-fi-preview).

The first install fetches a pinned Open DRL base from GitHub. A local file is also supported. Firmware composition, backup, key creation and Wi-Fi setup run locally. The installer never posts a backup or Wi-Fi credentials to a server.

## Developer setup

Use Node 22 or newer, npm, Python 3, PlatformIO, and Arm GNU Toolchain 14.3.Rel1. Set ARM_BIN to its bin directory if needed. The mixer uses xPack ARM GCC 12.3.1. Install it with the PlatformIO command below or set MIX_BIN to its bin directory. The two compiler versions reproduce the verified application code. Use an absolute LEDC_BASE path for a local stock v22 binary. BOOT_APP can override the Arduino boot_app0.bin path.

```sh
npm ci
pio pkg install --global --tool platformio/toolchain-gccarmnoneeabi@1.120301.0
./scripts/build.sh
npm start
```

Open http://127.0.0.1:4184. The server listens only on this computer. Keep it running during setup. To test with local Chrome, run `./scripts/test-browser.sh` in another terminal. See [verification notes](TESTING.md) for fixture tests and remaining work.

The C3 uses PlatformIO's ESP32-C3 target and a reserved identity page at 0x3d0000. The loops occupy 0x3d1000 through 0x3f0fff. Do not format the identity partition. USB reflashing from scratch replaces identity and settings. OTA uses the application binary only. The old private prototype has a different credential layout and is not an OTA migration target.

## Smart controls

Only use a trusted local network. Anyone with access to the HTTP endpoint can read status and control lighting. Keep it off the public internet. Settings use a self-signed HTTPS certificate and a single remembered browser pairing. USB access grants administration, including LED board programming. Keep physical access private.

Replace HOST with the name shown after setup. Slots start at zero. Brightness runs from 0 to 255.

```sh
curl http://HOST/api/status
curl -H 'Content-Type: application/json' -d '{"cmd":"brightness","value":128}' http://HOST/api/control
curl -H 'Content-Type: application/json' -d '{"cmd":"cycle","seconds":20,"shuffle":true}' http://HOST/api/control
```

Other commands include on, off, next, resume and play with a slot. Resume returns to the LED controller’s independent loop. For Home Assistant, configure a dedicated MQTT account in Settings. Discovery publishes under homeassistant/light/DEVICE/config. MQTT uses plaintext on the LAN. No cloud service is required.

## Project layout and attribution

- web contains the installer, Web Serial transport, image preparation and seven original effects.
- bridge contains the XIAO firmware, its control page, USB programming transport, OTA and MQTT.
- ledc contains the SAMD51 companion source and patch builder.
- tests contains simulated device checks and optional offline image comparisons.

Based in part on [Open DRL Racer4](https://github.com/Open-DRL-Project/DRL-Racer4). See the upstream [NOTICE](NOTICE) and [AGPL version 3](LICENSE). Keep stock firmware, personal backups, board identities, private credentials and original DRL artwork out of Git. See [third-party notices](guide/NOTICES.txt).

## Preview patterns

Open [the LED pattern viewer](https://protocol113.github.io/racer4-display/patterns.html) in a browser. Drop a 42 × 13 GIF up to 65,535 bytes onto the drone. Pause or scrub to compare the source and simulated LEDs. Race mode samples 25 rows. Full grid shows all 39 spine columns. The next two columns feed the arm pairs, and column 41 is unused. The model assumes column 39 on the viewer's left. Actual arm orientation, optics and brightness need physical comparison. Previewing never uploads the file. Run `node tests/patterns.js` with the server running to test both layouts.

## Packaging the browser site

Use `./scripts/package-studio.sh /tmp/racer4-studio` for the local helper and editor package. Include the empty private folder in the archive. Owners need Node.js 22 or newer and npm for this optional package. The browser installer itself works without Node.

After a successful build run `./scripts/package-site.sh /tmp/racer4-site` with a fresh destination. Serve that directory as a static HTTPS site. Keep the matching source revision and dependency notices with it. Never publish the entire build directory, which may contain test artifacts. The firmware for bridge OTA is [the C3 application only](https://protocol113.github.io/racer4-display/build/firmware.bin).
