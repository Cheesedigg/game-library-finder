'use strict';
// Runs on any OS with made-up store folders in a temp directory: `node --test`
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const finder = require('../src');
const { storeOfRecord, LAUNCHER } = require('../src/windows');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'glf-test-'));
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
test.after(() => fs.rmSync(tmp, { recursive: true, force: true }));

// A fake Steam with two libraries and one game in each
const steamDir = path.join(tmp, 'Steam'), extraLib = path.join(tmp, 'Library2');
write(path.join(steamDir, 'steamapps', 'libraryfolders.vdf'), `"libraryfolders"\n{\n "0" { "path" "${steamDir.replace(/\\/g, '\\\\')}" }\n "1" { "path" "${extraLib.replace(/\\/g, '\\\\')}" }\n}`);
write(path.join(steamDir, 'steamapps', 'appmanifest_620.acf'), '"AppState"\n{\n "appid" "620"\n "name" "Portal 2"\n "installdir" "Portal 2"\n "buildid" "123"\n}');
fs.mkdirSync(path.join(steamDir, 'steamapps', 'common', 'Portal 2'), { recursive: true });
write(path.join(extraLib, 'steamapps', 'appmanifest_413150.acf'), '"AppState"\n{\n "appid" "413150"\n "name" "Stardew Valley"\n "installdir" "Stardew Valley"\n "buildid" "9"\n "BytesToDownload" "100"\n "BytesDownloaded" "40"\n}');
fs.mkdirSync(path.join(extraLib, 'steamapps', 'common', 'Stardew Valley'), { recursive: true });
write(path.join(extraLib, 'steamapps', 'appmanifest_999.acf'), '"AppState"\n{\n "appid" "999"\n "name" "Bad"\n "installdir" "..\\\\escape"\n}'); // refused
write(path.join(steamDir, 'config', 'loginusers.vdf'), '"users"\n{\n "76561190000000001"\n {\n "PersonaName" "Player One"\n "MostRecent" "1"\n }\n}');

// A fake Epic manifest folder and a Heroic/Legendary file
const epicDir = path.join(tmp, 'EpicManifests'), epicGame = path.join(tmp, 'Epic', 'Hades');
fs.mkdirSync(epicGame, { recursive: true });
write(path.join(epicDir, 'a.item'), JSON.stringify({ AppName: 'Min', DisplayName: 'Hades', InstallLocation: epicGame, AppVersionString: '1.38', LaunchExecutable: 'Hades.exe' }));
write(path.join(epicDir, 'b.item'), JSON.stringify({ AppName: 'Half', DisplayName: 'Half done', InstallLocation: epicGame, bIsIncompleteInstall: true }));
const heroicGame = path.join(tmp, 'Heroic', 'Celeste');
fs.mkdirSync(heroicGame, { recursive: true });
const legendary = path.join(tmp, 'installed.json');
write(legendary, JSON.stringify({ Salt: { app_name: 'Salt', title: 'Celeste', install_path: heroicGame, version: '1.4' } }));

// A fake Xbox app folder: a finished game, an unfinished download and an add-on
const xboxRoot = path.join(tmp, 'XboxGames');
const cfg = (name, exe) => `<Game><Identity Name="Pub.${name}" Version="1.2.3.0"/><ExecutableList>${exe ? `<Executable Name="${exe}" Id="Game"/>` : ''}</ExecutableList><ShellVisuals DefaultDisplayName="${name}"/></Game>`;
write(path.join(xboxRoot, 'Starfield', 'Content', 'MicrosoftGame.config'), cfg('Starfield', 'Starfield.exe'));
write(path.join(xboxRoot, 'Starfield', 'Content', 'Starfield.exe'), 'MZ');
write(path.join(xboxRoot, 'Downloading', 'Content', 'MicrosoftGame.config'), cfg('Downloading', 'Game.exe'));
write(path.join(xboxRoot, 'AddOn', 'Content', 'MicrosoftGame.config'), cfg('AddOn', null));

const options = { steamPath: steamDir, epicManifestDir: epicDir, legendaryFiles: [legendary], xboxRoots: [xboxRoot], windowsRegistry: false };

test('finds Steam games in every library and refuses unsafe folders', async () => {
  const games = await finder.installedSteamGames({ steamPath: steamDir });
  assert.deepEqual(games.map(g => g.name).sort(), ['Portal 2', 'Stardew Valley']);
  assert.equal(games.find(g => g.appId === '413150').downloading, true);
  assert.equal(games.find(g => g.appId === '620').version, '123');
});

test('lists signed-in Steam accounts', async () => {
  assert.deepEqual(await finder.steamAccounts({ steamPath: steamDir }), [{ steamId: '76561190000000001', name: 'Player One', mostRecent: true }]);
});

test('finds Epic and Heroic games, skipping unfinished installs', async () => {
  const games = await finder.installedEpicGames({ epicManifestDir: epicDir, legendaryFiles: [legendary] });
  assert.deepEqual(games.map(g => g.name), ['Hades', 'Celeste']);
  assert.equal(games[0].executable, path.join(epicGame, 'Hades.exe'));
});

test('finds Xbox games, skipping downloads in progress and add-ons', async () => {
  const games = await finder.installedXboxGames({ extraRoots: [xboxRoot] });
  assert.equal(games.length, 1);
  assert.equal(games[0].name, 'Starfield');
  assert.equal(games[0].launchAppId, 'Game');
  assert.equal(games[0].version, '1.2.3.0');
});

test('findInstalledGames merges stores, one entry per folder', async () => {
  const { games, errors } = await finder.findInstalledGames(options);
  assert.deepEqual(errors, []);
  assert.deepEqual(games.map(g => `${g.store}:${g.name}`), ['epic:Celeste', 'epic:Hades', 'steam:Portal 2', 'steam:Stardew Valley', 'xbox:Starfield']);
  assert.equal(games.find(g => g.name === 'Portal 2').id, 'steam-620');
  const only = await finder.findInstalledGames({ ...options, stores: ['epic'] });
  assert.ok(only.games.every(g => g.store === 'epic'));
});

test('reads Valve binary KeyValues', () => {
  const bytes = Buffer.concat([Buffer.from([0x00]), Buffer.from('root\0'), Buffer.from([0x01]), Buffer.from('name\0Portal\0'),
    Buffer.from([0x02]), Buffer.from('count\0'), Buffer.from([5, 0, 0, 0]), Buffer.from([0x08, 0x08])]);
  assert.deepEqual({ ...finder.parseBinaryKeyValues(bytes).root }, { name: 'Portal', count: 5 });
});

test('classifies registry records and skips launchers', () => {
  assert.equal(storeOfRecord({ key: 'Steam App 620', install: 'X' }), 'steam');
  assert.equal(storeOfRecord({ key: '1207658924_is1', publisher: 'GOG.com', install: 'D:\\GOG Games\\Game' }), 'gog');
  assert.equal(storeOfRecord({ key: 'x', publisher: 'Some Company', install: 'C:\\Tools' }), null);
  assert.ok(LAUNCHER.test('Epic Games Launcher'));
  assert.ok(LAUNCHER.test('Launcher'));
  assert.ok(!LAUNCHER.test('Hades'));
});

test('ownedSteamGames validates input and reads the Web API answer', async () => {
  await assert.rejects(finder.ownedSteamGames({ steamId: '123', apiKey: 'k' }));
  const fake = async () => ({ ok: true, json: async () => ({ response: { games: [{ appid: 620, name: 'Portal 2', playtime_forever: 90 }] } }) });
  const r = await finder.ownedSteamGames({ steamId: '76561190000000001', apiKey: 'k', fetchImpl: fake });
  assert.deepEqual(r, { private: false, games: [{ store: 'steam', appId: '620', name: 'Portal 2', playtimeMinutes: 90, lastPlayed: 0 }] });
});
