#!/bin/sh
set -eu
: "${ORIGINAL:?provide path to a verified original backup}"
: "${EXPECTED:?provide path to a verified display image}"
: "${LEDC_BASE:?provide path to the stock v22 base}"
npm test
