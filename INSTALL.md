# Racer4 wall display • illustrated installation

[Open the installer](https://protocol113.github.io/racer4-display/) · [Motion Studio](https://protocol113.github.io/racer4-display/studio.html) · [Recovery](#recovery)

**Independent hardware test build.** Start with **Try the demo** in desktop Chrome or Edge. It simulates a complete conversion. No drone is needed. The separate prototype has run on a real drone. The public browser programmer, electrical installation and interrupted-write recovery still need spare-board testing. A failed write may require a separate programmer. If losing your only controller would be unacceptable, stay in the demo.

## 1. Inventory and compatibility

- One Racer4 with its original power distribution board (PDB), LED controller (LEDC), arm lights, spine lights and undamaged original lighting power path. The flight controller (FC), video gear, motors and propellers are unnecessary. Do not update the FC or EC.
- **Seeed Studio XIAO ESP32-C3, 4 MB**, its antenna, USB-C data cable, computer with a direct USB port and trusted 2.4 GHz Wi-Fi. The installer erases the dedicated XIAO. No other ESP variant is supported.
- Five-position prewired locking plug matched to **J3**. The prototype used a nominal 1 mm pitch lead. Verify 4 mm across four center intervals, housing width, latch and key against your board before purchase. The exact manufacturer series is unverified. Several incompatible connectors share this pitch. Do not force a generic JST lead.
- Matching precision drivers, plastic spudger, labeled screw trays, camera, multimeter, fine soldering iron, electronics solder, flux, cutters, heat shrink, insulation, strain relief and nonconductive mounting hardware. Use eye protection and fume extraction.
- Separate USB-C power for the XIAO and a stable, correctly rated supply for the original drone power input. Check voltage and polarity against your own labeled equipment. No universal supply rating or always-on wall power conversion has been verified. If uncertain, stop before applying power. Never leave a flight battery powering an unattended display.

**Compatibility gate.** Look for DRL-R4-EA-LCC-03 V8 and an original A/B lighting system. The V8 marking identifies the PCB only. The [Open DRL firmware project](https://github.com/Open-DRL-Project/DRL-Racer4/tree/main/firmware) associates stock v22 with A/B and v21 with C. A known unmodified stock v22 installation is supporting evidence. For v23 or replaced boards, check the original unit's variant records or a known-good A/B configuration. There is no verified visual discriminator here. You can read and save a V8 backup before deciding. **Stop before writing if C, unknown, or hardware and firmware disagree.** The installer supports recognized stock v22/v23 images and selected existing project builds only.

## 2. Unbox and open

![Access sequence, schematic](guide/stack.svg)

1. Photograph every side and inventory missing fasteners, broken mounts, bent pins, loose hardware and damaged wires. Auction units vary. Keep damaged or swollen batteries disconnected. Do not power a unit with unknown shorts or exposed conductors.
2. Remove the battery and USB leads. Remove all propellers, keeping nuts and washers labeled by motor. Disconnect motor power at removable ESC connections if fitted. If isolation requires cutting or desoldering a live power path, stop and have it isolated on the bench. Keep the display non-flying.
3. Put the frame on a nonconductive mat with the camera toward you. Inspect both sides for shell fasteners, including recessed ones. Remove only the fasteners retaining the cover. Record each location and length on a paper outline. Some shells arrive loose. This is an access sequence, not a verified screw map for every shell.
4. Lift the cover a few millimeters. Check underneath for the spine lead, antenna wires and other tethers. Photograph both ends before disconnecting. Grip plug housings. Release latches and pull in the mating direction. If a corner resists, check for another screw or tether. Set the cover beside the frame.
5. Find the small two-mount-hole LEDC seated on the PDB. One side has a square Atmel SAMD51 chip and a socket labeled USB. The other has a microSD socket, a small multi-contact board connector J2 and **J3 beside the card socket**. No card is needed. Leave the PDB and its lighting wiring in place. Remove unrelated modules only if they obstruct access, with their harnesses labeled.
6. If J3 is accessible, leave the LEDC seated. Otherwise photograph the stack and spacer order, remove its retaining hardware and lift the board evenly at both ends, perpendicular to J2. Never pry against parts. Fit the J3 plug while unpowered, align J2 exactly over its mate, press evenly over the connector and reinstall the original spacers. Stop if it rocks or will not seat flush.

## Upgrading to 1.11.0

Check the bridge version at `http://YOUR-HOST/api/status`. Keep the original stock backup and the new pre-upgrade backup separately.

- **1.9.9, 1.9.10 or 1.10.3 public Display bridge** — Use the paired Settings page to install the [public C3 application](https://protocol113.github.io/racer4-display/build/firmware.bin) over Wi-Fi. Check for `1.11.0-display` after reboot. Keep the existing identity and pairing. Do not run new-board setup.
- **1.11.0-display** — Choose **Already installed** in the [USB installer](https://protocol113.github.io/racer4-display/). Follow the bench wiring and backup steps below to update the LED controller too. The new companion adds the four-zone renderer. A C3 update alone leaves the older paired mapping in place.
- **0.1.0-display** — Save settings first. With power off, disconnect the XIAO from J3 and perform a fresh XIAO installation. This replaces its identity and network settings. OTA cannot add the required loop partitions. Reconnect using the steps below and pair again.

Install the [matching Studio package](https://github.com/protocol113/racer4-display/releases/download/v1.11.0-rc1/Racer4-Studio-1.11.0-rc1.zip) in a fresh directory. Copy your private pairing file and projects locally and restart the helper and MCP client.

Do not install the public C3 application over a private prototype or use this version to resume a different installer version. For an interrupted write, use the exact installer that started it.

## 3. Install the bridge before wiring

1. Leave the XIAO disconnected from the drone. Press the antenna connector straight onto its socket. Open the [installer](https://protocol113.github.io/racer4-display/) in a normal Chrome or Edge window. Close serial monitors.
2. Choose **Set up a new XIAO**, check the erase acknowledgment, choose **Choose XIAO and install** and select the Espressif USB device. If absent, use a known data cable. Hold BOOT, tap RESET, release BOOT and retry. Unplug other development boards if the port is ambiguous.
3. Wait for the wiring screen. If using an already installed 1.11.0 community bridge, choose **Already installed** to preserve its keys and settings. Stop if your device has the older private prototype firmware. It has a different identity format.
4. Unplug USB and remove all drone power. Keep the installer open.

## 4. Solder the harness

![J3 to XIAO solder pad diagram](guide/wiring.svg)

Orient the LEDC with the microSD socket facing you, its card opening left and J3 below it. Pin 1 is the end closest to the printed **J3** and dot. Count along the solder tails away from the dot. The loose plug viewed from its face can reverse this order. Verify every conductor by continuity before trusting a color.

| J3 | Prototype color | Function | XIAO pad with USB-C at top |
|---|---|---|---|
| 1 | Orange | LEDC 3.3 V rail | **No connection**. Insulate the end separately |
| 2 | Black | Common ground | GND, right side second from top |
| 3 | Purple | RESETN | D4 / GPIO6, left fifth |
| 4 | Blue | SWCLK | D3 / GPIO5, left fourth |
| 5 | Green | SWDIO | D2 / GPIO4, left third |

The XIAO uses these same SWD wires for programming and everyday control. The LEDC USB socket and UART are unused. [Seeed's pin table](https://wiki.seeedstudio.com/XIAO_ESP32C3_Getting_Started/) identifies 3V3 as an output. Leave both XIAO power pads empty. Do not join the two regulators.

1. Temporarily seat the plug in J3 with all power off. Label leads with tape by probing each exposed connector tail and the corresponding loose end. Confirm J3-2 against a known ground. Unplug the harness.
2. Trim to reach with a small service loop. Strip about 2 mm, twist and lightly tin each wire. Tin the four edge pads. Hold each conductor against its pad and heat just until solder flows. Let cool before moving it. No soldering on the LEDC is required.
3. Inspect under magnification. Check each of the four paths end to end. Check for unintended shorts between neighbors and to ground. Check that orange cannot touch copper. Secure the insulated bundle to the mount, leaving slack at the plug.
4. Seat J3 with the key aligned. Recheck that this is the microSD side. Keep bare pads away from carbon and metal. Connect USB-C to the XIAO, then apply steady original PDB power. The XIAO alone cannot power the LEDC through this harness.

## 5. Back up and install the LEDC application

1. Choose **Connect the installed bridge** and select the XIAO again without holding BOOT. Confirm V8 and choose **Check board and save backup**. Wait for two matching reads.
2. Save the 524,800-byte **.r4backup** file. Preserve the generated filename and make a second private copy. It holds 512 KiB internal flash plus the 512-byte user row. External animation storage is separate. Never post a backup, device key, PIN or network password in an issue.
3. Read the identified firmware. Confirm A/B only if established in step 1. Select the same saved file. Choose **Prepare display firmware**. The browser fetches and verifies the [pinned stock base](https://raw.githubusercontent.com/Open-DRL-Project/DRL-Racer4/8e33bba1bf783a73dc6af8d0380d3d19af4589df/firmware/baselines/ledc_v22.bin). If blocked, save that exact file and select it under the local base option. A UF2 or XIAO binary cannot substitute.
4. Review the changes. A v23 installation becomes a modified v22 application with migrated settings. Choose **Install and verify**. Disable computer sleep and keep both supplies attached until readback and the live controller and mixer checks succeed. Do not reload or open another serial session.
5. Choose **Add Eclipse and continue** for a first animation in a free slot. Keep existing GIFs if storage is full. Confirm the spine and arms visibly animate. Small constant status lights near the body do not count.

## 6. Pair and customize

Choose **Scan networks** and select a nearby network. For a hidden network, enter the exact name manually. Enter the password and press Enter or click **Connect to Wi-Fi**. Use **Scan again** to refresh the list. The XIAO does the scan, so it shows networks reachable from the display. To change networks later use the same options in paired Settings.

1. Save the displayed device name and IP. Open controls on the same network. If .local fails, use the numeric address. The device runs its own control page. The GitHub site does not control the lights remotely.
2. Choose **Show a five-minute pairing PIN** over USB. Open Settings on your display. It uses self-signed HTTPS. Verify the address against the USB installer before accepting the device certificate. Enter the PIN. A new pairing replaces the old one. If expired, reconnect through **Already installed → Manage Wi-Fi or get a pairing code**.
3. Start at low brightness. Compare Off and On, then try 128 out of 255. Test two GIFs, change the dwell time and start cycling. The controller's independent loop and the bridge's saved playlist are separate. Choose the bridge playlist to control order.
4. In [Motion Studio](https://protocol113.github.io/racer4-display/studio.html) choose a scene, edit layers and export. Save the editable project separately. In the paired device page choose **Upload animation**, select the 42 × 13 GIF, choose a free slot from 0–31, leave replacement unchecked and choose **Send GIF**. Wait for success. Select the slot to test it. In **Saved playlist** enter occupied slot numbers separated by commas, save and start cycling. [Studio reference](STUDIO.md) · [Local automation and Home Assistant](README.md#smart-controls).
5. Keep the controller on a trusted LAN. Anyone with network access can operate basic controls. Never forward ports. For a bridge update use only a matching community C3 application file in **Update C3 firmware**. LEDC changes require the USB installer. Do not feed it a merged image, backup, bootloader or another ESP model's firmware.

For direct Wi-Fi animation editing, choose **Save private Studio pairing file** before disconnecting USB. Follow [local Studio setup](STUDIO.md#local-wi-fi-preview). You can return through **Already installed → Manage Wi-Fi or get a pairing code → Already connected** to save another copy.

## 7. Reassemble and mount

Turn both supplies off before moving wiring. Secure the insulated XIAO clear of the PDB, keep the antenna clear of carbon, leave USB accessible and protect the cable exit. Reconnect the spine and lighting plugs. Test-fit the shell without screws, checking for trapped leads. Reinstall each original screw in its recorded hole. Keep props off and motors isolated. Support the structural frame on a rated mount with strain relief and a secondary restraint. Never hang it by the shell or wiring.

Before hanging, run a supervised restart with both supplies, confirm automatic playback, Wi-Fi reconnect, brightness and independent Off/On response. Check for resets, hot connectors, odor or flicker. Disconnect power if anything is abnormal. The prototype's single-rail supply and unattended operation are outside this test build.

## Restore original firmware

This experimental USB tool returns a supported Display or Display 0.1 LED controller to the stock v22 or v23 firmware and internal settings in its own original backup. The XIAO and external animation storage stay unchanged. Wi-Fi lighting control stops. This does not restore flight capability.

1. Follow the [bench wiring](BENCH.md) with props removed, motors isolated and steady power. Close Studio. Connect the installed XIAO by USB. Choose **Already installed? Connect over USB** and then **Restore Original Firmware**.
2. Select the original stock `.r4backup` with its original filename. Confirm the V8 A/B layout and same-board origin. The backup format has no unique chip ID. Matching bootloader and user row alone cannot prove ownership. Stop if you are unsure.
3. Choose **Check board and files**. Save the new `racer4-pre-restore-…r4backup` separately. It contains the current Display firmware. Select that same file when prompted so the installer can verify it.
4. Check the stock version. Confirm replacement and click **Restore and verify**. Keep power connected until **Original firmware verified** appears. The installer compares the entire internal flash and user row before resetting. Power down before disconnecting J3 and the XIAO.
5. If interrupted, reconnect and choose **Restore Original Firmware → Resume interrupted restore** with the same installer build. Select the original stock file first and the pre-restore Display file second. The installer checks the write order and remaining blocks. Stop on any mismatch. Keep both files private.

## Recovery

| Symptom | Action |
|---|---|
| No serial chooser | Use desktop Chrome or Edge over HTTPS, close other tabs using USB, change the cable and retry BOOT only for a new XIAO. |
| Bridge present, LEDC silent | Power down. Recheck J3 orientation, ground, reset, data versus clock, J2 seating and PDB power. |
| Unknown firmware, protected chip or mismatch | Keep the backup. Stop. Never erase or unlock the SAMD51. |
| LEDC write interrupted | Keep stable power. Reconnect via Already installed, choose **Recover an interrupted install**, supply the original same-board backup and use the same build. It only resumes recognized changes. It cannot restore arbitrary stock images. |
| Controls work but lights stay dark | Check brightness, a populated slot, the spine harness and PDB supply. Test Eclipse. A dim spot near the body may be a status indicator. |
| GIF rejected | Re-export in Studio, check the 65,535-byte limit and use a free slot. |
| Lost pairing or changed network | Use USB and the installed-bridge path for a fresh PIN or Wi-Fi credentials. |

For a test report include board marking, firmware label, browser, build, failed step and exact error after redacting personal data. [Open an issue](https://github.com/protocol113/racer4-display/issues/new).
