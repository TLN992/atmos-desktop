# What Atmos Files runs (docs/ATMOS_FILES.md; Atmos's own list is its linux/PKGBUILD), pinned: the
# package's launcher hands these folders to Files as ATMOS_BIN_DIRS, where system-bin.cjs looks first
# (patches/01-nixos-programs.patch). Anything else (kitty, wine, the apps files open with) is found in
# your system's profile, /run/current-system/sw/bin.
{ lib, coreutils, util-linux, udisks, glib, gtk3, bubblewrap, ffmpeg, libarchive, squashfsTools, git }:

let
  packages = [
    coreutils   # cp: copy, and move to another drive; du: a drive's clean-up
    util-linux  # lsblk, findmnt: drives; prlimit: the sandbox's limits; ionice: idle I/O
    udisks      # udisksctl: mount, unmount, eject (talks to the udisks2 service)
    glib        # gio: open a file with its app, a file's type
    gtk3        # gtk-launch: the Applications place
    bubblewrap  # bwrap: the sandbox for thumbnails, song tags, Convert and archives
    ffmpeg      #   ffmpeg, ffprobe: what runs in it
    libarchive  #   bsdtar: zip, unzip; a jar's icon, name and version
    squashfsTools # unsquashfs: an AppImage's icon, name and version
    git         # a file's history
  ];
in
{
  inherit packages;
  binDirs = lib.makeBinPath packages;
  # Each must be in binDirs: the package's build stops otherwise (a package moved one).
  programs = [ "cp" "du" "lsblk" "findmnt" "prlimit" "ionice" "udisksctl" "gio" "gtk-launch" "bwrap" "ffmpeg" "ffprobe" "bsdtar" "unsquashfs" "git" ];
}
