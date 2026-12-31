# atmos-files: working on the port

How Atmos Files for NixOS is put together, and how to keep it up to date.
Installing and using it is in the [main README](../README.md).

## How it fits together

- **`core/`** is Atmos's own code: `core/system/files` and the few Core
  modules it imports, laid out as in Atmos so every relative `require` and
  `import` still resolves. `extract.sh` copies it from Atmos and applies the
  patches in `patches/`. Nothing in it is edited by hand. `core/UPSTREAM` says
  which Atmos commit it is and which patches it has.
- **`app/`** is the standalone app around it: the main process (`main.cjs`),
  the preload, and the window (`index.html`, `window.js`, `window.css`).
  `main.cjs` gives Files' `createFilesMain` what Atmos's desktop would, and
  turns off what needs the rest of Atmos.
- **`nix/`** is the package: Electron, the programs Files runs, and a launcher
  that keeps the session's environment for the apps Files opens.

The fork's branches:

| Branch | What |
|---|---|
| `nixos` | This port, and nothing else of Atmos. The root `.gitignore` ignores everything outside `atmos-files/` (and the README and licence files) |
| `desktop` | A mirror of upstream Atmos. Never merge it into `nixos`: `extract.sh` reads Atmos from git, so no merge is needed |

## A clone to work in

```sh
git clone -b nixos https://github.com/TLN992/atmos-desktop.git
cd atmos-desktop
git remote add upstream https://github.com/samsaraserenade/atmos-desktop.git
git fetch upstream
cd atmos-files
```

`gh repo clone` adds the `upstream` remote by itself.

## Run it from here

```sh
nix-shell --run 'electron .'          # Electron 44 and the programs Files runs, as the package has them
nix-build && ./result/bin/atmos-files # the package itself
```

## Taking a newer Atmos

```sh
git fetch upstream
./extract.sh                          # Atmos as upstream/desktop has it, patched
./scripts/nixos-test.sh               # Atmos's tests
./scripts/nixos-test.sh --smoke       # the built package, started headless
git add -A . && git commit -m "Atmos 2.0.x" && git push
```

Then run `nix flake update atmos-files` in `/etc/nixos` and rebuild.

`extract.sh` reads Atmos with `git archive`, from `upstream/desktop` by
default. `./extract.sh v2.0.26` takes a tag or commit instead, and
`./extract.sh ../path/to/atmos-desktop` takes a checkout.

If a patch no longer applies, `extract.sh` stops and says which one. Make that
change again by hand in the newly copied file, then regenerate the patch
against Atmos's file:

```sh
mkdir -p /tmp/atmos && git archive upstream/desktop core | tar -x -C /tmp/atmos   # Atmos's files, as they are
diff -u --label a/<file> --label b/<file> /tmp/atmos/<file> <file>
```

Keep the patch's header, which explains it, and run `./extract.sh` again to
check it applies.

If Atmos changes what `createFilesMain` is given, or how `files-app.js` is
mounted, adapt `app/main.cjs` or `app/window.js`. Atmos's
`core/system/files/files-panel.js` shows how Atmos mounts it.

## The patches

Atmos is written for Arch. Files finds programs only in fixed system folders,
never through `PATH`; its bubblewrap sandbox mounts only `/usr`; and it reads
installed apps as plain files. Off NixOS, each change does nothing.

| Patch | What |
|---|---|
| `01-nixos-programs.patch` | `system-bin.cjs` also looks in the folders the launcher gives it (`ATMOS_BIN_DIRS`, accepted only as `/nix/store/…/bin`). The modules that ran `/usr/bin/git`, `du`, `lsblk`, `findmnt`, `udisksctl`, `setpriv`, `ionice`, `prlimit` or `/bin/bash`, or set `PATH=/usr/bin:/bin` (`cp`), go through it. The sandbox also mounts `/nix/store` read-only (still no network, no home, no writing) |
| `02-nixos-terminal.patch` | `xdg-terminal-exec`, and the terminal `$TERMINAL` names, are also looked for in the system's folders, not only `/usr/bin` |
| `03-nixos-app-links.patch` | Installed apps that are symlinks count. Every app in a NixOS profile is one, so without it the Applications place and the terminal search find none |
| `04-nixos-appimages.patch` | An AppImage you said yes to is started with `appimage-run`, if the system has it |

## The package

`nix/package.nix` installs `app/` and `core/` (without tests) and wraps
Electron in a launcher. Before Electron starts, the launcher:

- notes the session's `LD_LIBRARY_PATH`, `XDG_DATA_DIRS`, GIO and pixbuf
  modules (`nix/session-env.sh`), so the apps Files opens get them back
  (`cleanEnv` in `app/main.cjs`);
- clears `LD_LIBRARY_PATH`, so Electron loads its own libraries;
- sets `ATMOS_BIN_DIRS` to the folders of the programs in `nix/runtime.nix`.

It uses Electron 44, which Atmos pins, while nixpkgs has it, then nixpkgs'
newer default. Its build stops if a program in `nix/runtime.nix` goes
missing.

## Tests

```sh
./scripts/nixos-test.sh                         # Atmos's test suite, in nix/test-env.nix
./scripts/nixos-test.sh --smoke [out.png] [folder]
```

Atmos's tests assume Arch's `/usr/bin`, so they run in an FHS environment
(`nix/test-env.nix`). With Atmos at 5a197af (past 2.0.31), 351 pass. Two
skip themselves (one needs `/var/tmp` on another drive than `/tmp`, one a git
checkout of Atmos).
`scripts/test.cjs` leaves out five, and says why:

- four read Atmos's own `main.js`, `preload.js` and `index.html` to check how
  Atmos wires Files in, and that wiring isn't here;
- "convert at a size" counts an animated WebP's frames with ffprobe, which in
  nixpkgs (8.1) can't read one back. The WebP itself has every frame.

The smoke test starts the built package headless and checks the window, a
listing, thumbnails, the folder picker, that there are no window buttons, and
the environment opened apps get. It saves screenshots.

## Layout

| Path | What |
|---|---|
| `app/main.cjs` | Main process: the IPC gate, Files' two windows (its own and the folder picker), the page protocol, the environment opened apps get, the call to `createFilesMain` |
| `app/preload.template.cjs` | The preload. `extract.sh` adds Atmos's `window.atmosCore.files` bridge to it, making `app/preload.cjs` |
| `app/index.html`, `window.js`, `window.css` | The window around Files and its theme (Atmos Dark, or Atmos Light when the desktop prefers light) |
| `core/assets/icon-linux.png` | The app icon: Atmos's logo, from Atmos with the rest of `core/` (the package makes its smaller sizes) |
| `core/` | Atmos's code, patched. Generated by `extract.sh` |
| `patches/` | The NixOS patches, applied in order |
| `extract.sh` | Copies Atmos's code into `core/` and applies the patches |
| `flake.nix`, `default.nix` | The package, the app, an overlay and a dev shell |
| `nix/package.nix` | The package |
| `nix/runtime.nix` | The programs Files runs |
| `nix/session-env.sh` | The launcher's note of the session's environment |
| `nix/test-env.nix` | The FHS environment for Atmos's tests |
| `shell.nix` | The dev shell |
| `scripts/nixos-test.sh` | Runs the tests, or `--smoke` |
| `scripts/test.cjs`, `scripts/smoke.cjs` | The test runner and the smoke test |
| `docs/ATMOS_FILES.md` | Atmos's own documentation of Files (copied by `extract.sh`) |
| `docs/screenshot.png` | The main README's screenshot (a demo folder) |
