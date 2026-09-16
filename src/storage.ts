import { decodeRound, type Round } from './round.ts';

// The subset shared by Expo SQLite and the real SQLite integration-test adapter.
export interface Database {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: (string | number | null)[]): Promise<unknown>;
  getFirstAsync<T>(sql: string): Promise<T | null>;
}
export interface RoundStore {
  load(): Promise<Round | null>;
  save(round: Round): Promise<void>;
}

export function sqliteRoundStore(db: Database): RoundStore {
  let initialized = false;
  let queue: Promise<unknown> = Promise.resolve();
  function serial<T>(operation: () => Promise<T>): Promise<T> {
    const next = queue.then(operation);
    queue = next.catch(() => undefined);
    return next;
  }
  async function initialize() {
    if (initialized) return;
    const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    if (!version || version.user_version > 1) throw new Error('Unsupported scorecard database version.');
    await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');
    if (version.user_version === 0) {
      try {
        await db.execAsync(`BEGIN IMMEDIATE;
          CREATE TABLE active_round (
            slot INTEGER PRIMARY KEY CHECK (slot = 1),
            snapshot TEXT NOT NULL
          );
          PRAGMA user_version = 1;
          COMMIT;`);
      } catch (error) {
        try { await db.execAsync('ROLLBACK'); } catch { /* Preserve the migration error. */ }
        throw error;
      }
    }
    initialized = true;
  }
  return {
    load: () => serial(async () => {
      await initialize();
      const row = await db.getFirstAsync<{ snapshot: string }>('SELECT snapshot FROM active_round WHERE slot = 1');
      return row ? decodeRound(row.snapshot) : null;
    }),
    save: (round) => {
      // Capture now, before another caller can mutate the supplied object.
      const snapshot = JSON.stringify(round);
      return serial(async () => {
        await initialize();
        decodeRound(snapshot);
        // A single SQLite statement commits the entire snapshot atomically.
        await db.runAsync(`INSERT INTO active_round (slot, snapshot) VALUES (1, ?)
          ON CONFLICT(slot) DO UPDATE SET snapshot = excluded.snapshot`, snapshot);
      });
    },
  };
}
