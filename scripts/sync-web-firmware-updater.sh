#!/bin/sh
# Copy zmk-feature-web-firmware-updater's web parts (web/src/core: the USB update without a screen) into src/lib/web-firmware-updater/.
# Edit them there (in the module) and copy again; do not edit the copies here.
#   WEB_FIRMWARE_UPDATER_DIR=<path to zmk-feature-web-firmware-updater> sh scripts/sync-web-firmware-updater.sh
set -eu
src="${WEB_FIRMWARE_UPDATER_DIR:-../../../Keyboards/zmk-modules/zmk-feature-web-firmware-updater}/web/src/core"
dest="$(dirname "$0")/../src/lib/web-firmware-updater"
[ -d "$src" ] || { echo "no $src (set WEB_FIRMWARE_UPDATER_DIR)" >&2; exit 1; }
mkdir -p "$dest"
rev=$(git -C "$src" rev-parse --short HEAD 2>/dev/null || echo unknown)
for f in "$src"/*.ts; do
  name=$(basename "$f")
  { echo "// Copied from zmk-feature-web-firmware-updater web/src/core/$name ($rev) by scripts/sync-web-firmware-updater.sh. Edit it there."; cat "$f"; } > "$dest/$name"
done
echo "copied $(ls "$src"/*.ts | wc -l | tr -d ' ') files from $src ($rev)"
