#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
for test in browser.js provision.js portal.cjs patterns.js studio.js; do
  node "tests/$test"
done
python3 tests/validate-gifs.py web/assets/*.gif web/build/test-edit.gif
