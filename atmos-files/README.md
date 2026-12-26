# Atmos Files, standalone, for NixOS

[Atmos](https://github.com/samsaraserenade/atmos-desktop)'s file manager,
taken out of the Atmos desktop and run as an Electron app of its own, packaged
for NixOS (and set up for tiling compositors such as niri).

This folder lives in a fork of atmos-desktop
([TLN992/atmos-desktop](https://github.com/TLN992/atmos-desktop), branch
`nixos`), next to Atmos's own code. `core/` here is Atmos's
`core/system/files` and the few Core modules it imports, laid out as in Atmos
so every relative `require`/`import` still resolves, with the three small
patches in `patches/` applied. Everything written for the standalone app is in
`app/` and `nix/`. `core/UPSTREAM` says which Atmos it is (now 2.0.26).

## Install on NixOS

In `/etc/nixos/flake.nix`, an input:

```nix
inputs = {
  # …
  atmos-files = {
    url = "github:TLN992/atmos-desktop/nixos?dir=atmos-files";
    inputs.nixpkgs.follows = "nixpkgs";
  };
};
```

(`outputs` needs no change when it passes `inputs` to the modules, as
`specialArgs = { inherit inputs; }` does.) Then in a module such as
`packages.nix`:

```nix
{ pkgs, inputs, ... }:
{
  environment.systemPackages = [
    inputs.atmos-files.packages.${pkgs.stdenv.hostPlatform.system}.default
  ];

  # The terminal Files opens (Open Terminal Here), and other apps too:
  xdg.terminal-exec = {
    enable = true;
    settings.default = [ "rio.desktop" ];
  };

  # Optional: open folders with it.
  xdg.mime.defaultApplications."inode/directory" = "atmos-files.desktop";
}
```

and `sudo nixos-rebuild switch`. To take a newer version later:
`nix flake update atmos-files` in `/etc/nixos`, then rebuild.

Or use the overlay (`inputs.atmos-files.overlays.default` in
`nixpkgs.overlays`, then `pkgs.atmos-files`). Without flakes:
`pkgs.callPackage (src + "/atmos-files/nix/package.nix") { }`.

Drives (mount, unmount, eject) need the udisks2 service
(`services.udisks2.enable`; most desktops already turn it on).

From a checkout, without installing:

```sh
nix-build                     # ./result/bin/atmos-files
nix profile add --file .      # for you only
```

### What the package brings

Electron 44, which Atmos pins, as long as nixpkgs has it; after that, nixpkgs'
own newer Electron. Also every program Files runs (`nix/runtime.nix`):
coreutils, util-linux, udisks, glib (`gio`), gtk3 (`gtk-launch`), bubblewrap,
ffmpeg, libarchive (`bsdtar`), squashfs-tools and git. Its build stops if one
of them goes missing. Its launcher hands their folders to Files, so nothing
depends on what's in your profile. The exceptions are the terminal and Wine,
which Files finds in your system (`/run/current-system/sw/bin`).

## Use

```
atmos-files [folder | file | file:// URI]...   a tab at each; a file is chosen in its folder
  --frame                                      a window with the compositor's decorations, not Files' tabs
  --devtools                                   F12 opens DevTools
```

Launching it again opens the new tabs in the window that's already running.

**On niri** (or any tiling compositor) the window has no buttons: Files' tabs
run the whole width of its top row. niri does all of that with its own keys
(close-window, maximize-column, fullscreen-window). Closing Files' last tab
(Ctrl+W) closes the window too, and double-clicking the tabs' row does
nothing. The folder picker (Move to…, Copy to…) keeps a title row with its
name, without buttons.

The window's Wayland app ID is `atmos-files`, for niri window rules:
`window-rule { match app-id="^atmos-files$"; … }`.

**The terminal** (Open Terminal Here) is, as in Atmos 2.0.26 when Files runs
without Atmos, the first of: `xdg-terminal-exec` (the freedesktop default
terminal, `xdg.terminal-exec` above), the terminal `$TERMINAL` names, or an
installed terminal app (alphabetically: kitty before rio). It starts in the
folder.

## What works

Everything in Files that doesn't need the rest of the Atmos desktop: tabs, the
preview sidebar, the text and code editor, thumbnails, a song's tags, cover
and waveform, Convert (also at a size), zip and unzip, an AppImage's or a
jar's own icon, the Trash and undo, copy, move and drag and drop (also to and
from other apps), drives (mount, unmount, eject, free space), search and the
optional index, git history, "Open with…", the Applications place, and Open
Terminal Here.

The apps Files opens get your session's environment (`LD_LIBRARY_PATH`,
`XDG_DATA_DIRS`, GIO modules), not the one Electron's Nix wrapper sets up for
itself (`nix/session-env.sh`, `cleanEnv` in `app/main.cjs`).

These need the rest of Atmos, so they're off. Files shows its usual message
when you try one:

- **Set as Wallpaper**: answers "The wallpaper couldn't be set".
- **Clearing old packages** (a drive's clean-up), which goes through Atmos's
  Terminal and pacman. The other clean-up items work.
- **Files as other apps' file chooser** (Atmos's xdg-desktop-portal backend)
  and Atmos's **"Open folders from other apps"** (atmos-control). For the
  second, set `atmos-files.desktop` as your `inode/directory` handler instead
  (above).
- **Atmos's own keys** (Alt+\` and Alt+\\).

The settings folder is `~/.config/atmos-files`. "Index my files" keeps its
index where Atmos does (`~/.local/share/atmos/files-index`).

## The NixOS patches

Atmos is written for Arch. Files finds programs only in fixed system folders
(`/usr/bin`, `/bin`, … `/run/current-system/sw/bin`), never through `PATH`,
its bubblewrap sandbox mounts only `/usr`, and it reads installed apps as
plain files. `patches/` changes that and nothing else. Off NixOS each change
does nothing:

| Patch | What |
|---|---|
| `01-nixos-programs.patch` | `system-bin.cjs` also looks in the folders the launcher gives it (`ATMOS_BIN_DIRS`, accepted only as `/nix/store/…/bin`). The modules that ran `/usr/bin/git`, `du`, `lsblk`, `findmnt`, `udisksctl`, `ionice` or used `PATH=/usr/bin:/bin` (`cp`, `prlimit`) go through it. The sandbox also mounts `/nix/store` read-only (still no network, no home, no writing) and `/etc/ld.so.cache` |
| `02-nixos-terminal.patch` | `xdg-terminal-exec`, and a terminal `$TERMINAL` names, are looked for in the system's folders too, not only `/usr/bin` |
| `03-nixos-app-links.patch` | Installed apps that are links count (every app in a NixOS profile is a link into the store). Without it the Applications place, and the terminal search, see none of them |

`extract.sh` applies them after copying Atmos's code, and stops if one no
longer applies. Rebase it then: make the change by hand in a fresh extract,
and regenerate the patch with `diff -u` against Atmos's file (the patch's
header says what it changes).

## Taking a newer Atmos

In a clone of the fork, on `nixos`:

```sh
git fetch upstream && git merge upstream/desktop   # Atmos's new code, beside this folder
cd atmos-files
./extract.sh                                       # copied from it, patched
./scripts/nixos-test.sh && ./scripts/nixos-test.sh --smoke
git add -A . && git commit && git push
```

then `nix flake update atmos-files` in `/etc/nixos`. Never edit anything under
`core/` or `app/preload.cjs` by hand: the next extract overwrites it. Make a
change to Atmos's code a patch in `patches/`. If Atmos changes what
`createFilesMain` is given or how `files-app.js` is mounted, the place to
adapt is `app/main.cjs` or `app/window.js`.

## Layout

| Path | What |
|---|---|
| `app/main.cjs` | Main process: the IPC gate, Files' two windows (its own and the folder picker), the page protocol, the environment opened apps get, and the call to Files' `createFilesMain` |
| `app/preload.template.cjs` | The preload. `extract.sh` splices Atmos's `window.atmosCore.files` bridge into it to make `app/preload.cjs` |
| `app/index.html`, `window.js`, `window.css` | The window around Files (no buttons; the picker's title row), the theme (Atmos Dark, or Atmos Light when the desktop prefers light) |
| `app/icon.svg` | The app icon: Files' own folder, in its folder colours |
| `core/` | Atmos's code with `patches/`. `core/UPSTREAM` records the commit and the patches |
| `flake.nix`, `default.nix` | The package, the app, an overlay and a dev shell |
| `nix/package.nix` | The package |
| `nix/runtime.nix` | The programs Files runs, pinned |
| `nix/session-env.sh` | The launcher's note of the session's environment, for the apps Files opens |
| `nix/test-env.nix` | An FHS environment for Atmos's test suite, which assumes Arch's `/usr/bin` |
| `shell.nix` | Working on it: `nix-shell --run 'electron .'` |
| `scripts/nixos-test.sh` | The test suite (in `nix/test-env.nix`), or `--smoke`: the built package started headless |
| `scripts/smoke.cjs` | Starts the app headless; checks the window, the listing, thumbnails, the picker and the opened apps' environment, and saves screenshots |

## Tests

```sh
./scripts/nixos-test.sh                         # Atmos's test suite for Files
./scripts/nixos-test.sh --smoke [out.png] [folder]
```

With Atmos 2.0.26: 331 tests pass. Two skip themselves here (one needs
`/var/tmp` on another drive than `/tmp`, one a git checkout of Atmos). Not
run:

- four that read Atmos's own `main.js`, `preload.js` and `index.html`: they
  check how Atmos wires Files in, and that wiring isn't here;
- "convert at a size": the animated WebP it makes has every frame, but it
  counts them with ffprobe, and nixpkgs' ffprobe (8.1) can't read an animated
  WebP back. Its other checks pass (`scripts/test.cjs` says more).

The smoke test passes on the built package, thumbnails included.

## Licence

GPL-3.0-only, as Atmos (`LICENSE`, `LICENSE-EXCEPTION.md`, `NOTICE`, copied
from Atmos). Atmos Files is © samsaraserenade. `app/`, `nix/`, `patches/`,
`scripts/` and `extract.sh` are the standalone port around it.
