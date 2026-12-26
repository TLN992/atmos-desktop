#!/usr/bin/env bash
# Atmos Files' checks on NixOS.
#
#   ./scripts/nixos-test.sh            Atmos's own test suite (in nix/test-env.nix: the tests assume Arch)
#   ./scripts/nixos-test.sh --smoke [out.png]
#                                      the built package started headless (scripts/smoke.cjs): its
#                                      window, its picker, a listing; pictures saved
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

case "${1:-}" in
  --smoke)
    shift
    pkg="$(nix-build --no-out-link "$here")"
    # The package's own files, with its Electron and runtime folders (the dev shell has the same).
    exec nix-shell "$here/shell.nix" --run "$(printf 'ATMOS_FILES_SMOKE_APP=%q electron --ozone-platform=headless --ozone-override-screen-size=1600,1000 %q' "$pkg/share/atmos-files" "$here/scripts/smoke.cjs") $(printf '%q ' "$@")"
    ;;
  *)
    env="$(nix-build --no-out-link "$here/nix/test-env.nix")"
    exec "$env/bin/atmos-files-test-env" -c 'cd "$1" && shift && exec node scripts/test.cjs "$@"' _ "$here" "$@"
    ;;
esac
