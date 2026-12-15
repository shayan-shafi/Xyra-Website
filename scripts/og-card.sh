#!/usr/bin/env bash
# Screenshot the dev-only /og-card page (the real 3D brain) into the link cover.
# Needs `npm run dev` running; pass the port if it isn't 3000. Copy the result
# over src/app/twitter-image.png too (X reads that one).
#   bash scripts/og-card.sh [port] [out.png] [page]
# docs.xyra.dev's cover: bash scripts/og-card.sh <port> public/og/docs.png /og-card/docs
set -euo pipefail
PORT="${1:-3000}"
OUT="${2:-src/app/opengraph-image.png}"
PAGE="${3:-/og-card}"
CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
PROFILE="$(mktemp -d)"
trap 'rm -rf "$PROFILE"' EXIT
"$CHROME" --headless=new --user-data-dir="$PROFILE" --no-first-run \
  --use-angle=swiftshader --enable-unsafe-swiftshader --hide-scrollbars \
  --window-size=1200,630 --force-device-scale-factor=2 --virtual-time-budget=6000 \
  --screenshot="$(cd "$(dirname "$OUT")" && pwd)/$(basename "$OUT")" "http://localhost:$PORT$PAGE" >/dev/null 2>&1
echo "wrote $OUT"
