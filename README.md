# Atmos Files for NixOS

The file manager of the [Atmos desktop](https://github.com/samsaraserenade/atmos-desktop),
on its own and packaged for NixOS: tabs, a preview panel, thumbnails, a text
and code editor, Convert, zip, drives, the Trash with undo, search and git
history. It's made for a tiling compositor like niri, so the window has no
buttons.

![Atmos Files showing a Pictures folder with thumbnails and the preview panel](atmos-files/docs/screenshot.png)

This repository is a fork of atmos-desktop. Its `nixos` branch holds only the
file manager ([`atmos-files/`](atmos-files)). The `desktop` branch is Atmos
itself, as upstream has it.

## Install

In `/etc/nixos/flake.nix`, add an input:

```nix
inputs = {
  # …
  atmos-files = {
    url = "github:TLN992/atmos-desktop/nixos?dir=atmos-files";
    inputs.nixpkgs.follows = "nixpkgs";
  };
};
```

Your modules need `inputs`: pass it with
`specialArgs = { inherit inputs; };` in `nixosSystem` if you don't already.
Then, in a module:

```nix
{ pkgs, inputs, ... }:
{
  environment.systemPackages = [
    inputs.atmos-files.packages.${pkgs.stdenv.hostPlatform.system}.default
  ];

  # The terminal "Open Terminal Here" starts (here rio), for other apps too.
  xdg.terminal-exec = {
    enable = true;
    settings.default = [ "rio.desktop" ];
  };

  # Optional: open folders with Atmos Files.
  xdg.mime.defaultApplications."inode/directory" = "atmos-files.desktop";
}
```

and run `sudo nixos-rebuild switch`. To update later, run
`nix flake update atmos-files` in `/etc/nixos` and rebuild.

You can also use the overlay: add `inputs.atmos-files.overlays.default` to
`nixpkgs.overlays` and install `pkgs.atmos-files`. To try it without
installing: `nix run "github:TLN992/atmos-desktop/nixos?dir=atmos-files"`.

Mounting, unmounting and ejecting drives need the udisks2 service
(`services.udisks2.enable = true;`). Most desktops turn it on already.

## Use

```
atmos-files [folder | file]...    a tab for each; a file opens its folder with it selected
  --frame                         use the compositor's window decorations
```

Starting it again adds the new tabs to the window that's already open.

- **Window.** There are no window buttons: niri closes, maximises and
  fullscreens windows with its own keys. Closing the last tab (Ctrl+W) also
  closes the window. The window's app ID is `atmos-files`, for window rules.
- **Terminal.** "Open Terminal Here" starts the first of: the terminal set
  with `xdg.terminal-exec`, the one `$TERMINAL` names, or an installed
  terminal app (alphabetically).
- **AppImages** run once you say yes, asked once for each file. That needs
  `programs.appimage.enable = true;` in your NixOS configuration.
- **Opened files** start with your session's environment, not Electron's.
- **Settings** are kept in `~/.config/atmos-files`.

## What works

Everything in Files that doesn't need the rest of the Atmos desktop:

- browsing in tabs, search, the optional file index, bookmarks
- copy, move, rename, drag and drop, also to and from other apps
- the Trash, with undo
- previews, and thumbnails of pictures, videos, AppImages and jars
- a song's tags, cover and waveform
- the text and code editor, and a file's git history
- Convert (pictures, video, audio, also at another size), zip and unzip
- drives: mount, unmount, eject, free space, clean-up
- "Open with…", the Applications place, "Open Terminal Here"

What doesn't work without Atmos (Files says so when you try): Set as
Wallpaper, clearing old pacman packages, being other apps' file chooser,
installing Atmos plugins (`.atmos` files), and Atmos's own shortcuts.

## How it's made

Atmos's own Files code, copied unchanged from Atmos (now a little past
2.0.31: [`atmos-files/core/UPSTREAM`](atmos-files/core/UPSTREAM) names the
commit), with four small NixOS patches. It runs in an Electron window of its
own, and a Nix package brings Electron and every program Files uses (ffmpeg,
bubblewrap, udisks, git and so on). How it fits together, and how to take a
newer Atmos, is in [`atmos-files/README.md`](atmos-files/README.md).

## Credits and licence

Atmos and Atmos Files are by [samsaraserenade](https://github.com/samsaraserenade),
under the GPL-3.0-only licence with an exception ([LICENSE](LICENSE),
[EXTENSION-EXCEPTION.md](EXTENSION-EXCEPTION.md), [NOTICE](NOTICE)). The NixOS
port is under the same licence.
