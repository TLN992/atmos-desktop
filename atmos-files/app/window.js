/**
 * Atmos Files, standalone: the window around Files (what Atmos's
 * panel-window.js and files-panel.js do for it there). Three layouts, as
 * main.cjs asks in the query:
 *
 *   Files' window    its tabs are the title bar (files.css .files-titled)
 *   the picker       a title row with its label, Files below it choosing a
 *                    folder for Move to… / Copy to…
 *   --frame          the desktop's own title bar, Files' tabs inside
 *
 * No window buttons in any: the compositor (niri) closes, maximises and
 * fullscreens windows by its own keys.
 */
import { createFilesApp } from '../core/system/files/files-app.js';

const query = new URLSearchParams(location.search);
const pick = query.get('window') === 'pick';
const nativeFrame = query.get('frame') === '1';
const titleBar = !pick && !nativeFrame;

const win = window.atmosCore?.panelWindow;
const html = document.documentElement;
const header = document.querySelector('.panel-titlebar');
const label = document.querySelector('.panel-titlebar-label');
const body = document.querySelector('.panel-body');

// What crosses Electron's context bridge of an Error is its message: the preload puts the main
// process's code there, and it's given back as `code` (files-panel.js withCodes, as Atmos does).
const withCodes = bridge => (bridge ? Object.fromEntries(Object.entries(bridge).map(([name, call]) => [name, typeof call !== 'function' ? call
  : (...args) => {
    const result = call(...args);
    return result && typeof result.then === 'function'
      ? result.catch(error => { throw Object.assign(new Error(error?.message || 'EFAIL'), { code: error?.code || error?.message || 'EFAIL' }); })
      : result;
  }])) : null);
const api = withCodes(window.atmosCore?.files || null);
// A .atmos file (an Atmos plugin) is installed by Atmos, which isn't here: without this, Files shows it as
// any other file, with no Install button (files-app.js isPackage).
if (api) delete api.packageLook;

if (nativeFrame) html.dataset.nativeFrame = '';
else if (titleBar) {
  html.dataset.titleBar = '';
  html.style.setProperty('--panel-controls-w', '0px');  // the tabs' row reaches the right edge: no buttons there
} else header.hidden = false;      // the picker's title

const setTitle = text => {
  document.title = text;
  label.textContent = text;
};
setTitle(pick ? 'Choose a folder' : 'Files');

if (!api) {
  body.innerHTML = '<p class="standalone-error">Atmos Files needs its main process (run it with Electron: <code>npm start</code>).</p>';
} else {
  createFilesApp(body, {
    api,
    windowed: true,
    pick,
    titleBar,
    // `whole`: the title as it is (a picker's: "Move to"), not a folder's name with "— Files".
    onTitle: (text, { whole = false } = {}) => setTitle(whole ? text : `${text} — Files`),
    closeWindow: () => { void win?.control('close'); },
    // No maximiseWindow: a double-click on the tabs' row does nothing (niri maximises by its own key).
  });
}
