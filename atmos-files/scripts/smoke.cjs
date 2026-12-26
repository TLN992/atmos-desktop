'use strict';
/**
 * A smoke test of the whole app, with no window on screen: Electron's
 * headless platform, a settings and cache folder of its own (your home is
 * listed, nothing in it is written), Files' window loaded and checked, its
 * folder picker (Move to… / Copy to…) opened and closed, pictures of both
 * saved, then quit.
 *
 *   electron --ozone-platform=headless scripts/smoke.cjs [out.png] [folder] [--frame]
 *
 * Fails (exit 1) on a page error, on Files not drawing its window, on
 * nothing listed, on no thumbnail for a folder with pictures (x86_64), or on
 * the picker not coming (or not cancelling).
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const self = process.argv.findIndex(arg => arg.endsWith('smoke.cjs'));
const args = process.argv.slice(self + 1).filter(arg => !arg.startsWith('--'));
const out = path.resolve(args.find(arg => arg.endsWith('.png')) || path.join(os.tmpdir(), 'atmos-files-smoke.png'));
const pickOut = out.replace(/\.png$/, '-picker.png');
// The app is given the folder alone (main.cjs reads its own arguments from process.argv, after this script's path).
process.argv = [...process.argv.slice(0, self + 1), ...process.argv.slice(self + 1).filter(arg => arg === '--frame'), ...args.filter(arg => !arg.endsWith('.png'))];
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'atmos-files-smoke-'));
process.env.XDG_CONFIG_HOME = path.join(scratch, 'config');
process.env.XDG_CACHE_HOME = path.join(scratch, 'cache');

const { app, BrowserWindow } = require('electron');
const problems = [];
const fail = message => { problems.push(message); };
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** The page's state, again until `done(state)` or `tries` run out. */
async function until(win, done, tries = 80) {
  let state = null;
  for (let i = 0; i < tries; i++) {
    state = await win.webContents.executeJavaScript(`(() => ({
      app: !!document.querySelector('.files-app'),
      titled: !!document.querySelector('.files-app.files-titled'),
      pickbar: !!document.querySelector('.files-pickbar'),
      places: document.querySelectorAll('.files-sidebar .files-place').length,
      rows: document.querySelectorAll('.files-canvas .files-name').length,
      images: document.querySelectorAll('.files-canvas [data-kind="image"], .files-canvas [data-kind="video"]').length,
      thumbs: [...document.querySelectorAll('.files-canvas img.files-thumb')].filter(img => img.complete && img.naturalWidth > 0).length,
      crumbs: [...document.querySelectorAll('.files-crumbs button, .files-crumbs span')].map(el => el.textContent.trim()).filter(Boolean).join(' > '),
      count: document.querySelector('.files-count')?.textContent.trim() || '',
      title: document.title,
      buttons: document.querySelectorAll('.panel-titlebar button').length,
      header: !document.querySelector('.panel-titlebar')?.hidden,
      tabsRight: getComputedStyle(document.querySelector('.files-titled > .files-tabs') || document.body).marginRight,
      bridge: typeof window.atmosCore?.files?.list,
    }))()`);
    if (done(state)) break;
    await sleep(100);
  }
  return state;
}

let mainSeen = false;
app.on('browser-window-created', (_event, win) => {
  win.setBounds({ width: 1180, height: 760 });
  win.webContents.on('console-message', details => { if (details.level === 'error') fail(`console: ${details.message}`); });
  win.webContents.on('render-process-gone', (_e, details) => fail(`renderer gone: ${details.reason}`));
  win.webContents.on('preload-error', (_e, file, error) => fail(`preload ${file}: ${error.message}`));
  if (mainSeen) return; // the picker: checked below
  mainSeen = true;
  win.webContents.once('did-finish-load', async () => {
    try {
      const state = await until(win, s => s.app && s.rows > 0 && s.count);
      console.log('[smoke] files:', JSON.stringify(state));
      if (state.bridge !== 'function') fail('the preload bridge is missing');
      if (!state.app) fail('Files did not draw its window');
      if (!state.places) fail('no places in the sidebar');
      if (!state.rows) fail('nothing listed');
      // No window buttons (niri's keys do that): no title row over the tabs, which reach the right edge.
      if (state.buttons) fail(`${state.buttons} window button(s)`);
      if (state.header) fail('a title row over Files’ tabs');
      if (state.titled && state.tabsRight !== '0px') fail(`the tabs stop ${state.tabsRight} short of the right edge`);
      // Thumbnails (made in the sandbox: files-sandbox.cjs, x86_64 only), when there are pictures or videos.
      if (state.images) {
        const shown = await until(win, s => s.thumbs >= s.images);
        console.log(`[smoke] thumbnails: ${shown.thumbs} of ${shown.images} pictures and videos`);
        if (!shown.thumbs && process.arch === 'x64') fail('no thumbnail was made (the sandbox)');
      }
      fs.writeFileSync(out, (await win.webContents.capturePage()).toPNG());
      console.log(`[smoke] picture: ${out}`);

      // Move to…: Files asks main for a folder; main opens the picker window (app/main.cjs panelWindows).
      await win.webContents.executeJavaScript(`window.__chosen = window.atmosCore.files.chooseFolder({ title: 'Move to', acceptLabel: 'Move here' }).then(v => ({ value: v }), e => ({ error: e.message })); 0`);
      let picker = null;
      for (let i = 0; i < 50 && !picker; i++) { await sleep(100); picker = BrowserWindow.getAllWindows().find(other => other !== win) || null; }
      if (!picker) { fail('the picker window did not open'); return; }
      await new Promise(resolve => (picker.webContents.isLoading() ? picker.webContents.once('did-finish-load', resolve) : resolve()));
      const pick = await until(picker, s => s.pickbar && s.rows > 0);
      console.log('[smoke] picker:', JSON.stringify(pick));
      if (!pick.pickbar) fail('the picker has no pick bar');
      if (pick.titled) fail('the picker drew Files’ titled tabs');
      if (!pick.header || pick.buttons) fail('the picker should have its title row, without buttons');
      fs.writeFileSync(pickOut, (await picker.webContents.capturePage()).toPNG());
      console.log(`[smoke] picture: ${pickOut}`);
      picker.close(); // closing it cancels: chooseFolder answers null
      const chosen = await win.webContents.executeJavaScript('window.__chosen');
      console.log('[smoke] picker closed:', JSON.stringify(chosen));
      if (!('value' in chosen) || chosen.value !== null) fail(`closing the picker should answer null, not ${JSON.stringify(chosen)}`);

      // Started by the Nix launcher (or the dev shell): the apps Files opens get the session's environment back.
      if (typeof process.env.ATMOS_FILES_SESSION_XDG_DATA_DIRS === 'string') {
        const given = appMain.cleanEnv(process.env);
        const wrong = ['LD_LIBRARY_PATH', 'XDG_DATA_DIRS', 'GIO_EXTRA_MODULES', 'GDK_PIXBUF_MODULE_FILE'].filter(name => {
          const saved = process.env[`ATMOS_FILES_SESSION_${name}`];
          return saved.startsWith('=') ? given[name] !== saved.slice(1) : name in given;
        });
        const leaked = Object.keys(given).filter(name => /^(ATMOS_BIN_DIRS|ATMOS_FILES_SESSION_|CHROME_|ELECTRON_)/.test(name));
        console.log(`[smoke] apps' environment: the session's${wrong.length ? `, except ${wrong.join(', ')}` : ''}; Electron's own kept out: ${leaked.length ? leaked.join(', ') : 'yes'}`);
        if (wrong.length || leaked.length) fail('the apps Files opens would not get the session’s environment');
      }
    } catch (error) {
      fail(`smoke: ${error.message}`);
    } finally {
      for (const problem of problems) console.error(`[smoke] FAIL ${problem}`);
      console.log(problems.length ? '[smoke] FAILED' : '[smoke] OK');
      fs.rmSync(scratch, { recursive: true, force: true });
      app.exit(problems.length ? 1 : 0);
    }
  });
});

// The app: this folder's, or a built package's files (ATMOS_FILES_SMOKE_APP: scripts/nixos-test.sh --smoke).
console.log(`[smoke] app: ${process.env.ATMOS_FILES_SMOKE_APP || path.join(__dirname, "..")}, electron ${process.versions.electron}`);
const appMain = require(process.env.ATMOS_FILES_SMOKE_APP ? path.join(process.env.ATMOS_FILES_SMOKE_APP, "app", "main.cjs") : "../app/main.cjs");
