'use strict';
// GOG Galaxy: every game the player owns (GOG, plus games from stores linked inside Galaxy), from Galaxy's own database.
// The database is copied first and opened read-only, so Galaxy is never disturbed. Needs Node 22.5+ (built-in node:sqlite).
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { clean } = require('./util');

const PLATFORM = { gog: 'gog', steam: 'steam', epic: 'epic', xboxone: 'xbox', xbox: 'xbox', winstore: 'xbox', uplay: 'ubisoft', origin: 'ea', ea: 'ea', battlenet: 'battlenet', amazon: 'amazon', humble: 'humble', itch: 'itch', rockstar: 'rockstar' };
const defaultDatabase = () => path.join(process.env.ProgramData || 'C:\\ProgramData', 'GOG.com', 'Galaxy', 'storage', 'galaxy-2.0.db');

/** Games owned in GOG Galaxy. Returns `{ found, games, error? }`. */
function ownedGogGames({ galaxyDatabase = defaultDatabase(), includeAddOns = false } = {}) {
  if (!fs.existsSync(galaxyDatabase)) return { found: false, games: [] };
  let DatabaseSync;
  try { ({ DatabaseSync } = require('node:sqlite')); } catch { return { found: true, games: [], error: 'Reading GOG Galaxy needs Node.js 22.5 or newer (node:sqlite)' }; }
  const copy = path.join(os.tmpdir(), `game-library-finder-galaxy-${process.pid}-${Date.now()}.db`);
  try {
    fs.copyFileSync(galaxyDatabase, copy);
    const db = new DatabaseSync(copy, { readOnly: true });
    try {
      const rows = db.prepare(`select lr.releaseKey k, t.type ty, gp.value v from LibraryReleases lr
        join GamePieces gp on gp.releaseKey = lr.releaseKey join GamePieceTypes t on t.id = gp.gamePieceTypeId
        where t.type in ('title', 'allGameReleases', 'meta')`).all();
      const byKey = new Map();
      for (const r of rows) {
        const e = byKey.get(r.k) || { key: r.k };
        let json = null; try { json = JSON.parse(r.v); } catch { /* skip */ }
        if (r.ty === 'title') e.title = clean(json?.title);
        if (r.ty === 'allGameReleases') e.releases = Array.isArray(json?.releases) ? json.releases : [];
        if (r.ty === 'meta') { e.genres = Array.isArray(json?.genres) ? json.genres.map(g => clean(g, 40)) : []; e.releaseYear = json?.releaseDate ? new Date(json.releaseDate * 1000).getUTCFullYear() : null; }
        byKey.set(r.k, e);
      }
      let games = [...byKey.values()].filter(e => e.title).map(e => {
        const prefix = String(e.key).split('_')[0];
        const steamRelease = (e.releases || []).map(x => /^steam_(\d{1,10})$/.exec(x)).find(Boolean);
        return { store: PLATFORM[prefix] || prefix, storeId: String(e.key).slice(prefix.length + 1), galaxyKey: e.key, name: e.title,
          steamAppId: steamRelease ? steamRelease[1] : prefix === 'steam' ? String(e.key).slice(6) : null, genres: e.genres || [], releaseYear: e.releaseYear || null };
      });
      if (!includeAddOns) { // Galaxy lists DLC as owned releases named "<owned title> - <add-on>"
        const titles = new Set(games.map(g => g.name.toLowerCase()));
        games = games.filter(g => { const i = g.name.indexOf(' - '); return !(i > 0 && titles.has(g.name.slice(0, i).toLowerCase())); });
      }
      return { found: true, games };
    } finally { db.close(); }
  } catch (e) {
    return { found: true, games: [], error: `GOG Galaxy's database could not be read: ${e.message}` };
  } finally { try { fs.unlinkSync(copy); } catch { /* already gone */ } }
}

module.exports = { ownedGogGames };
