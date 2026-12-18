# 1.9.10-display hardware test release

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

The public C3 expects a 4 KiB device identity at 0x3d0000 followed by two 64 KiB loop banks. OTA cannot change this layout. Use a fresh USB installation for migration from the earlier public bridge. Follow [the upgrade guide](INSTALL.md#upgrading-to-1910) before changing hardware. The LEDC application fingerprint excluding bootloader and settings is `3b87dee6868a3b08659c60554c2e67f3faa050b303128b678b21f9034ef9fcdb`. The complete image varies by owner.
