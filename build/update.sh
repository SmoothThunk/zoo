#!/bin/sh
# Regenerate the Complexity Zoology pages (site/zoology/) from the Complexity Zoo.
#
#   build/update.sh            pull the current Zoo, report what changed since the last pull, rebuild everything
#   build/update.sh --no-pull  rebuild from the sources already in build/sources (e.g. after editing build/data.py)
#
# Steps:
#   build/pull_zoo.py     Zoo wiki -> build/sources (entries, references, revision of each page); prints new
#                         classes, edited entries and new references since the last pull
#   build/build.py        checks every relation in build/data.py against the sources -> build/out/data.json
#   build/zoology.mjs     Graphviz layout -> site/zoology/{index,diagram,relations}.html and diagram.svg
#   build/zoology-pdf.sh  headless Chrome -> site/zoology/diagram.pdf
#
# Relations are curated: a change the Zoo reports reaches the pages once it is added to build/data.py.
# Needs uv, node and npm; Chrome or Chromium for the PDF (skipped if not found; set CHROME to its path).
set -e
cd "$(dirname "$0")/.."

pull=1
case "${1:-}" in
  --no-pull) pull=0 ;;
  "") ;;
  *) echo "usage: build/update.sh [--no-pull]" >&2; exit 2 ;;
esac

[ -d build/tools/node_modules/@hpcc-js/wasm-graphviz ] || npm install --prefix build/tools --no-audit --no-fund

[ "$pull" = 1 ] && uv run python -I build/pull_zoo.py

status=0
out=$(uv run python -I build/build.py 2>&1) || status=$?
echo "$out" | grep -E '^(PROBLEM|classes)' || true
warns=$(echo "$out" | grep -c '^WARN' || true)
[ "$warns" = 0 ] || echo "$warns warnings: relations whose cited Zoo entry does not visibly name the other class (uv run python -I build/build.py lists them)"
if [ "$status" != 0 ]; then
  echo "build/build.py found problems (above); fix build/data.py and run again. Pages not regenerated." >&2
  exit 1
fi

node build/zoology.mjs
sh build/zoology-pdf.sh
echo "Done: open site/zoology/diagram.html or site/zoology/relations.html to look."
