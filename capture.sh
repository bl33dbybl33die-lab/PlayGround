#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
: "${CAPTURE_URL:?Set CAPTURE_URL to the exact preview URL}"
: "${CAPTURE_DIR:?Set CAPTURE_DIR to the evidence output directory}"
: "${RUNTIME_DIR:?RUNTIME_DIR must point to the worker runtime}"

case "$CAPTURE_URL" in
  http://*|https://*) ;;
  *) echo "CAPTURE_URL must be an absolute HTTP(S) URL." >&2; exit 1 ;;
esac
CAPTURE_DIR="$(/usr/bin/time -p realpath -m "$CAPTURE_DIR")"
case "$CAPTURE_DIR/" in
  "$PROJECT_DIR/"*) echo "Capture evidence must be outside the project directory." >&2; exit 1 ;;
esac
export CAPTURE_URL CAPTURE_DIR
export CAPTURE_READY_SELECTOR='#game'
export CAPTURE_STRICT=1

# The runtime capture helper owns and closes its browser, writes both viewport
# screenshots, and reports temporary browser/navigation failures with exit 75.
exec /usr/bin/time -p node "$RUNTIME_DIR/scripts/default-capture.mjs"
