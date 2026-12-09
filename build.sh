#!/bin/sh
# Builds the Chrome Web Store upload: dist/salarylens-<version>.zip
# Only the files the extension needs, with manifest.json at the top level.
set -e
cd "$(dirname "$0")"

VERSION=$(python3 -c "import json; print(json.load(open('manifest.json'))['version'])")
OUT="dist/salarylens-$VERSION.zip"

# Every script must parse before it ships.
for f in src/*.js content/*.js common/*.js popup/*.js options/*.js; do
  node --check "$f"
done

mkdir -p dist
rm -f "$OUT"
zip -qrX "$OUT" manifest.json icons common content src popup options \
  -x '*.DS_Store' -x '*/.*'

echo "Built $OUT"
unzip -l "$OUT" | tail -n 1
