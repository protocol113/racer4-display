#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p ledc/build
export LEDC_BASE="${LEDC_BASE:-$PWD/ledc/build/stock.bin}"
if [ ! -f "$LEDC_BASE" ]; then
 curl -fsSL https://raw.githubusercontent.com/Open-DRL-Project/DRL-Racer4/8e33bba1bf783a73dc6af8d0380d3d19af4589df/firmware/baselines/ledc_v22.bin -o "$LEDC_BASE"
fi
python3 ledc/build.py
pio run -d bridge
npm run build
npm test
