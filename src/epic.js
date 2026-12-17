'use strict';
// Epic Games Store: the launcher's install manifests, plus Legendary / Heroic (open-source Epic clients).
const fs = require('node:fs/promises');
const path = require('node:path');
const { readSmall } = require('./util');

const defaultManifestDir = () => path.join(process.env.ProgramData || 'C:\\ProgramData', 'Epic', 'EpicGamesLauncher', 'Data', 'Manifests');
const defaultLegendaryFiles = () => [
  path.join(process.env.APPDATA || '', 'heroic', 'legendaryConfig', 'legendary', 'installed.json'),
  path.join(process.env.USERPROFILE || process.env.HOME || '', '.config', 'legendary', 'installed.json'),
];

/** Installed Epic games (Epic Games Launcher manifests, then Legendary / Heroic). */
async function installedEpicGames({ epicManifestDir = defaultManifestDir(), legendaryFiles = defaultLegendaryFiles() } = {}, onError = () => {}) {
  const games = [];
  try {
    for (const file of (await fs.readdir(epicManifestDir)).filter(f => f.endsWith('.item')).slice(0, 10000)) {
      try {
        const d = JSON.parse(await readSmall(path.join(epicManifestDir, file)));
        if (!d.AppName || d.bIsIncompleteInstall || d.bIsApplication === false) continue;
        games.push({ store: 'epic', storeId: d.AppName, name: d.DisplayName || d.AppName, installPath: d.InstallLocation, version: d.AppVersionString || null,
          executable: d.LaunchExecutable ? path.join(d.InstallLocation || '', d.LaunchExecutable) : undefined, source: 'Epic Games Launcher manifest' });
      } catch (e) { onError('epic', e); }
    }
  } catch (e) { if (e.code !== 'ENOENT') onError('epic', e); }

  for (const file of legendaryFiles) {
    try {
      const data = JSON.parse(await readSmall(file));
      for (const [key, d] of Object.entries(data).slice(0, 10000)) {
        if (!d || typeof d !== 'object') continue;
        games.push({ store: 'epic', storeId: d.app_name || key, name: d.title || d.app_name || key, installPath: d.install_path, version: d.version || null,
          executable: d.executable ? path.join(d.install_path || '', d.executable) : undefined, source: 'Legendary / Heroic' });
      }
    } catch (e) { if (e.code !== 'ENOENT') onError('epic', e); }
  }
  return games;
}

module.exports = { installedEpicGames };
