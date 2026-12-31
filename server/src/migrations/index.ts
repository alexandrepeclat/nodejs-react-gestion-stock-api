import * as m002 from './002-liens-vers-description.js';

interface Migration {
  version: number;
  // Chaque migration déclare la forme des données qu'elle attend.
  up(data: any): void;
}

/** Par version croissante, sans trou. La version 1 est le format initial. */
const migrations: Migration[] = [m002];

export const DATA_VERSION = migrations.at(-1)!.version;

/** Amène `data` (modifié sur place) de sa version à `DATA_VERSION`. */
export function migrate(data: { version: number }): void {
  for (const migration of migrations) {
    if (migration.version <= data.version) continue;
    migration.up(data);
    data.version = migration.version;
  }
}
