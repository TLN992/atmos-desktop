'use strict';
/**
 * Atmos Files standalone: the preload (sandboxed, context-isolated).
 *
 * The page gets what Atmos's own preload gives Files' window, and nothing
 * else: window.atmosCore.files (the block marked below is Atmos's
 * core/preload.js, copied in by extract.sh, character for character) and
 * window.atmosCore.panelWindow.control (closing its window).
 *
 * app/preload.cjs is made from this file by extract.sh: change this one.
 */
const { contextBridge, ipcRenderer, webUtils } = require('electron');

contextBridge.exposeInMainWorld('atmosCore', {
  /*@ATMOS_FILES_BRIDGE@*/
  // Its window closed (Files' last tab, the picker's Cancel): the only thing it asks of it. No minimise or
  // maximise: niri does those by its own keys.
  panelWindow: {
    control: action => ipcRenderer.invoke('window:control', action === 'close' ? action : null),
  },
});
