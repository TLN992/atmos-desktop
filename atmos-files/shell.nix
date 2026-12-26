# Working on Atmos Files from this folder: Electron 44, Node, and the programs Files runs, as the
# package gives them (ATMOS_BIN_DIRS).
#
#   nix-shell --run 'electron .'                 Files, from this folder
#   nix-shell --run 'electron --ozone-platform=headless scripts/smoke.cjs out.png'
#
# Atmos's own test suite assumes Arch's /usr/bin: ./scripts/nixos-test.sh runs it.
{ pkgs ? import <nixpkgs> { } }:

let
  runtime = pkgs.callPackage ./nix/runtime.nix { };
in
pkgs.mkShell {
  packages = [ (pkgs.callPackage ./nix/package.nix { }).passthru.electron pkgs.nodejs ];  # the package's Electron
  ATMOS_BIN_DIRS = runtime.binDirs;
  shellHook = ''
    source ${./nix/session-env.sh}
    unset LD_LIBRARY_PATH
  '';
}
