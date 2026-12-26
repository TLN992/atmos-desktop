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
  // ── From Atmos's core/preload.js (extract.sh): do not edit here ──
  files: (() => {
    const call = (channel, ...args) => ipcRenderer.invoke(channel, ...args).then(reply => {
      if (reply?.ok) return reply.value;
      throw Object.assign(new Error(String(reply?.code || 'EFAIL')), { code: String(reply?.code || 'EFAIL') });
    });
    const on = (channel, map) => callback => {
      const listener = (_event, ...args) => callback(...map(...args));
      ipcRenderer.on(channel, listener);
      return () => ipcRenderer.removeListener(channel, listener);
    };
    return {
      places: () => call('files:places'),
      // A removable drive ejected (unmounted and powered off) by its mount point; the places changed (a drive came or went).
      eject: where => call('files:eject', String(where)),
      // A drive unmounted by its mount point (a stick stays powered); the places changed.
      unmount: where => call('files:unmount', String(where)),
      // A drive the sidebar offers mounted (udisks, as you), by its device (/dev/sdb1): { path } where it's mounted.
      mount: device => call('files:mount', String(device)),
      onPlacesChanged: on('files:places-changed', () => []),
      list: (request, where) => call('files:list', Number(request), where),
      cancelList: request => call('files:list-cancel', Number(request)),
      infos: (dir, names) => call('files:infos', dir, names),
      open: where => call('files:open', where),
      viewerFirst: where => call('files:viewer-first', where),
      // A new Terminal tab in a folder (its menu, or / typed as the path).
      terminal: where => call('files:terminal', where),
      media: where => call('files:media', where),
      mediaKeep: tokens => call('files:media-keep', Array.isArray(tokens) ? tokens.map(String) : []),
      mediaRelease: except => call('files:media-release', Array.isArray(except) ? except.map(String) : []),
      fullscreen: on => call('files:fullscreen', on === true),
      thumbs: (tab, where, names) => call('files:thumbs', String(tab), where, Array.isArray(names) ? names : []),
      releaseThumbs: tab => call('files:thumbs-release', String(tab)),
      folderInfo: where => call('files:folder-info', where),
      audioInfo: where => call('files:audio-info', where),
      audioCover: (where, played = false) => call('files:audio-cover', where, played),
      audioShape: where => call('files:audio-shape', where),
      readText: where => call('files:read-text', where),
      history: where => call('files:history', where),
      historyAt: (where, id) => call('files:history-at', where, String(id)),
      writeText: (where, text, options = {}) => call('files:write-text', where, String(text), options),
      appsFor: where => call('files:apps-for', where),
      openWith: (where, id) => call('files:open-with', where, String(id)),
      wallpaper: where => call('files:wallpaper', where),
      mkdir: (parent, name) => call('files:mkdir', parent, String(name)),
      mkfile: (parent, name) => call('files:mkfile', parent, String(name)),
      rename: (where, name) => call('files:rename', where, String(name)),
      trash: paths => call('files:trash', paths),
      trashList: () => call('files:trash-list'),
      // The Applications place: the installed apps [{ id, name, generic, icon }], and one started ({ ok } or { ok: false, error }).
      apps: () => call('files:apps'),
      launchApp: id => call('files:launch-app', String(id)),
      // An app's details ({ id, name, generic, file, exec, steam }).
      appInfo: id => call('files:app-info', String(id)),
      // The tools (files-tools.cjs): convert with a preset, zip, extract; their progress; stopping the one running.
      convert: (paths, id, size = null) => call('files:convert', Array.isArray(paths) ? paths : [], String(id), size === null ? null : String(size)),
      compress: paths => call('files:compress', Array.isArray(paths) ? paths : []),
      extract: where => call('files:extract', where),
      cancelTool: () => call('files:tool-cancel'),
      onToolProgress: on('files:tool-progress', progress => [progress && typeof progress === 'object' ? progress : {}]),
      // Wine: whether it's installed; a Windows program run with it (its dialog's button).
      wine: () => call('files:wine'),
      runWithWine: where => call('files:run-wine', where),
      // Move to… / Copy to…: a folder chosen in Files' picker ({ title, acceptLabel, from }), or null.
      chooseFolder: ask => call('files:choose-folder', { title: String(ask?.title || ''), acceptLabel: String(ask?.acceptLabel || ''), from: typeof ask?.from === 'string' ? ask.from : null }),
      restore: items => call('files:restore', items),
      erase: items => call('files:erase', Array.isArray(items) ? items : []),
      emptyTrash: () => call('files:empty-trash'),
      // A drive's clean-up (files-clean.cjs): { space, items, folders }, and one of its items cleared: { failed } or { terminal }.
      cleanLook: where => call('files:clean-look', where),
      clean: (where, id) => call('files:clean', where, String(id)),
      plan: (sources, destination, mode) => call('files:plan', sources, destination, mode === 'move' ? 'move' : 'copy'),
      paste: (plan, answers) => call('files:paste', String(plan), answers),
      // Drag and drop: { items: [{ path, id }] } or { uris: [...] }, into a folder (or null: the Trash).
      dropSources: (what, destination) => call('files:drop-sources', what, destination ?? null),
      dropPlan: (id, mode) => call('files:drop-plan', String(id), mode === 'move' ? 'move' : 'copy'),
      dropTrash: id => call('files:drop-trash', String(id)),
      // A drag out to other apps as the system's file drag (Files' items { path, id }, checked): resolves when it ends.
      dragOut: items => call('files:drag-out', { items: Array.isArray(items) ? items : [] }),
      // Copy and Cut on the system's clipboard (Files' items { path, id }, checked): whether other apps got them too.
      clipOut: (items, mode) => call('files:clip-out', Array.isArray(items) ? items : [], mode === 'cut' ? 'cut' : 'copy'),
      // The clipboard's files: { ours } (Files' own copy), { uris, mode } (another app's) or null; and emptied after its cut.
      clipIn: () => call('files:clip-in'),
      clipDone: () => call('files:clip-done'),
      // The paths of files dropped in from another app (a DataTransfer's File objects), where the drag carried no URIs.
      droppedPaths: list => [...(list || [])].map(file => { try { return webUtils.getPathForFile(file) || null; } catch { return null; } }).filter(Boolean),
      device: where => call('files:device', where),
      // Search by name under a folder: { id }; batches and its end come as events.
      searchStart: (tab, ask) => call('files:search-start', String(tab), ask),
      searchCancel: id => call('files:search-cancel', String(id)),
      cancel: () => call('files:cancel'),
      undo: () => call('files:undo'),
      watch: (tab, where) => call('files:watch', String(tab), where),
      unwatch: tab => call('files:unwatch', String(tab)),
      bookmark: (where, label = '') => call('files:bookmark', where, String(label)),
      unbookmark: where => call('files:unbookmark', where),
      renameBookmark: (where, label) => call('files:rename-bookmark', where, String(label)),
      moveBookmark: (where, step) => call('files:move-bookmark', where, step < 0 ? -1 : 1),
      prefs: () => call('files:prefs'),
      setPrefs: change => call('files:set-prefs', change),
      copyText: text => call('files:copy-text', String(text)),
      takePending: () => call('files:take-pending'),
      // Files' picker window (the file chooser): what it's asked (with its nonce), and what was chosen for that request
      // (its nonce; { paths, folder, name, filter }, or null: cancelled).
      pickRequest: () => call('files:pick-request'),
      pickAnswer: (nonce, chosen) => call('files:pick-answer', String(nonce ?? ''), chosen === null ? null : {
        paths: Array.isArray(chosen?.paths) ? chosen.paths.slice(0, 4096) : [],
        folder: chosen?.folder ?? null, name: typeof chosen?.name === 'string' ? chosen.name : null,
        filter: Number.isInteger(chosen?.filter) ? chosen.filter : null,
      }),
      // Settings' switch (the desktop window).
      // "Open folders from other apps" (files-handler.cjs): { on, available, isDefault, previous, error? }.
      handler: () => ipcRenderer.invoke('files:handler'),
      setHandler: on => ipcRenderer.invoke('files:set-handler', on === true),
      // The file chooser: Atmos Files for every app's Open and Save dialogs (files-chooser.cjs).
      chooser: () => ipcRenderer.invoke('files:chooser'),
      setChooser: on => ipcRenderer.invoke('files:set-chooser', on === true),
      // "Index my files" (files-index.cjs): the switch and its options (on the drive's page), its status and its progress.
      setIndex: change => call('files:set-index', {
        ...(typeof change?.on === 'boolean' ? { on: change.on } : {}),
        ...(typeof change?.includeRepos === 'boolean' ? { includeRepos: change.includeRepos } : {}),
        ...(typeof change?.fts === 'boolean' ? { fts: change.fts } : {}),
        ...(typeof change?.hidden === 'boolean' ? { hidden: change.hidden } : {}),
      }),
      indexStatus: () => call('files:index-status'),
      indexOpen: (id, how) => call('files:index-open', Number(id), { show: how?.show === true }),
      // Fast search (Files' search box, the command bar's rev/find): { items, dropped, matched, capped, problems, ms } or { stale }.
      indexSearch: (query, options) => call('files:index-search', String(query), { limit: Number(options?.limit) || null, order: options?.order ? { key: String(options.order.key), descending: options.order.descending === true } : null }),
      indexFolderTotals: where => call('files:index-folder-totals', where),
      onIndexProgress: on('files:index-progress', status => [status && typeof status === 'object' ? status : {}]),
      onChunk: on('files:chunk', (request, entries) => [Number(request), Array.isArray(entries) ? entries : []]),
      // A listing's end, after its last chunk (files:list's reply may come before them).
      onListed: on('files:listed', request => [Number(request)]),
      onChanged: on('files:changed', (tab, change) => [String(tab), change || {}]),
      onProgress: on('files:progress', (plan, progress) => [String(plan), progress || {}]),
      onPending: on('files:pending', () => []),
      onSearchBatch: on('files:search-batch', (tab, id, items, progress) => [String(tab), String(id), Array.isArray(items) ? items : [], progress || {}]),
      onSearchDone: on('files:search-done', (tab, id, summary) => [String(tab), String(id), summary || {}]),
      onThumb: on('files:thumb', (tab, where, name, url, program) => [String(tab), where, name, typeof url === 'string' ? url : null,
        // A program's own name and version (files-programs.cjs), as text.
        program ? { name: typeof program.name === 'string' ? program.name.slice(0, 80) : null, version: typeof program.version === 'string' ? program.version.slice(0, 40) : null } : null]),
    };
  })(),
  // ── end of Atmos's ──
  // Its window closed (Files' last tab, the picker's Cancel): the only thing it asks of it. No minimise or
  // maximise: niri does those by its own keys.
  panelWindow: {
    control: action => ipcRenderer.invoke('window:control', action === 'close' ? action : null),
  },
});
