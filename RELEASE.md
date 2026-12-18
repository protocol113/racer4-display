# 1.11.0-display RC1 hardware test release

This candidate targets a 4 MB XIAO ESP32-C3 and a DRL R4 EA LCC 03 V8 with the A/B LED layout. The bridge uses J3 for both installation and playback. The LEDC handles 12-step crossfades. Saved Studio playback targets 25 updates per second. Live preview uses RAM and targets 20 frames per second.

## Before publishing

1. Follow [the clean build instructions](README.md#developer-setup) from a fresh checkout. Run the optional archived-board checks in [TESTING.md](TESTING.md) with private fixtures outside the checkout. Run the browser suite against the built site. Record which checks skipped.
2. Review the [spare-board checklist](TESTING.md#required-before-recommending-hardware-installs). Until those checks pass, label any tester distribution as experimental. The paired drone runs a different bridge build. Keep production and prototype binaries separate.
3. Check the GitHub account, repository name and default branch against the links in README.md, INSTALL.md and web/index.html. The proposed destination is protocol113/racer4-display on main. Review attribution and licensing before distribution.
4. From a clean source tree, run the following with a fresh destination outside the repository.

```sh
./scripts/package-site.sh ../site
./scripts/package-studio.sh ../studio
git archive --format=zip --prefix=racer4-display/ -o ../source.zip HEAD
```

5. Publish only the contents of site to Pages after approval. Include the matching source archive, Studio folder as a zip and checksums with the release. Keep the empty Studio private folder. Check installer, Studio, pattern viewer and guide links from the deployed subdirectory. Verify the pinned stock download in a clean browser.
6. Never include local pairing files, backup images, flash dumps, credentials, raw stock firmware, node_modules or entire build folders. The installer manifest contains a delta. The installer fetches and verifies the base separately.

## Compatibility

The public C3 expects a 4 KiB device identity at 0x3d0000 followed by two 64 KiB loop banks. OTA cannot change this layout. Only 0.1.0 needs a fresh USB installation for this migration. Update the later compatible public bridges over Wi-Fi. Follow [the upgrade guide](INSTALL.md#upgrading-to-1110) before changing hardware. The LEDC application fingerprint excluding bootloader and settings is `f445f6fc971c62d1a7afa62d0d69fd4bf092fc013002cb1790f7779475fddd23`. The complete image varies by owner.

## 1.11.0 RC1 distribution

This build includes the four-zone companion, C3 microphone feedback, Room and Wall layers, the local music worker and the MCP server. Standard GIFs keep the paired arm layout. Both firmware updates are needed for four-zone playback.

For GitHub Pages only, set R4_PROMO to the absolute path of the approved web MP4 when running package-site.sh. This includes watch.html, its poster and the video. Leave it unset for offline packages. The full-resolution demo is a separate release asset. Do not redistribute the soundtrack or personal recordings as project files.
