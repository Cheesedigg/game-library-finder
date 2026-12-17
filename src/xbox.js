'use strict';
// Xbox app / PC Game Pass / Microsoft Store games: MicrosoftGame.config in each game folder (XboxGames folders, the
// folder named in each drive's .GamingRoot file, and registered Windows app packages marked as games).
const fs = require('node:fs/promises');
const path = require('node:path');
const { readSmall, xmlAttribute } = require('./util');

/** Reads one game folder. Returns a game, or null for add-ons, unfinished downloads and non-games. */
async function readXboxFolder(folder, { fallbackName, packageId, packageVersion, registeredGame = false } = {}) {
  let xml = null, dir = folder;
  for (const rel of ['MicrosoftGame.config', path.join('Content', 'MicrosoftGame.config')]) {
    try { xml = await readSmall(path.join(folder, rel), 512 * 1024); dir = path.dirname(path.join(folder, rel)); break; } catch { /* next */ }
  }
  if (!xml && !registeredGame) return null;
  const exeName = xml ? xmlAttribute(xml, 'Executable', 'Name') : null;
  if (xml && !exeName) return null; // add-on / bonus content package
  let executable;
  if (exeName && /^[\w .()\\/-]{1,160}\.exe$/i.test(exeName) && !exeName.split(/[\\/]/).includes('..')) {
    executable = path.join(dir, exeName);
    try { await fs.stat(executable); } catch (e) { if (e.code === 'ENOENT') return null; } // still downloading (or locked: kept)
  }
  const shown = xml ? xmlAttribute(xml, 'ShellVisuals', 'DefaultDisplayName') : null;
  const appId = xml ? xmlAttribute(xml, 'Executable', 'Id') : null;
  return {
    store: 'xbox',
    storeId: (xml && xmlAttribute(xml, 'Identity', 'Name')) || packageId || path.basename(folder),
    name: shown && !/^ms-resource:/i.test(shown) ? shown : fallbackName || path.basename(folder),
    installPath: xml ? dir : folder,
    version: (xml && xmlAttribute(xml, 'Identity', 'Version')) || packageVersion || null,
    executable,
    launchAppId: appId && /^[\w.-]{1,64}$/.test(appId) ? appId : undefined,
    source: xml ? 'MicrosoftGame.config' : 'Registered Windows game package',
  };
}

/** Folders where the Xbox app installs games: <drive>\XboxGames plus the folder named in <drive>\.GamingRoot. */
async function xboxRoots(drives) {
  const roots = new Set();
  for (const drive of drives) {
    roots.add(path.join(drive, 'XboxGames'));
    try {
      const marker = path.join(drive, '.GamingRoot');
      if ((await fs.stat(marker)).size > 4096) continue;
      const data = await fs.readFile(marker);
      if (data.subarray(0, 4).toString() !== 'RGBX') continue;
      const relative = data.subarray(8).toString('utf16le').replace(/\0.*$/s, '').replace(/^[\\/]+/, '');
      const target = path.resolve(drive, relative), rel = path.relative(drive, target);
      if (relative && !rel.startsWith('..') && !path.isAbsolute(rel)) roots.add(target);
    } catch { /* no marker on this drive */ }
  }
  return [...roots];
}

/** Installed Xbox / Game Pass / Microsoft Store games. */
async function installedXboxGames({ packages = [], drives = [], extraRoots = [] } = {}, onError = () => {}) {
  const games = [];
  for (const p of packages.slice(0, 4000)) {
    if (!p?.install) continue;
    try { const g = await readXboxFolder(p.install, { fallbackName: p.name, packageId: p.id, packageVersion: p.version, registeredGame: p.game === true }); if (g) games.push(g); }
    catch (e) { onError('xbox', e); }
  }
  for (const root of [...await xboxRoots(drives), ...extraRoots]) {
    let entries = [];
    try { entries = await fs.readdir(root, { withFileTypes: true }); } catch (e) { if (e.code !== 'ENOENT') onError('xbox', e); continue; }
    for (const e of entries.slice(0, 2000)) {
      if (!e.isDirectory() || e.isSymbolicLink()) continue;
      try { const g = await readXboxFolder(path.join(root, e.name), { fallbackName: e.name }); if (g) games.push(g); } catch (err) { onError('xbox', err); }
    }
  }
  return games;
}

module.exports = { installedXboxGames, readXboxFolder, xboxRoots };
