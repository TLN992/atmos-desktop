# Atmos's own test suite on NixOS. The tests themselves assume Arch: they run /usr/bin/git, look for
# /usr/bin/bwrap, and so on. So they run in an FHS environment, where /usr/bin has what Files runs (the
# app itself doesn't need this: nix/package.nix). Used by scripts/nixos-test.sh.
{ pkgs ? import <nixpkgs> { } }:

let
  runtime = pkgs.callPackage ./runtime.nix { };
in
pkgs.buildFHSEnv {
  name = "atmos-files-test-env";
  targetPkgs = p: runtime.packages ++ [
    p.nodejs
    p.python3  # the sandbox's own test probes it from inside with Python
    p.shared-mime-info  # /usr/share/mime: what a file is, as gio says
    p.xdg-utils  # xdg-mime: the folder handler's tests
  ];
  # files-host.test.cjs refuses to trash /etc/hostname: there has to be one.
  extraBwrapArgs = [ "--ro-bind-try" "/etc/hostname" "/etc/hostname" ];
  # A library path of the session's would be loaded before the environment's own.
  runScript = pkgs.writeShellScript "atmos-files-test-run" ''
    unset LD_LIBRARY_PATH
    exec bash "$@"
  '';
}
