#!/usr/bin/env bash
# Copies Atmos Files (and the few Atmos Core modules it imports) out of an
# atmos-desktop checkout into ./core, byte for byte and in the same layout, so
# every relative require/import in it still resolves, then applies this port's
# patches (./patches/*.patch, in order: NixOS programs, terminal, app links). Run it again to
# take a newer Atmos: nothing under ./core is edited by hand (a change to it is
# a patch); the standalone glue is all in ./app.
#
#   ./extract.sh [path/to/atmos-desktop]
#
# Default: the atmos-desktop checkout this folder is in (the fork: Atmos's code
# is right beside it), else ../atmos-desktop.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
if [[ -n "${1:-}" ]]; then src="$1"
elif [[ -f "$here/../core/system/files/files-app.js" ]]; then src="$here/.."
else src="$here/../atmos-desktop"; fi
src="$(cd "$src" && pwd)"
[[ -f "$src/core/system/files/files-app.js" ]] || { echo "not an atmos-desktop checkout: $src" >&2; exit 1; }

# Files itself: the window (renderer) and its host (main process), tests included.
FILES_DIR=core/system/files

# What Files imports from the rest of Atmos Core.
DEPS=(
  # renderer (files-app.js)
  core/js/core/context-menu.js          # menus
  core/js/core/context-menu-registry.js #   its imports
  core/js/core/shortcuts.js
  core/js/core/keymap.mjs
  core/js/core/menu-position.js
  core/js/sdk/tab-drag.js               # tabs dragged along the strip
  core/css/context-menu.css
  # main process (host/*.cjs)
  core/js/core/system-bin.cjs           # gio, ffmpeg, bwrap… found in the system's folders, never PATH
  core/js/core/wallpaper-source.cjs     # files-host: what may be a wallpaper (sizes, kinds)
  core/js/core/json-files.cjs           # files-prefs: atomic JSON
  core/js/core/desktop-entries.cjs      # the Applications place (installed apps)
  core/js/core/desktop-entries.test.cjs #   its tests (patches/03 adds NixOS's links to them)
  core/js/core/hypr.cjs                 #   its DESKTOP_ID (pure; nothing in it runs)
  core/js/core/session-control.cjs      # files-handler.test.cjs only
  core/assets/atmos-mark.png            # the drag icon's fallback
)

rm -rf "$here/core"
mkdir -p "$here/core/system"
cp -a "$src/$FILES_DIR" "$here/core/system/"
for dep in "${DEPS[@]}"; do
  mkdir -p "$here/$(dirname "$dep")"
  cp -a "$src/$dep" "$here/$dep"
done

mkdir -p "$here/docs"
cp -a "$src/docs/ATMOS_FILES.md" "$here/docs/ATMOS_FILES.md"
for legal in LICENSE LICENSE-EXCEPTION.md NOTICE; do cp -a "$src/$legal" "$here/$legal"; done

# This port's patches, in order. Each is tried first: one that no longer fits
# (Atmos changed those lines) stops here, with nothing of it applied.
patches=()
for patch in "$here"/patches/*.patch; do
  [[ -e "$patch" ]] || continue
  patch -d "$here" -p1 --forward --batch --dry-run --silent < "$patch" >/dev/null \
    || { echo "$(basename "$patch") no longer applies to this Atmos: make it again against the new core/ (see README)" >&2; exit 1; }
  patch -d "$here" -p1 --forward --batch --silent --no-backup-if-mismatch < "$patch"
  patches+=("$(basename "$patch")")
done

# The preload: Atmos's window.atmosCore.files block (core/preload.js), spliced
# into app/preload.template.cjs. A sandboxed preload can't require a file of
# its own, so it's one file.
block="$(awk '
  /^  files: \(\(\) => \{$/ { on = 1 }
  on { print }
  on && /^  \}\)\(\),$/ { exit }
' "$src/core/preload.js")"
[[ "$block" == *"ipcRenderer.invoke"* && "$(tail -n1 <<<"$block")" == "  })()," ]] || { echo "the files block wasn't found in core/preload.js" >&2; exit 1; }
template="$here/app/preload.template.cjs"
grep -q '^  /\*@ATMOS_FILES_BRIDGE@\*/$' "$template" || { echo "no bridge marker in $template" >&2; exit 1; }
{
  sed '/^  \/\*@ATMOS_FILES_BRIDGE@\*\/$/,$d' "$template"
  echo "  // ── From Atmos's core/preload.js (extract.sh): do not edit here ──"
  printf '%s\n' "$block"
  echo "  // ── end of Atmos's ──"
  sed '1,/^  \/\*@ATMOS_FILES_BRIDGE@\*\/$/d' "$template"
} > "$here/app/preload.cjs"

# Where it came from.
{
  # Atmos's own repository (a fork's upstream), and the last of its commits that changed what's copied.
  echo "source:  $(git -C "$src" config --get remote.upstream.url 2>/dev/null || git -C "$src" config --get remote.origin.url 2>/dev/null || echo "$src")"
  echo "commit:  $(git -C "$src" log -1 --format=%H -- core docs package.json LICENSE LICENSE-EXCEPTION.md NOTICE 2>/dev/null || echo unknown)"
  echo "version: $(sed -n 's/^  "version": "\(.*\)",$/\1/p' "$src/package.json")"
  [[ -z "$(git -C "$src" status --porcelain -- core docs 2>/dev/null)" ]] || echo "note:    the checkout had uncommitted changes"
  echo "patches: ${patches[*]:-none}"
} > "$here/core/UPSTREAM"

# Every require/import out of Files must land on something copied.
missing=0
while IFS= read -r file; do
  dir="$(dirname "$file")"
  while IFS= read -r rel; do
    [[ -e "$dir/$rel" ]] || { echo "missing: $file -> $rel" >&2; missing=1; }
  done < <(grep -oE "(require\(|from |import\()['\"]\.\.?/[^'\"]+['\"]" "$file" | sed -E "s/^(require\(|from |import\()['\"]//; s/['\"]$//")
done < <(find "$here/core" -type f \( -name '*.js' -o -name '*.cjs' -o -name '*.mjs' \) ! -name '*.test.*' ! -name 'files-panel.js')
[[ $missing == 0 ]] || { echo "some imports have no file: add them to DEPS" >&2; exit 1; }

echo "extracted Atmos Files from $src ($(sed -n 's/^commit:  //p' "$here/core/UPSTREAM" | cut -c1-7)) into $here/core"
