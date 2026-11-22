#!/bin/sh
# Renders build/out/diagram-print.html to site/zoology/diagram.pdf with headless Chrome or Chromium.
cd "$(dirname "$0")/.." || exit 1
chrome=""
for c in "${CHROME:-}" "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" \
         "/Applications/Chromium.app/Contents/MacOS/Chromium" \
         "$(command -v google-chrome || true)" "$(command -v chromium || true)" "$(command -v chromium-browser || true)"; do
  if [ -n "$c" ] && [ -x "$c" ]; then chrome=$c; break; fi
done
if [ -z "$chrome" ]; then
  echo "No Chrome or Chromium found: site/zoology/diagram.pdf not regenerated (set CHROME to its path)." >&2
  exit 0
fi
"$chrome" --headless=new --disable-gpu --no-pdf-header-footer --virtual-time-budget=3000 \
  --print-to-pdf="$PWD/site/zoology/diagram.pdf" "file://$PWD/build/out/diagram-print.html" 2>/dev/null
echo "site/zoology/diagram.pdf written"
