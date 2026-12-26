# Sourced by the atmos-files launcher (and the dev shell) before Electron's own Nix wrapper adds its
# libraries and modules: what the session had, kept for the apps Files opens (app/main.cjs cleanEnv).
# Each as ATMOS_FILES_SESSION_<name>: "=value", or "" when the session hadn't it.
for name in LD_LIBRARY_PATH XDG_DATA_DIRS GIO_EXTRA_MODULES GDK_PIXBUF_MODULE_FILE; do
  if [ -n "${!name+set}" ]; then
    export "ATMOS_FILES_SESSION_${name}==${!name}"
  else
    export "ATMOS_FILES_SESSION_${name}="
  fi
done
unset name
