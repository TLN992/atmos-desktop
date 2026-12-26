# nix-build                      ./result/bin/atmos-files
# nix-env -f . -i                 or: nix profile add --file . (installs it)
{ pkgs ? import <nixpkgs> { } }:
pkgs.callPackage ./nix/package.nix { }
