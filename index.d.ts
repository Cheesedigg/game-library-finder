export type StoreKey = 'steam' | 'epic' | 'gog' | 'xbox' | 'ea' | 'ubisoft' | 'battlenet' | 'rockstar' | 'amazon' | 'itch';

export interface InstalledGame {
  /** Stable id: `steam-<appid>` for Steam games, otherwise `<store>-<20 hex chars>`. */
  id: string;
  store: StoreKey;
  /** Human name of the store, e.g. "Xbox / Game Pass". */
  storeName: string;
  /** The store's own id (Steam app id, Epic AppName, Xbox package name, registry key, ...). */
  storeId?: string;
  name: string;
  installPath: string;
  /** Store build or version when the store reports one. */
  version?: string | null;
  /** Steam app id (Steam games only). */
  appId?: string;
  /** Main program, when the store names it (Epic, Xbox). */
  executable?: string;
  /** Xbox app entry id, to start the game the way the Xbox app does (`shell:AppsFolder\<PackageFamilyName>!<id>`). */
  launchAppId?: string;
  /** Steam: true while Steam is still downloading the game. */
  downloading?: boolean;
  /** False for Xbox games in protected WindowsApps folders. */
  readable: boolean;
  /** Where the game was found, e.g. "Steam app manifest". */
  source: string;
}

export interface FindOptions {
  stores?: StoreKey[];
  steamPath?: string;
  epicManifestDir?: string;
  legendaryFiles?: string[];
  xboxRoots?: string[];
  checkFolders?: boolean;
  windowsRegistry?: boolean;
  includeTools?: boolean;
}

export const STORES: Record<StoreKey, string>;

export function findInstalledGames(options?: FindOptions): Promise<{ games: InstalledGame[]; errors: { store: string; message: string }[]; scannedAt: string }>;

export function findSteam(options?: { steamPath?: string }): Promise<string | null>;
export function steamLibraries(options?: { steamPath?: string }): Promise<string[]>;
export function installedSteamGames(options?: { steamPath?: string; includeTools?: boolean }): Promise<Omit<InstalledGame, 'id' | 'storeName' | 'readable'>[]>;
export function steamAccounts(options?: { steamPath?: string }): Promise<{ steamId: string; name: string; mostRecent: boolean }[]>;
export function ownedSteamGames(options: { steamId: string; apiKey: string; fetchImpl?: typeof fetch }): Promise<{
  private: boolean;
  games: { store: 'steam'; appId: string; name: string; playtimeMinutes: number; lastPlayed: number }[];
}>;
export function steamAchievements(appId: string | number, options?: { steamPath?: string; language?: string }): Promise<
  | { found: false; reason: string }
  | { found: true; total: number; unlocked: number; achievements: { apiName: string; name: string; description: string; hidden: boolean; unlocked: boolean; unlockedAt: number | null }[] }
>;
export function parseBinaryKeyValues(buffer: Buffer): Record<string, unknown>;

export function installedEpicGames(options?: { epicManifestDir?: string; legendaryFiles?: string[] }): Promise<Omit<InstalledGame, 'id' | 'storeName' | 'readable'>[]>;
export function installedXboxGames(options?: { packages?: object[]; drives?: string[]; extraRoots?: string[] }): Promise<Omit<InstalledGame, 'id' | 'storeName' | 'readable'>[]>;

export function ownedGogGames(options?: { galaxyDatabase?: string; includeAddOns?: boolean }): {
  found: boolean;
  error?: string;
  games: { store: string; storeId: string; galaxyKey: string; name: string; steamAppId: string | null; genres: string[]; releaseYear: number | null }[];
};
