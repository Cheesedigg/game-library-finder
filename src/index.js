'use strict';
// game-library-finder: find PC games from every store, in plain JavaScript. Read-only: nothing is changed anywhere.
const fs = require('node:fs/promises');
const path = require('node:path');
const { stableId, clean } = require('./util');
const steam = require('./steam');
const { installedEpicGames } = require('./epic');
const { ownedGogGames } = require('./gog');
const { windowsInventory, storeOfRecord, LAUNCHER } = require('./windows');
const { installedXboxGames } = require('./xbox');

const STORES = {
  steam: 'Steam', epic: 'Epic Games', gog: 'GOG', xbox: 'Xbox / Game Pass', ea: 'EA app', ubisoft: 'Ubisoft Connect',
  battlenet: 'Battle.net', rockstar: 'Rockstar Games', amazon: 'Amazon Games', itch: 'itch.io',
};

/**
 * Finds every installed game on this PC.
 * @param {object} [options]
 * @param {string[]} [options.stores] only these stores (keys of STORES)
 * @param {string} [options.steamPath] Steam folder (found automatically when left out)
 * @param {string} [options.epicManifestDir] Epic Games Launcher manifest folder
 * @param {string[]} [options.legendaryFiles] Legendary / Heroic installed.json files
 * @param {string[]} [options.xboxRoots] extra folders that hold Xbox app games
 * @param {boolean} [options.checkFolders=true] skip games whose folder no longer exists
 * @param {boolean} [options.windowsRegistry=true] also read the Windows registry and app packages (Windows only)
 * @returns {Promise<{games: object[], errors: {store: string, message: string}[], scannedAt: string}>}
 */
async function findInstalledGames(options = {}) {
  const want = s => !options.stores || options.stores.includes(s);
  const errors = [];
  const onError = (store, e) => { if (errors.length < 100) errors.push({ store, message: String(e?.message || e).slice(0, 300) }); };
  const found = [];

  if (want('steam')) found.push(...await steam.installedSteamGames({ steamPath: options.steamPath, includeTools: options.includeTools }, onError));
  if (want('epic')) found.push(...await installedEpicGames(options, onError));

  const needsWindows = ['xbox', 'gog', 'ea', 'ubisoft', 'battlenet', 'rockstar', 'amazon', 'itch', 'steam'].some(want);
  const win = needsWindows && options.windowsRegistry !== false ? await windowsInventory() : { records: [], packages: [], drives: [] };
  if (win.error) onError('windows', win.error);
  for (const r of win.records.slice(0, 15000)) {
    const store = storeOfRecord(r);
    if (!store || !want(store)) continue;
    found.push({ store, storeId: r.key, name: /^\d+$/.test(r.name || '') ? path.basename(r.install || '') : r.name, installPath: r.install,
      version: r.version || null, appId: store === 'steam' ? String(r.key || '').match(/^Steam App (\d+)$/i)?.[1] : undefined, source: 'Windows installed apps' });
  }
  if (want('xbox')) found.push(...await installedXboxGames({ packages: win.packages, drives: win.drives, extraRoots: options.xboxRoots || [] }, onError));

  // One entry per install folder; launchers are skipped; folders that are gone are dropped.
  const games = [], seen = new Set();
  for (const g of found) {
    if (typeof g.installPath !== 'string' || !path.isAbsolute(g.installPath) || !clean(g.name) || LAUNCHER.test(clean(g.name))) continue;
    let installPath = path.normalize(g.installPath), readable = true;
    if (options.checkFolders !== false) {
      try { installPath = await fs.realpath(installPath); if (!(await fs.stat(installPath)).isDirectory()) continue; }
      catch (e) { if (g.store === 'xbox' && ['EACCES', 'EPERM'].includes(e.code)) readable = false; else continue; }
    }
    const key = installPath.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    games.push({ id: g.store === 'steam' && g.appId ? `steam-${g.appId}` : stableId(g.store, g.storeId || key), ...g, name: clean(g.name),
      storeName: STORES[g.store] || g.store, installPath, readable });
  }
  games.sort((a, b) => a.name.localeCompare(b.name) || a.store.localeCompare(b.store));
  return { games, errors, scannedAt: new Date().toISOString() };
}

module.exports = {
  STORES,
  findInstalledGames,
  installedSteamGames: steam.installedSteamGames,
  steamLibraries: steam.steamLibraries,
  findSteam: steam.findSteam,
  steamAccounts: steam.steamAccounts,
  ownedSteamGames: steam.ownedSteamGames,
  steamAchievements: steam.steamAchievements,
  parseBinaryKeyValues: steam.parseBinaryKeyValues,
  installedEpicGames,
  installedXboxGames,
  ownedGogGames,
};
