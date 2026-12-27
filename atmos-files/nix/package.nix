# Atmos Files for NixOS: the app (app/ and core/, as extract.sh left them, patched), Electron 44, and
# every program Files runs (runtime.nix), behind one launcher: atmos-files [folder|file]...
{
  lib,
  stdenvNoCC,
  callPackage,
  makeWrapper,
  makeDesktopItem,
  copyDesktopItems,
  electron,
  electron_44 ? null,
}:

let
  runtime = callPackage ./runtime.nix { };
  # Electron 44, which Atmos pins (the main process's ClipboardItem, copy and cut with other apps, is 44's),
  # while nixpkgs has it; then nixpkgs' own, newer one. A removed electron_44 is a throw in nixpkgs' aliases.
  pinned = builtins.tryEval electron_44;
  chosen = if pinned.success && pinned.value != null then pinned.value else electron;
  electron' = lib.throwIfNot (lib.versionAtLeast chosen.version "44")
    "atmos-files needs Electron 44 or newer; this nixpkgs has ${chosen.version}" chosen;
in
stdenvNoCC.mkDerivation {
  pname = "atmos-files";
  version = (lib.importJSON ../package.json).version;

  src = lib.fileset.toSource {
    root = ../.;
    fileset = lib.fileset.unions [
      ../app
      ../core
      ../package.json
      ../LICENSE
      ../EXTENSION-EXCEPTION.md
      ../NOTICE
    ];
  };

  nativeBuildInputs = [ makeWrapper copyDesktopItems ];
  dontConfigure = true;
  dontBuild = true;

  installPhase = ''
    runHook preInstall

    share=$out/share/atmos-files
    mkdir -p $share
    cp -r app core package.json $share/
    rm $share/app/preload.template.cjs
    find $share/core -name '*.test.cjs' -delete

    # The icon: Atmos's logo (core/assets/icon-linux.png, 512 px), and smaller, at the sizes launchers look for.
    icons=$out/share/icons/hicolor
    install -Dm644 core/assets/icon-linux.png $icons/512x512/apps/atmos-files.png
    for size in 16 24 32 48 64 128 256; do
      mkdir -p $icons/"$size"x"$size"/apps
      PATH=${runtime.binDirs} ffmpeg -v error -i core/assets/icon-linux.png -vf scale=$size:$size:flags=lanczos \
        -frames:v 1 $icons/"$size"x"$size"/apps/atmos-files.png
    done
    install -Dm644 -t $out/share/doc/atmos-files LICENSE EXTENSION-EXCEPTION.md NOTICE core/UPSTREAM

    # Every program Files runs is in the folders it's given.
    for program in ${lib.escapeShellArgs runtime.programs}; do
      PATH=${runtime.binDirs} command -v "$program" >/dev/null \
        || { echo "atmos-files: no $program in its runtime folders" >&2; exit 1; }
    done

    # The session's environment kept (for the apps Files opens), then Electron's started clean: a library
    # path of the session's (other libraries, another glibc) would be loaded before Electron's own.
    makeWrapper ${electron'}/bin/electron $out/bin/atmos-files \
      --run "source ${./session-env.sh}" \
      --unset LD_LIBRARY_PATH \
      --set ATMOS_BIN_DIRS ${runtime.binDirs} \
      --add-flags $share

    runHook postInstall
  '';

  desktopItems = [
    (makeDesktopItem {
      name = "atmos-files";
      desktopName = "Atmos Files";
      genericName = "File Manager";
      comment = "Browse, preview and manage your files";
      exec = "atmos-files %U";
      icon = "atmos-files";
      startupWMClass = "atmos-files";
      mimeTypes = [ "inode/directory" ];
      categories = [ "System" "FileTools" "FileManager" ];
      keywords = [ "folder" "explorer" "browser" ];
    })
  ];

  passthru = { inherit runtime; electron = electron'; };

  meta = {
    description = "Atmos's file manager as an app of its own";
    homepage = "https://github.com/TLN992/atmos-desktop/tree/nixos";
    license = lib.licenses.gpl3Only;
    platforms = lib.platforms.linux;
    mainProgram = "atmos-files";
  };
}
