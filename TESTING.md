# Tester build verification

The public 1.11.0-display build uses the same LEDC application bytes as the paired prototype. Its C3 image differs to support per-owner credentials and a separate loop partition. The 1.9.9 public browser installer flashed a real spare 4 MB XIAO ESP32-C3. USB identity, TLS self-test, pairing export and a Wi-Fi join were observed. The spare also accepted the 1.9.10 application via USB, retained its pairing identity, passed the TLS self-test and returned nearby SSIDs. The public LEDC programming and interrupted-write tests still use simulated hardware. [Hardware playback measurements](PERFORMANCE.md) are from the existing prototype.

## Stock restore tests

Run `node tests/restore.js` with the built local installer served at http://127.0.0.1:4184/ and the pinned v22 baseline available. This Chrome test simulates the USB bridge, checks the backup download and file selection, rejects the wrong files and compares the restored flash byte for byte. It uses no physical board. The memory-port suite also checks both v22 and archived v23 with the optional fixtures, interruption after erase, stale reads, locked regions, failed CPU halt and mismatched user rows. A real stock restore and boot check are still pending.

## Completed locally

- Built the C3 firmware and SAMD51 application. The unpersonalized companion matched the reference candidate SHA-256 in scripts/site.js.
- Tested an archived v23 read against the previously prepared display image. Only the two intentionally preserved brightness bytes may differ. Tested a stock v22 baseline, invalid firmware, bootloader protection, full-image verification and a stale backup.
- Simulated page writes and a readback failure. Checked recovery planning for interrupted and unrelated changes.
- Checked large firmware checksums, USB frame splitting and CRC, two independent TLS key pairs and the identity page offset in the generated partition table.
- Ran Chrome installer tests at 390 and 1280 pixels, a simulated serial Wi-Fi join and PIN exchange, and mocked portal controls at 390 and 1024 pixels.

For optional full tests set ORIGINAL to a raw, verified v23 main-flash read, EXPECTED to a known-good companion image and LEDC_BASE to the stock v22 base. Use absolute paths outside Git. Run scripts/check-local.sh. Without these inputs some tests skip. The build always checks the identity, loop and core dump offsets and sizes. With LEDC_BASE and built artifacts, the tests also check the browser flash plan, corrupted downloads, simulated erase and page writes, lock rejection and recovery after interruption. Use EXPECTED from a previously verified four-zone 1.11.0 conversion of the same board.

## Required before recommending hardware installs

1. Use a spare XIAO. Test browser erase, install, reconnect, unique identity, TLS, PIN expiry and Wi-Fi persistence. Verify no prior settings survive a fresh install. Repeat with a second unit on the same network.
2. Confirm the exact connector series, board orientation, variant detection and power budget. Photograph the verified harness. Qualify a permanent power arrangement separately from USB bench power.
3. Test read-only backup on spare boards with independent checksums. Verify rejection of unexpected layouts and locked flash. Validate the new browser NVM programmer, reset behavior, recovery after interruption and independent restore before recommending installation.
4. Test the real display and starter GIF, original animation retention, long uploads, power cycle, brightness, playlist, MQTT discovery, HTTP tools, OTA and rollback. Confirm that reassembly leaves USB recovery accessible.
5. Have a new owner try a clean installation. Review licensing, source delivery and third-party notices. Do not distribute stock firmware, tester backups or generated credentials.

## First independent test

1. Run the demo to the sample PIN without plugging in any board. Verify the studio plays a scene on Flight, Underside and Overhead, then exports a GIF.
2. On a dedicated XIAO, test the first stage alone. Confirm normal USB reconnection after reset. Stop before wiring if detection fails.
3. For spare hardware only, follow [INSTALL.md](INSTALL.md). Record the board marking, detected profile, backup byte count and final verification result. Do not attach the backup.
4. Compare LEDC Off with Eclipse. Look for motion along the spine and out toward the motors. Ignore fixed status lights near the body. Check all arms directly. Save two occupied slots, start cycling, power-cycle and report what persists.
5. In Settings, check that an expired PIN fails and a fresh one pairs. Report problems with browser and OS version, a redacted error and step number.

The community image uses paired arm channels. The experimental split-arm and crossfade builds are excluded. Physical LED order within a group remains unknown.

## 1.11.0 RC1 checks

The release checks include upgrading the previous paired mixer while retaining brightness, reconstructing the companion from the public delta, checking the build manifest, validating MCP music tool discovery, rendering different front and rear patterns, and switching Studio views in desktop and mobile Chrome. In the unpaired browser suite the helper returns HTTP 503 for device status. No physical device is required. The release packages exclude personal scores, test recordings and owner credentials.
