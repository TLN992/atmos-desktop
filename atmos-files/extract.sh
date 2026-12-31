#!/usr/bin/env bash
# Copies Atmos Files (and the few Atmos Core modules it imports) out of Atmos
# into ./core, byte for byte and in the same layout, so every relative
# require/import in it still resolves, then applies this port's patches
# (./patches/*.patch, in order: NixOS programs, terminal, app links, AppImages). Run it
# again to take a newer Atmos: nothing under ./core is edited by hand (a change
# to it is a patch); the standalone glue is all in ./app.
#
#   ./extract.sh                 Atmos as upstream/desktop has it (git fetch upstream first)
#   ./extract.sh <tag|commit>    another of its versions, e.g. v2.0.26
#   ./extract.sh <folder>        an atmos-desktop checkout
#
# A version is read from this repository's git (git archive), not from files on
# disk: the fork's nixos branch keeps none of Atmos's own files.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
want="${1:-upstream/desktop}"
commit=""
if [[ -d "$want" ]]; then
  src="$(cd "$want" && pwd)"
else
  repo="$(git -C "$here" rev-parse --show-toplevel 2>/dev/null)" || { echo "not a folder, and not in a git repository: $want" >&2; exit 1; }
  commit="$(git -C "$repo" rev-parse --verify --quiet "$want^{commit}")" || {
    echo "no $want in this repository$([[ $want == upstream/* ]] && printf ': first\n  git remote add upstream https://github.com/samsaraserenade/atmos-desktop.git   (once)\n  git fetch upstream')" >&2
    exit 1
  }
  src="$(mktemp -d)"
  trap 'rm -rf "$src"' EXIT
  # The licence exception's file has had two names (see below): this takes whichever the version has.
  git -C "$repo" archive "$commit" core docs package.json LICENSE NOTICE \
    $(git -C "$repo" ls-tree --name-only "$commit" -- EXTENSION-EXCEPTION.md LICENSE-EXCEPTION.md) | tar -x -C "$src"
fi
[[ -f "$src/core/system/files/files-app.js" ]] || { echo "no Atmos Files in $want" >&2; exit 1; }

# Files itself: the window (renderer) and its host (main process), tests included.
FILES_DIR=core/system/files

# What Files imports from the rest of Atmos Core.
DEPS=(
  # renderer (files-app.js)
  core/shared/context-menu.js           # menus
  core/shared/context-menu-registry.js  #   its imports
  core/shared/menu-position.js
  core/keys/shortcuts.js
  core/keys/keymap.mjs
  core/sdk/tab-drag.js                  # tabs dragged along the strip, places in the sidebar
  core/sdk/LICENSE                      #   the MIT licence that folder is under (NOTICE)
  core/css/context-menu.css
  # main process (host/*.cjs)
  core/system/clean-start.cjs           # programs started with none of the app's open files (app/main.cjs, the sandbox)
  core/system/computer/system-bin.cjs   # gio, ffmpeg, bwrap… found in the system's folders, never PATH
  core/system/appearance/wallpaper-source.cjs # files-host: what may be a wallpaper (sizes, kinds)
  core/system/state/json-files.cjs      # files-prefs, files-appimages: atomic JSON
  core/system/apps/desktop-entries.cjs  # the Applications place (installed apps)
  core/system/apps/desktop-entries.test.cjs # its tests (patches/03 adds NixOS's links to them)
  core/system/windows/hypr.cjs          #   its DESKTOP_ID (pure; nothing in it runs)
  core/system/command/session-control.cjs # files-open-folder.test.cjs only
  core/assets/atmos-mark.png            # the drag icon's fallback
  core/assets/icon-linux.png            # the app icon: Atmos's logo, as Atmos gives its own windows (main.js WINDOW_ICON)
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
# Atmos's licence: the GPL, its Extension Exception and NOTICE. The exception is
# EXTENSION-EXCEPTION.md, or LICENSE-EXCEPTION.md in Atmos 2.0.26 and before;
# here it's always the first.
exception=""
for name in EXTENSION-EXCEPTION.md LICENSE-EXCEPTION.md; do
  [[ -f "$src/$name" ]] && { exception="$src/$name"; break; }
done
[[ -n "$exception" ]] || { echo "no licence exception (EXTENSION-EXCEPTION.md) in $want" >&2; exit 1; }
cp -a "$src/LICENSE" "$src/NOTICE" "$here/"
cp -a "$exception" "$here/EXTENSION-EXCEPTION.md"
rm -f "$here/LICENSE-EXCEPTION.md"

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
  if [[ -n "$commit" ]]; then   # Atmos's own repository (the fork's upstream), and the commit read
    echo "source:  $(git -C "$repo" config --get remote.upstream.url 2>/dev/null || echo "$repo")"
    echo "commit:  $commit"
  else
    echo "source:  $(git -C "$src" config --get remote.origin.url 2>/dev/null || echo "$src")"
    echo "commit:  $(git -C "$src" rev-parse HEAD 2>/dev/null || echo unknown)"
    [[ -z "$(git -C "$src" status --porcelain -- core docs 2>/dev/null)" ]] || echo "note:    the checkout had uncommitted changes"
  fi
  echo "version: $(sed -n 's/^  "version": "\(.*\)",$/\1/p' "$src/package.json")"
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

echo "extracted Atmos Files from $([[ -n $commit ]] && echo "$want" || echo "$src") ($(sed -n 's/^commit:  //p' "$here/core/UPSTREAM" | cut -c1-7)) into $here/core"
