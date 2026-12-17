'use strict';
// Windows: the "Installed apps" registry, store-specific registry keys (GOG, Ubisoft, EA, Rockstar, Battle.net),
// registered app packages (Microsoft Store / Xbox) and the drives list. One read-only PowerShell call.
const path = require('node:path');
const { execFile } = require('node:child_process');

const SCRIPT = String.raw`[Console]::OutputEncoding=[System.Text.UTF8Encoding]::new($false); $ErrorActionPreference='SilentlyContinue'; $rows=@();
foreach($root in @('HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\SOFTWARE\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*','HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\*')){Get-ItemProperty $root | ForEach-Object {if($_.DisplayName -and $_.InstallLocation){$rows+=@{name=[string]$_.DisplayName;install=[string]$_.InstallLocation;version=[string]$_.DisplayVersion;publisher=[string]$_.Publisher;key=[string]$_.PSChildName;kind='uninstall'}}}}
foreach($spec in @(@('gog','HKLM:\SOFTWARE\WOW6432Node\GOG.com\Games\*'),@('gog','HKLM:\SOFTWARE\GOG.com\Games\*'),@('ubisoft','HKLM:\SOFTWARE\WOW6432Node\Ubisoft\Launcher\Installs\*'),@('ea','HKLM:\SOFTWARE\WOW6432Node\EA Games\*'),@('ea','HKLM:\SOFTWARE\EA Games\*'),@('rockstar','HKLM:\SOFTWARE\WOW6432Node\Rockstar Games\*'),@('battlenet','HKLM:\SOFTWARE\WOW6432Node\Blizzard Entertainment\*'))){Get-ItemProperty $spec[1] | ForEach-Object {$folder=$_.path;if(!$folder){$folder=$_.InstallDir};if(!$folder){$folder=$_.'Install Dir'};if(!$folder){$folder=$_.InstallFolder};if(!$folder){$folder=$_.InstallPath};if($folder){$n=$_.gameName;if(!$n){$n=$_.DisplayName};if(!$n){$n=$_.PSChildName};$rows+=@{name=[string]$n;install=[string]$folder;version=[string]$_.buildId;key=[string]$_.PSChildName;kind=[string]$spec[0]}}}}
$packages=@();Get-AppxPackage | Where-Object {!$_.IsFramework -and !$_.IsResourcePackage} | ForEach-Object {$game=$false;try{$m=Get-AppxPackageManifest $_;$game=@($m.SelectNodes('//*[local-name()="Extension" and @Category="windows.gameExplorer"]')).Count -gt 0}catch{};$packages+=@{name=[string]$_.Name;install=[string]$_.InstallLocation;id=[string]$_.PackageFamilyName;version=[string]$_.Version;game=$game}}
@{records=$rows;packages=$packages;drives=@(Get-PSDrive -PSProvider FileSystem | ForEach-Object {$_.Root})} | ConvertTo-Json -Depth 5 -Compress`;

/** Reads the Windows inventory. Resolves `{ records, packages, drives, error? }` (empty lists outside Windows). */
function windowsInventory() {
  if (process.platform !== 'win32') return Promise.resolve({ records: [], packages: [], drives: [] });
  const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise(resolve => execFile(powershell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', SCRIPT],
    { windowsHide: true, timeout: 30000, maxBuffer: 16 * 1024 * 1024, encoding: 'utf8' }, (error, out, stderr) => {
      try {
        if (error) throw new Error(String(stderr || error.code || 'Windows inventory query failed').trim().slice(0, 300));
        const data = JSON.parse(out.replace(/^\uFEFF/, ''));
        const list = v => (Array.isArray(v) ? v : v ? [v] : []); // PowerShell turns a 1-item array into an object
        resolve({ records: list(data.records), packages: list(data.packages), drives: list(data.drives) });
      } catch (e) { resolve({ records: [], packages: [], drives: [], error: e.message }); }
    }));
}

/** Store launchers themselves are not games. */
const LAUNCHER = /^(?:Steam|Epic Games Launcher|GOG GALAXY|Ubisoft Connect|Uplay|EA app|EA Desktop|Origin|Battle\.net|Rockstar Games Launcher|Rockstar Games Social Club|Amazon Games|itch|Gaming Services|Xbox|Launcher)(?:\s+\d.*)?$/i;

/** Which store installed a registry record (or null when it is not a game from a known store). */
function storeOfRecord(r) {
  if (['gog', 'ubisoft', 'ea', 'rockstar', 'battlenet'].includes(r.kind)) return r.kind;
  const text = [r.key, r.publisher, r.install].join(' ');
  if (/^Steam App \d+$/i.test(r.key || '') || /steamapps[\\/]common/i.test(text)) return 'steam';
  if (/GOG\.com|[\\/]GOG Games[\\/]/i.test(text)) return 'gog';
  if (/Epic Games[\\/]/i.test(text)) return 'epic';
  if (/Ubisoft|Uplay/i.test(text)) return 'ubisoft';
  if (/Electronic Arts|EA Games|Origin Games/i.test(text)) return 'ea';
  if (/Battle\.net|Blizzard/i.test(text)) return 'battlenet';
  if (/Rockstar Games/i.test(text)) return 'rockstar';
  if (/Amazon Games/i.test(text)) return 'amazon';
  if (/[\\/]itch[\\/]|itch\.io/i.test(text)) return 'itch';
  return null;
}

module.exports = { windowsInventory, storeOfRecord, LAUNCHER };
