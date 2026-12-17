'use strict';
// Steam: installed games (app manifests), signed-in accounts, owned games (Steam Web API) and local achievements.
const fs = require('node:fs/promises');
const fsSync = require('node:fs');
const path = require('node:path');
const { readSmall, vdfValue, registryValue, clean } = require('./util');

/** Finds the Steam client folder: `steamPath` option, the registry, or the usual install folders. */
async function findSteam({ steamPath } = {}) {
  const candidates = [steamPath];
  if (!steamPath) {
    candidates.push(await registryValue('HKCU\\Software\\Valve\\Steam', 'SteamPath'));
    candidates.push(path.join(process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)', 'Steam'));
    candidates.push(path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Steam'));
    if (process.env.HOME) candidates.push(path.join(process.env.HOME, '.steam', 'steam'), path.join(process.env.HOME, '.local', 'share', 'Steam'),
      path.join(process.env.HOME, 'Library', 'Application Support', 'Steam'));
  }
  for (const dir of candidates.filter(Boolean)) {
    try { if ((await fs.stat(path.join(dir, 'steamapps'))).isDirectory()) return path.normalize(dir); } catch { /* try the next one */ }
  }
  return null;
}

/** Every Steam library folder: the Steam folder plus the extra libraries listed in libraryfolders.vdf. */
async function steamLibraries(options = {}) {
  const root = await findSteam(options);
  if (!root) return [];
  const roots = [root];
  try {
    const text = await readSmall(path.join(root, 'steamapps', 'libraryfolders.vdf'));
    roots.push(...[...text.matchAll(/"path"\s*"([^"\r\n]+)"/g)].map(m => m[1].replace(/\\\\/g, '\\')));
  } catch { /* a single library */ }
  return [...new Map(roots.map(r => [path.resolve(r).toLowerCase(), r])).values()];
}

// Steam's own runtimes and redistributables are not games (Steamworks Common Redistributables, Steam Linux Runtimes, Proton, SteamVR).
const STEAM_TOOLS = new Set(['228980', '1070560', '1391110', '1628350', '1493710', '2348590', '2805730', '250820', '858280', '961940', '1054830', '1113280', '1245040', '1420170', '1580130', '1887720', '2180100', '2230260', '3658110']);

/** Installed Steam games, read from each library's appmanifest_<appid>.acf files (Steam's runtimes left out unless includeTools). */
async function installedSteamGames(options = {}, onError = () => {}) {
  const games = [];
  for (const root of await steamLibraries(options)) {
    let files = [];
    try { files = await fs.readdir(path.join(root, 'steamapps')); } catch (e) { if (e.code !== 'ENOENT') onError('steam', e); continue; }
    for (const file of files.filter(f => /^appmanifest_\d{1,10}\.acf$/.test(f)).slice(0, 10000)) {
      try {
        const text = await readSmall(path.join(root, 'steamapps', file));
        const appId = vdfValue(text, 'appid'), dir = vdfValue(text, 'installdir');
        if (!options.includeTools && STEAM_TOOLS.has(appId)) continue;
        if (!appId || file !== `appmanifest_${appId}.acf` || !dir || dir === '.' || dir === '..' || /[\\/:]/.test(dir)) continue;
        const common = path.join(root, 'steamapps', 'common');
        const downloaded = Number(vdfValue(text, 'BytesDownloaded') || 0), total = Number(vdfValue(text, 'BytesToDownload') || 0);
        games.push({
          store: 'steam', storeId: appId, appId,
          name: vdfValue(text, 'name') || dir,
          installPath: path.join(common, dir),
          version: vdfValue(text, 'buildid'),
          downloading: total > 0 && downloaded < total,
          source: 'Steam app manifest',
        });
      } catch (e) { if (e.code !== 'ENOENT') onError('steam', e); }
    }
  }
  return games;
}

/** Steam accounts that have signed in on this PC (config/loginusers.vdf). */
async function steamAccounts(options = {}) {
  const root = await findSteam(options);
  if (!root) return [];
  let text = '';
  try { text = await readSmall(path.join(root, 'config', 'loginusers.vdf')); } catch { return []; }
  const accounts = [];
  for (const m of text.matchAll(/"(7656119\d{10})"\s*\{([^}]*)\}/g)) {
    accounts.push({ steamId: m[1], name: clean(vdfValue(m[2], 'PersonaName'), 60), mostRecent: vdfValue(m[2], 'MostRecent') === '1' });
  }
  return accounts.sort((a, b) => Number(b.mostRecent) - Number(a.mostRecent));
}

/**
 * Every game a Steam account owns, from Steam's official Web API (IPlayerService/GetOwnedGames).
 * Needs your own Steam Web API key (https://steamcommunity.com/dev/apikey) and a public game-details setting.
 */
async function ownedSteamGames({ steamId, apiKey, fetchImpl = globalThis.fetch } = {}) {
  if (!/^7656119\d{10}$/.test(String(steamId))) throw new Error('steamId must be a 17-digit SteamID64');
  if (!apiKey) throw new Error('apiKey is required (get one at https://steamcommunity.com/dev/apikey)');
  const url = new URL('https://api.steampowered.com/IPlayerService/GetOwnedGames/v1/');
  url.search = new URLSearchParams({ key: apiKey, steamid: steamId, include_appinfo: '1', include_played_free_games: '1', format: 'json' });
  const res = await fetchImpl(url, { headers: { accept: 'application/json' } });
  if (!res.ok) throw new Error(`Steam answered ${res.status}`);
  const games = (await res.json())?.response?.games;
  if (!Array.isArray(games)) return { private: true, games: [] }; // profile or game details are private
  return {
    private: false,
    games: games.map(g => ({ store: 'steam', appId: String(g.appid), name: clean(g.name), playtimeMinutes: g.playtime_forever || 0, lastPlayed: g.rtime_last_played ? g.rtime_last_played * 1000 : 0 })),
  };
}

/** Parses Valve's binary KeyValues (used by Steam's appcache/stats files). */
function parseBinaryKeyValues(buf) {
  let p = 0;
  const text = () => { const end = buf.indexOf(0, p); if (end < 0) throw new Error('Bad KeyValues data'); const s = buf.toString('utf8', p, end); p = end + 1; return s; };
  function group(depth) {
    if (depth > 24) throw new Error('KeyValues data is nested too deep');
    const out = Object.create(null);
    for (let n = 0; n < 200000; n++) {
      if (p >= buf.length) return out;
      const type = buf[p++];
      if (type === 0x08) return out;
      const key = text();
      if (type === 0x00) out[key] = group(depth + 1);
      else if (type === 0x01) out[key] = text();
      else if (type === 0x02) { out[key] = buf.readInt32LE(p); p += 4; }
      else if (type === 0x03) { out[key] = buf.readFloatLE(p); p += 4; }
      else if (type === 0x07) { out[key] = Number(buf.readBigUInt64LE(p)); p += 8; }
      else throw new Error(`Unknown KeyValues type 0x${type.toString(16)}`);
    }
    throw new Error('KeyValues data is too large');
  }
  return group(0);
}

/**
 * A game's achievements and what this PC's Steam user has unlocked, from Steam's local cache
 * (appcache/stats). No account or API key needed. Start the game once from Steam so the files exist.
 */
async function steamAchievements(appId, { steamPath, language = 'english' } = {}) {
  const id = String(appId ?? '');
  if (!/^\d{1,10}$/.test(id)) throw new Error('appId must be a Steam app id');
  const root = await findSteam({ steamPath });
  if (!root) return { found: false, reason: 'Steam was not found' };
  const stats = path.join(root, 'appcache', 'stats');
  let schema;
  try { schema = parseBinaryKeyValues(fsSync.readFileSync(path.join(stats, `UserGameStatsSchema_${id}.bin`))); }
  catch { return { found: false, reason: 'Steam has no achievement list for this game on this PC yet' }; }
  const first = o => (o && typeof o === 'object' ? o[Object.keys(o)[0]] : null);
  const pick = (o, want) => (o && typeof o === 'object' ? String(o[want] ?? o.english ?? first(o) ?? '') : typeof o === 'string' ? o : '');
  const defs = [];
  for (const [statId, stat] of Object.entries(first(schema)?.stats || {})) {
    if (!stat?.bits) continue;
    for (const [bitKey, b] of Object.entries(stat.bits)) {
      const bit = Number(b?.bit ?? bitKey);
      if (!Number.isInteger(bit) || bit < 0 || bit > 31) continue;
      defs.push({ statId, bit, apiName: String(b.name || ''), name: clean(pick(b.display?.name, language)) || clean(b.name), description: clean(pick(b.display?.desc, language), 300), hidden: String(b.display?.hidden ?? '0') === '1' });
    }
  }
  let progress = {};
  try {
    const mine = fsSync.readdirSync(stats).filter(f => new RegExp(`^UserGameStats_\\d+_${id}\\.bin$`).test(f))
      .map(f => ({ f, t: fsSync.statSync(path.join(stats, f)).mtimeMs })).sort((a, b) => b.t - a.t)[0];
    if (mine) progress = parseBinaryKeyValues(fsSync.readFileSync(path.join(stats, mine.f))).cache || {};
  } catch { /* nothing unlocked yet */ }
  const list = defs.map(d => {
    const c = progress[d.statId] || {}, unlocked = ((Number(c.data) >>> 0) & (1 << d.bit)) !== 0, at = Number(c.AchievementTimes?.[String(d.bit)]) || 0;
    return { apiName: d.apiName, name: d.name, description: d.description, hidden: d.hidden, unlocked, unlockedAt: unlocked && at ? at * 1000 : null };
  });
  return { found: true, total: list.length, unlocked: list.filter(a => a.unlocked).length, achievements: list };
}

module.exports = { findSteam, steamLibraries, installedSteamGames, steamAccounts, ownedSteamGames, steamAchievements, parseBinaryKeyValues };
