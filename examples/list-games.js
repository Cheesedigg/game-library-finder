// Lists every installed game on this PC, grouped by store:  node examples/list-games.js
const { findInstalledGames, steamAccounts, ownedGogGames } = require('..');

(async () => {
  const { games, errors } = await findInstalledGames();
  const byStore = {};
  for (const g of games) (byStore[g.storeName] ||= []).push(g);
  for (const [store, list] of Object.entries(byStore)) {
    console.log(`\n${store} (${list.length})`);
    for (const g of list) console.log(`  ${g.name}${g.version ? `  [${g.version}]` : ''}\n    ${g.installPath}`);
  }
  if (errors.length) console.log('\nCould not read:', errors);

  console.log(`\nSteam accounts on this PC: ${(await steamAccounts()).length}`);
  const gog = ownedGogGames();
  console.log(`GOG Galaxy: ${gog.found ? `${gog.games.length} owned games` : 'not installed'}${gog.error ? ` (${gog.error})` : ''}`);
})();
