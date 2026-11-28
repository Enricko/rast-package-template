#!/usr/bin/env bash
# Package the example web page app into reproducible archives (one per host
# target; the files are architecture-independent HTML/CSS/JS) plus SHA256SUMS.
#
#   examples/notes-app/build.sh <out-dir>
set -euo pipefail

OUT=${1:-dist}
HERE=$(cd "$(dirname "$0")" && pwd)
ID=$(sed -n 's/^[[:space:]]*"id": "\([^"]*\)".*/\1/p' "$HERE/package.json" | head -n 1)
VERSION=$(sed -n 's/^[[:space:]]*"version": "\([^"]*\)".*/\1/p' "$HERE/package.json" | head -n 1)
TARGETS="linux-x86_64 linux-aarch64"

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT

PKG="$ID-$VERSION"
STAGE="$WORK/stage/$PKG"
mkdir -p "$STAGE/web"
cp "$HERE/web/index.html" "$HERE/web/styles.css" "$HERE/web/app.js" "$STAGE/web/"
cp "$HERE/icon.svg" "$STAGE/icon.svg"
cp "$HERE/../../LICENSE" "$STAGE/LICENSE"

mkdir -p "$OUT"
: > "$OUT/SHA256SUMS"
for TARGET in $TARGETS; do
  ARCHIVE="$OUT/$PKG-$TARGET.tar.gz"
  tar --sort=name --owner=0 --group=0 --numeric-owner --mtime=@0 -C "$WORK/stage" -cf - "$PKG" | gzip -n -9 > "$ARCHIVE"
  (cd "$OUT" && sha256sum "$PKG-$TARGET.tar.gz") >> "$OUT/SHA256SUMS"
done
cat "$OUT/SHA256SUMS"
