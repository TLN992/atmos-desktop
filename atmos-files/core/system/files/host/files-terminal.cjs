'use strict';
/**
 * The computer's own terminal, for / typed as Files' path where Atmos's Terminal isn't there (Files run on its own
 * under another desktop). None is named here; the first of:
 *   xdg-terminal-exec      the freedesktop way to ask for the default one, if it's installed
 *   $TERMINAL              the one you say
 *   an installed app       that calls itself a TerminalEmulator, the running desktop's own (KDE's under KDE) first
 * It's started in the folder, with nothing said to it: each has its own words for that, and all begin where they're started.
 */
const path = require('path');
const { execArgs } = require('./files-open.cjs');
const { findSystemBin } = require('../../../js/core/system-bin.cjs');

const XDG = '/usr/bin/xdg-terminal-exec';
/** Where a program of that name may be: the system's folders (system-bin.cjs, NixOS's too), then /usr/bin. */
const placesOf = name => [findSystemBin(name), path.join('/usr/bin', name)].filter(Boolean);

/** [program, ...arguments], or null. `apps` the catalogue's list, `execFor(id)` an app's Exec, `runs(file)` whether it's a program there. */
function terminalCommand({ env, apps, execFor, runs }) {
  const xdg = [findSystemBin('xdg-terminal-exec'), XDG].find(file => file && runs(file));
  if (xdg) return [xdg];
  const said = env.TERMINAL && (path.isAbsolute(env.TERMINAL) ? [env.TERMINAL] : placesOf(path.basename(env.TERMINAL))).find(file => runs(file));
  if (said) return [said];
  const desktops = (env.XDG_CURRENT_DESKTOP || '').split(':').filter(Boolean);
  const terminals = apps.filter(app => app.categories?.includes('TerminalEmulator'));
  const ofThisDesktop = app => app.categories.some(category => desktops.includes(category));
  for (const app of [...terminals.filter(ofThisDesktop), ...terminals]) {
    const args = execArgs(execFor(app.id) || '').filter(arg => !/^%[a-zA-Z]$/.test(arg));
    if (args.length) return args;
  }
  return null;
}

/** That terminal started in `folder`, on its own (it stays when Files goes). Throws ENOAPP (none), ESPAWN. */
function openTerminal({ folder, env, spawn, ...found }) {
  const fail = code => Object.assign(new Error('No terminal'), { code });
  const command = terminalCommand({ env, ...found });
  if (!command) return Promise.reject(fail('ENOAPP'));
  return new Promise((resolve, reject) => {
    const child = spawn(command[0], command.slice(1), { cwd: folder, env, detached: true, stdio: 'ignore' });
    child.once('error', () => reject(fail('ESPAWN')));
    child.once('spawn', () => { child.unref(); resolve(); });
  });
}

module.exports = { terminalCommand, openTerminal };
