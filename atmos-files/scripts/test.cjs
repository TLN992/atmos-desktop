'use strict';
/**
 * Atmos Files' own tests (core/system/files/**\/*.test.cjs, as extracted),
 * less the four that read Atmos's own main.js, preload.js and index.html as
 * their input: what they check is Atmos's wiring of Files, which isn't here.
 * And one whose own measuring tool fails with nixpkgs' ffmpeg (NIXPKGS below).
 *
 *   npm test [-- extra node --test arguments]
 */
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const ATMOS_ONLY = [
  "Atmos's own main.js: quickly, and each use is that name in the text",          // files-code-links.test.cjs
  "Atmos's own files: read to the end with nothing left open, pieces in order, quickly", // files-code.test.cjs
  'one folder icon: the main process requires it, the pages import it, the same', // files-icon.test.cjs
  'every separate program and worker Core starts is there',                      // files-icon.test.cjs
];
// Converting a GIF to WebP makes an animated WebP with every frame (its ANMF chunks: checked), but the test
// counts them with ffprobe, and nixpkgs' ffprobe (8.1) can't read an animated WebP back ("image data not
// found": 1). Its other checks (GIF, MP4, PNG, a video's size, never larger) pass when that one counts the file.
const NIXPKGS = [
  'convert at a size: a GIF stays moving, as a GIF, a WebP or an MP4; a video by its shorter side; never up', // files-tools.test.cjs
];
const escape = text => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const result = spawnSync(process.execPath, [
  '--test',
  ...[...ATMOS_ONLY, ...NIXPKGS].map(name => `--test-skip-pattern=^${escape(name)}$`),
  ...process.argv.slice(2),
  'core/**/*.test.cjs',
], { cwd: path.join(__dirname, '..'), stdio: 'inherit' });
process.exit(result.status ?? 1);
