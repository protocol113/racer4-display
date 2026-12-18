#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
dest=${1:?Pass a new output directory}
mkdir "$dest"
mkdir "$dest/build"
cp web/*.html web/*.css "$dest/"
cp -R web/assets "$dest/"
cp web/build/app.js web/build/studio.js web/build/viewer.js "$dest/build/"
cp web/build/bootloader.bin web/build/boot_app0.bin web/build/partitions.bin web/build/firmware.bin web/build/manifest.json "$dest/build/"
cp LICENSE NOTICE guide/NOTICES.txt "$dest/"
touch "$dest/.nojekyll"
