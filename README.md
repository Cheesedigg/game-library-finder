<p align="center">
  <img src="https://raw.githubusercontent.com/Cheesedigg/game-library-finder/main/.github/banner.png" alt="game-library-finder: find every installed PC game, from every store, in plain JavaScript" width="100%">
</p>

# game-library-finder

[![npm](https://img.shields.io/npm/v/game-library-finder.svg?color=orange)](https://www.npmjs.com/package/game-library-finder) [![License: MIT](https://img.shields.io/badge/license-MIT-orange.svg)](LICENSE) ![Node.js 18+](https://img.shields.io/badge/node-%3E%3D18-brightgreen.svg) ![Dependencies: 0](https://img.shields.io/badge/dependencies-0-brightgreen.svg) ![Windows](https://img.shields.io/badge/platform-Windows-blue.svg)

Find the PC games installed on Windows from **every store**, in plain JavaScript.

- **Stores:** Steam, Epic Games, GOG, Xbox / PC Game Pass, EA app, Ubisoft Connect, Battle.net, Rockstar Games, Amazon Games and itch.io
- **Owned games:** your full Steam library (Steam Web API) and everything in GOG Galaxy
- **Steam achievements:** read from Steam's local files, with no account or key needed
- **Zero dependencies:** nothing to compile, and it works in Node.js and Electron
- **Read-only:** it never changes, starts or uploads anything

Made for and used in [CheeseDigg](https://github.com/Cheesedigg/cheesedigg-engine).

## Install

```sh
npm install game-library-finder
```

Node.js 18 or newer. Reading GOG Galaxy needs Node.js 22.5 or newer (built-in `node:sqlite`).

## Find installed games

```js
const { findInstalledGames } = require('game-library-finder');

const { games, errors } = await findInstalledGames();
for (const game of games) console.log(game.storeName, game.name, game.installPath);
```

Each game looks like this:

```js
{
  id: 'steam-620',
  store: 'steam',              // steam | epic | gog | xbox | ea | ubisoft | battlenet | rockstar | amazon | itch
  storeName: 'Steam',
  storeId: '620',
  appId: '620',                // Steam games only
  name: 'Portal 2',
  installPath: 'D:\\SteamLibrary\\steamapps\\common\\Portal 2',
  version: '19307283',         // the store's build or version, when it reports one
  executable: undefined,       // the main program, when the store names it (Epic, Xbox)
  downloading: false,          // Steam: still downloading
  readable: true,              // false for Xbox games in protected WindowsApps folders
  source: 'Steam app manifest'
}
```

Options:

| Option | What it does |
| --- | --- |
| `stores` | Only these stores, e.g. `['steam', 'xbox']` |
| `steamPath` | Steam folder (found automatically when left out) |
| `epicManifestDir` | Epic Games Launcher manifest folder |
| `legendaryFiles` | Legendary / Heroic `installed.json` files |
| `xboxRoots` | Extra folders that hold Xbox app games |
| `checkFolders` | Drop games whose folder no longer exists (default `true`) |
| `includeTools` | Also list Steam's own runtimes and redistributables (default `false`) |
| `windowsRegistry` | Also read the Windows registry and app packages (default `true`) |

A store that can't be read doesn't stop the scan. It shows up in `errors` with a short message.

## Where each store is read from

| Store | Source |
| --- | --- |
| Steam | `steamapps/appmanifest_*.acf` in every library listed in `libraryfolders.vdf` |
| Epic Games | Epic Games Launcher manifests (`*.item`), plus Legendary / Heroic `installed.json` |
| Xbox / Game Pass | `MicrosoftGame.config` in `XboxGames` folders, the folder named in each drive's `.GamingRoot`, and Windows app packages marked as games |
| GOG, EA, Ubisoft, Battle.net, Rockstar | Each store's own registry keys |
| Amazon, itch.io and others | Windows "Installed apps" registry entries recognized by publisher and folder |

Xbox games that the Xbox app is still downloading, and add-on packages, are left out.

## Steam accounts and owned games

```js
const { steamAccounts, ownedSteamGames } = require('game-library-finder');

const accounts = await steamAccounts(); // Steam accounts that signed in on this PC
const { games } = await ownedSteamGames({ steamId: accounts[0].steamId, apiKey: process.env.STEAM_API_KEY });
```

`ownedSteamGames` calls Steam's official [GetOwnedGames](https://partner.steamgames.com/doc/webapi/IPlayerService#GetOwnedGames) API. Get a key at https://steamcommunity.com/dev/apikey. The account's game details must be public, otherwise the result is `{ private: true, games: [] }`. Keep your API key on a server you control, not inside an app you ship.

## GOG Galaxy owned games

```js
const { ownedGogGames } = require('game-library-finder');

const { found, games } = ownedGogGames();
// games: [{ name, store, storeId, steamAppId, genres, releaseYear }]
```

This reads Galaxy's local database from a temporary copy, so Galaxy is never disturbed. It includes games from stores linked inside Galaxy. When Galaxy knows a game's Steam version, `steamAppId` is filled in.

## Steam achievements

```js
const { steamAchievements } = require('game-library-finder');

const result = await steamAchievements(620);
// { found: true, total: 51, unlocked: 12, achievements: [{ name, description, hidden, unlocked, unlockedAt }] }
```

This reads `appcache/stats` from Steam's own folder. The game needs to have been started once from Steam.

## Run the example

```sh
npm run example
```

## License

MIT, © CheeseDigg
