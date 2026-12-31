'use strict';
/**
 * Atmos Files, standalone: Atmos's file manager (core/system/files, copied
 * by extract.sh) in an Electron app of its own, on any Linux desktop.
 *
 * Files' own main-process module (files-main.cjs) does all the work, as it
 * does in Atmos. This file gives it what Atmos's main.js gives it:
 *
 *   page, roles, ROLE   an IPC gate: a channel answers only Files' own
 *                       windows (by webContents, and only while they show
 *                       this app's page), as Atmos's ipc-gate.cjs does
 *   panelWindows()      a host for the two windows Files asks for: 'files'
 *                       (its window) and 'files-pick' (its folder picker:
 *                       Move to…, Copy to…)
 *   appCatalog(), launchApp(id)   the installed apps (desktop-entries.cjs,
 *                       Atmos's), started with gtk-launch, as Atmos does
 *                       outside Hyprland
 *
 * What's Atmos's alone isn't here: setting the wallpaper, a Terminal tab for
 * the package clean-up, Files as the system's file chooser (Atmos's portal),
 * and Atmos's plugins (window.js: a .atmos file is a file like any other).
 *
 *   atmos-files [folder|file|file:// URI]...   a tab there (a file: chosen in
 *                                              its folder); a second launch
 *                                              opens its tabs in the first
 *   --frame       the desktop's own title bar, instead of Files' tabs as one
 *   --devtools    F12 opens DevTools in a packaged build too
 */
const path = require('node:path');
const fs = require('node:fs');
const { app, BrowserWindow, clipboard, ClipboardItem, ipcMain, nativeImage, net, protocol, shell, utilityProcess, webContents } = require('electron');
const { pathToFileURL } = require('node:url');
// Every program started from here on gets none of the files this app has open, as in Atmos (main.js): an app
// opened from a drive would keep it from being ejected.
require('../core/system/clean-start.cjs').startProgramsClean();

// The folder's real path: what's served is checked against it, links and all.
const ROOT = fs.realpathSync(path.join(__dirname, '..'));
const CORE = path.join(ROOT, 'core');
const { createFilesMain } = require('../core/system/files/host/files-main.cjs');
const { appEnv } = require('../core/system/files/host/files-open.cjs');
const { createAppCatalog } = require('../core/system/apps/desktop-entries.cjs');
const { findSystemBin } = require('../core/system/computer/system-bin.cjs');

const SCHEME = 'atmos-files-app';
const ORIGIN = `${SCHEME}://local/`;
const PAGE = `${ORIGIN}app/index.html`;
const FILES = 'files';
const PICK = 'files-pick';

/** Its own arguments: after the executable (packaged), or after the app's path (`electron [flags] . [args]`), Chromium's flags kept out. */
function ownArgs(all) {
  const rest = all.slice(1);
  const from = process.defaultApp ? rest.findIndex(arg => !arg.startsWith('-')) + 1 : 0;
  return rest.slice(from);
}
const argv = ownArgs(process.argv);
const NATIVE_FRAME = argv.includes('--frame');
const DEVTOOLS = !app.isPackaged || argv.includes('--devtools');

app.setName('Atmos Files');
// Its own settings folder (~/.config/atmos-files), never Atmos's: both can be installed.
app.setPath('userData', path.join(app.getPath('appData'), 'atmos-files'));

process.on('unhandledRejection', reason => {
  console.error('[atmos-files] unhandled rejection:', reason instanceof Error ? reason.stack || reason.message : reason);
});

// One Files: launched again, it opens its tabs in the one running.
if (!app.requestSingleInstanceLock({ argv })) {
  app.quit();
  return;
}

protocol.registerSchemesAsPrivileged([
  // This app's page (app/ and core/), one origin for good, as Atmos's atmos-app://.
  { scheme: SCHEME, privileges: { standard: true, secure: true } },
  // atmos-files://media/<token>: what Files' viewer shows (files-media.cjs), by token, never by path.
  // As Atmos registers it: not fetch- or CORS-enabled, so a page can show it but never read it.
  { scheme: 'atmos-files', privileges: { standard: true, secure: true, stream: true } },
]);

// ── The gate (Atmos's ipc-gate.cjs and window-roles.cjs, for Files' windows only) ──
const ROLE = Object.freeze({ desktop: 'desktop', panel: 'panel' });
const _roleOf = new Map(); // webContents id -> { role, panel }
const roles = {
  /** Who sent it: one of Files' windows showing this app's page, else null. */
  of(event) {
    const url = event?.senderFrame?.url;
    if (typeof url !== 'string' || !url.startsWith(ORIGIN)) return null;
    return _roleOf.get(event?.sender?.id) || null;
  },
};
const allowed = (event, list) => { const record = roles.of(event); return !!record && list.includes(record.role); };
const page = {
  handle(channel, list, fn) {
    ipcMain.handle(channel, (event, ...args) => {
      if (!allowed(event, list)) throw new Error('Not allowed');
      return fn(event, ...args);
    });
  },
  on(channel, list, fn) {
    ipcMain.on(channel, (event, ...args) => { if (allowed(event, list)) fn(event, ...args); });
  },
};

// ── The page (atmos-files-app://local/…: app/ and core/, nothing else of the folder) ──
const PAGE_CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: atmos-files:",
  "media-src 'self' data: blob: atmos-files:",
  "font-src 'self' data:",
  "connect-src 'self' data: blob:",
  "frame-src 'none'",
  "worker-src 'none'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json',
};
/** A path of the page's, inside app/ or core/ (never .. out of them, never a link out), or null. */
function servedFile(pathname) {
  let rel;
  try { rel = decodeURIComponent(pathname); } catch { return null; }
  if (rel.includes('\0')) return null;
  const full = path.resolve(ROOT, `.${path.posix.normalize(`/${rel}`)}`);
  const top = path.relative(ROOT, full).split(path.sep)[0];
  if (top !== 'app' && top !== 'core') return null;
  let real;
  try { real = fs.realpathSync(full); } catch { return null; }
  return real === full && fs.statSync(real).isFile() ? real : null;
}
function registerPageProtocol() {
  protocol.handle(SCHEME, async request => {
    const url = new URL(request.url);
    const file = url.host === 'local' ? servedFile(url.pathname) : null;
    if (!file) return new Response('Not found', { status: 404 });
    const type = MIME[path.extname(file)] || 'application/octet-stream';
    const headers = { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    // The page's policy on its own page; any other document (an SVG opened as one) runs nothing.
    if (file === path.join(ROOT, 'app', 'index.html')) headers['Content-Security-Policy'] = PAGE_CSP;
    else if (/^(text\/html|image\/svg\+xml)/.test(type)) headers['Content-Security-Policy'] = "default-src 'none'; style-src 'unsafe-inline'";
    return new Response(await fs.promises.readFile(file), { status: 200, headers });
  });
}

// ── Files' windows (what Atmos's panel-window-host.cjs is to Files) ──
const _windows = new Map(); // FILES | PICK -> BrowserWindow
const _icon = () => {
  const image = nativeImage.createFromPath(path.join(CORE, 'assets', 'icon-linux.png'));
  return image.isEmpty() ? undefined : image;
};

function createWindow(id) {
  const pick = id === PICK;
  const parent = pick ? _windows.get(FILES) : null;
  const win = new BrowserWindow({
    title: pick ? 'Choose a folder' : 'Files',
    width: pick ? 860 : 1180, height: pick ? 560 : 760, minWidth: 480, minHeight: 320,
    frame: NATIVE_FRAME, backgroundColor: '#161618', show: false, icon: _icon(),
    ...(parent && !parent.isDestroyed() ? { parent } : {}),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, spellcheck: false,
    },
  });
  win.removeMenu();
  // Its role before its page can say anything. The picker is Files' too, to the gate (as in Atmos).
  _roleOf.set(win.webContents.id, { role: ROLE.panel, panel: FILES });
  const contentsId = win.webContents.id;
  _windows.set(id, win);
  const contents = win.webContents;

  // Nowhere else: no navigation away, no pop-ups (a Markdown file's web link goes to your browser).
  contents.on('will-navigate', event => event.preventDefault());
  contents.on('will-frame-navigate', event => { if (!event.url.startsWith(ORIGIN)) event.preventDefault(); });
  contents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  contents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F12' && DEVTOOLS) {
      event.preventDefault();
      contents.isDevToolsOpened() ? contents.closeDevTools() : contents.openDevTools({ mode: 'detach' });
    }
  });
  contents.on('console-message', details => {
    if (details.level === 'error' || details.level === 'warning') console.log(`[${id}] ${details.message}`);
  });

  // Text not saved in the preview (files-app.js beforeunload): a close waits, the page asks, then closes
  // itself. Anything but a close (a reload) doesn't wait.
  let closing = false;
  win.on('close', () => { closing = true; });
  contents.on('will-prevent-unload', event => {
    if (!closing) { event.preventDefault(); return; }
    closing = false;
    if (win.isMinimized()) win.restore();
    win.show(); win.focus();
  });

  win.once('ready-to-show', () => win.show());
  win.on('closed', () => {
    _roleOf.delete(contentsId);
    if (_windows.get(id) === win) _windows.delete(id);
    if (pick) filesMain.pickClosed(contentsId);
  });

  const query = new URLSearchParams({ window: pick ? 'pick' : 'files', frame: NATIVE_FRAME ? '1' : '0' });
  void win.loadURL(`${PAGE}?${query}`);
  return win;
}

const _live = id => { const win = _windows.get(id); return win && !win.isDestroyed() ? win : null; };
const panelWindows = {
  /** Its window made (shown when its page is drawn), or brought forward. */
  open(id) {
    if (id !== FILES && id !== PICK) return false;
    const win = _live(id);
    if (!win) { createWindow(id); return true; }
    if (win.isMinimized()) win.restore();
    win.show(); win.focus();
    return true;
  },
  close(id) { _live(id)?.close(); return true; },
  isOpen(id) { return !!_live(id); },
  pageOf(id) { const win = _live(id); return win ? { contents: win.webContents } : null; },
  fullscreen(contents, on) {
    const win = BrowserWindow.fromWebContents(contents);
    if (!win) return false;
    win.setFullScreen(on === true);
    return on === true;
  },
};

page.handle('window:control', [ROLE.panel], (event, action) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return false;
  if (action !== 'close') return false;  // the only one (no minimise or maximise: niri's keys)
  win.close();
  return true;
});

// ── What files-main.cjs is given ──
/** The environment apps Files opens start with: yours, less what's Electron's or an AppImage's (Atmos's terminalEnv). */
function cleanEnv(env) {
  const dropped = /^(APPDIR|APPIMAGE|ARGV0|OWD|ATMOS_SESSION|ATMOS_BIN_DIRS|ATMOS_FILES_SESSION_.*|ELECTRON_.*|CHROME_.*|ORIGINAL_XDG_CURRENT_DESKTOP|NODE_OPTIONS)$/;
  const appDir = env.APPDIR || null;
  const out = {};
  for (const [key, value] of Object.entries(env)) {
    if (dropped.test(key) || typeof value !== 'string') continue;
    if (appDir && ['PATH', 'LD_LIBRARY_PATH', 'XDG_DATA_DIRS', 'GSETTINGS_SCHEMA_DIR'].includes(key)) {
      const kept = value.split(':').filter(entry => entry && entry !== appDir && !entry.startsWith(`${appDir}/`));
      if (kept.length) out[key] = kept.join(':');
      continue;
    }
    out[key] = value;
  }
  // The Nix package's launcher (nix/session-env.sh) kept what the session had before it and Electron's own
  // wrapper changed it: the apps you open get the session's, not Electron's libraries and modules.
  for (const name of SESSION_VARS) {
    const saved = env[`ATMOS_FILES_SESSION_${name}`];
    if (typeof saved !== 'string') continue;  // not started by that launcher
    if (saved.startsWith('=')) out[name] = saved.slice(1);
    else delete out[name];                     // the session hadn't it
  }
  return out;
}
/** What nix/session-env.sh keeps (as ATMOS_FILES_SESSION_<name>: "=value", or "" when the session hadn't it). */
const SESSION_VARS = Object.freeze(['LD_LIBRARY_PATH', 'XDG_DATA_DIRS', 'GIO_EXTRA_MODULES', 'GDK_PIXBUF_MODULE_FILE']);

let _apps = null;
const appCatalog = () => (_apps ??= createAppCatalog());
/** An installed app started, detached (gtk-launch): { ok } or { ok: false, error }. */
function launchApp(id) {
  if (!appCatalog().has(id)) return { ok: false, error: 'That app isn’t installed' };
  const launcher = findSystemBin('gtk-launch');
  if (!launcher) return { ok: false, error: 'gtk-launch isn’t installed' };
  return new Promise(resolve => {
    try {
      const child = require('node:child_process').spawn(launcher, [id], { detached: true, stdio: 'ignore', env: appEnv(cleanEnv(process.env)) });
      child.once('error', error => resolve({ ok: false, error: error.message }));
      child.once('spawn', () => { child.unref(); resolve({ ok: true }); });
    } catch (error) {
      resolve({ ok: false, error: error.message });
    }
  });
}
const unsupported = code => () => { throw Object.assign(new Error('not in the standalone app'), { code }); };

const filesMain = createFilesMain({
  electron: { app, BrowserWindow, clipboard, ClipboardItem, nativeImage, protocol, shell, utilityProcess, webContents },
  page, roles, ROLE,
  // No Atmos session: no picker socket for other apps (Atmos's portal), no atmos-control.
  controlPath: () => null,
  appEnv: () => appEnv(cleanEnv(process.env)),
  panelWindows: () => panelWindows,
  appCatalog, launchApp,
  setWallpaper: unsupported('EWALLPAPER'),
  runInTerminal: () => false,
});

// ── Opening ──
/** What the command line names, made absolute against where it was run: paths, or file:// URIs as they are. */
function targetsOf(args, cwd) {
  return args.filter(arg => typeof arg === 'string' && arg && !arg.startsWith('--') && arg !== '.')
    .map(arg => (/^file:\/\//i.test(arg) ? arg : path.resolve(cwd, arg === '~' || arg.startsWith('~/') ? path.join(app.getPath('home'), arg.slice(1)) : arg)))
    .slice(0, 8);
}
/** Files at each (a folder: a tab there; a file: its folder, it chosen), or just brought forward. */
async function openTargets(targets) {
  if (!targets.length) { panelWindows.open(FILES); return; }
  for (const where of targets) await filesMain.openFromApp(/^file:\/\//i.test(where) ? where : pathToFileURL(where).href);
  panelWindows.open(FILES);
}
app.on('second-instance', (_event, _argv, workingDirectory, extra) => {
  const args = Array.isArray(extra?.argv) ? extra.argv : [];
  void openTargets(targetsOf(args, workingDirectory || process.cwd()));
});

app.on('window-all-closed', () => app.quit());

app.whenReady().then(async () => {
  registerPageProtocol();
  filesMain.registerProtocol();
  filesMain.start();
  await openTargets(targetsOf(argv, process.cwd()));
});

module.exports = { servedFile, targetsOf, cleanEnv };
