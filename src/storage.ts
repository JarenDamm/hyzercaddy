import { decodeCourse, type Course } from './course.ts';
import { decodeLayout, type PredefinedLayout } from './layout.ts';
import { decodeRound, type Round } from './round.ts';

export const CURRENT_DB_VERSION = 4;

// The subset shared by Expo SQLite and the real SQLite integration-test adapter.
export interface Database {
  execAsync(sql: string): Promise<void>;
  runAsync(sql: string, ...params: (string | number | null)[]): Promise<unknown>;
  getFirstAsync<T>(sql: string, ...params: (string | number | null)[]): Promise<T | null>;
  getAllAsync<T>(sql: string, ...params: (string | number | null)[]): Promise<T[]>;
}

export interface RoundStore {
  load(): Promise<Round | null>;
  save(round: Round): Promise<void>;
}

export interface AppStore {
  loadActiveRound(): Promise<Round | null>;
  saveRound(round: Round): Promise<void>;
  listFinishedRounds(): Promise<Round[]>;
  deleteRound(roundId: string): Promise<void>;
  listCourses(): Promise<Course[]>;
  saveCourse(course: Course): Promise<void>;
  deleteCourse(courseId: string): Promise<void>;
  listLayouts(): Promise<PredefinedLayout[]>;
  saveLayout(layout: PredefinedLayout): Promise<void>;
  deleteLayout(layoutId: string): Promise<void>;
  getPreference(key: string): Promise<string | null>;
  setPreference(key: string, value: string): Promise<void>;
}

const CREATE_V2_TABLES = `
  CREATE TABLE IF NOT EXISTS courses (
    id TEXT PRIMARY KEY,
    updated_at TEXT NOT NULL,
    snapshot TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS rounds (
    id TEXT PRIMARY KEY,
    status TEXT NOT NULL CHECK (status IN ('active', 'finished')),
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    finished_at TEXT,
    snapshot TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_rounds_status_updated
    ON rounds (status, updated_at DESC);
`;

const CREATE_V3_LAYOUTS_TABLE = `
  CREATE TABLE IF NOT EXISTS layouts (
    id TEXT PRIMARY KEY,
    course_id TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    snapshot TEXT NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_layouts_course_updated
    ON layouts (course_id, updated_at DESC);
`;

const CREATE_V4_PREFS_TABLE = `
  CREATE TABLE IF NOT EXISTS app_prefs (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`;

export function sqliteAppStore(db: Database): AppStore {
  let initialized = false;
  let queue: Promise<unknown> = Promise.resolve();

  function serial<T>(operation: () => Promise<T>): Promise<T> {
    const next = queue.then(operation);
    queue = next.catch(() => undefined);
    return next;
  }

  async function initialize() {
    if (initialized) return;
    const versionRow = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    if (!versionRow || versionRow.user_version > CURRENT_DB_VERSION) {
      throw new Error('Unsupported scorecard database version.');
    }

    await db.execAsync('PRAGMA journal_mode = WAL; PRAGMA synchronous = FULL;');

    if (versionRow.user_version === 0) {
      try {
        await db.execAsync(`BEGIN IMMEDIATE;
          ${CREATE_V2_TABLES}
          ${CREATE_V3_LAYOUTS_TABLE}
          ${CREATE_V4_PREFS_TABLE}
          PRAGMA user_version = ${CURRENT_DB_VERSION};
          COMMIT;`);
      } catch (error) {
        try {
          await db.execAsync('ROLLBACK');
        } catch {
          /* Preserve the migration error. */
        }
        throw error;
      }
    } else if (versionRow.user_version === 1) {
      // Preserve any existing v1 active_round record when upgrading directly to schema v4.
      const legacyRow = await db.getFirstAsync<{ snapshot: string }>(
        'SELECT snapshot FROM active_round WHERE slot = 1',
      );
      const migratedRound = legacyRow ? decodeRound(legacyRow.snapshot) : null;
      const migratedSnapshot = migratedRound ? JSON.stringify(migratedRound) : null;

      try {
        await db.execAsync(`BEGIN IMMEDIATE;
          ${CREATE_V2_TABLES}
          ${CREATE_V3_LAYOUTS_TABLE}
          ${CREATE_V4_PREFS_TABLE}`);
        if (migratedRound && migratedSnapshot) {
          await db.runAsync(
            `INSERT INTO rounds (id, status, created_at, updated_at, finished_at, snapshot)
             VALUES (?, ?, ?, ?, ?, ?)`,
            migratedRound.id,
            migratedRound.status,
            migratedRound.createdAt,
            migratedRound.createdAt,
            migratedRound.finishedAt,
            migratedSnapshot,
          );
        }
        await db.execAsync(`
          DROP TABLE active_round;
          PRAGMA user_version = ${CURRENT_DB_VERSION};
          COMMIT;`);
      } catch (error) {
        try {
          await db.execAsync('ROLLBACK');
        } catch {
          /* Preserve the migration error. */
        }
        throw error;
      }
    } else if (versionRow.user_version === 2) {
      try {
        await db.execAsync(`BEGIN IMMEDIATE;
          ${CREATE_V3_LAYOUTS_TABLE}
          ${CREATE_V4_PREFS_TABLE}
          PRAGMA user_version = ${CURRENT_DB_VERSION};
          COMMIT;`);
      } catch (error) {
        try {
          await db.execAsync('ROLLBACK');
        } catch {
          /* Preserve the migration error. */
        }
        throw error;
      }
    } else if (versionRow.user_version === 3) {
      try {
        await db.execAsync(`BEGIN IMMEDIATE;
          ${CREATE_V4_PREFS_TABLE}
          PRAGMA user_version = ${CURRENT_DB_VERSION};
          COMMIT;`);
      } catch (error) {
        try {
          await db.execAsync('ROLLBACK');
        } catch {
          /* Preserve the migration error. */
        }
        throw error;
      }
    }

    initialized = true;
  }

  return {
    loadActiveRound: () =>
      serial(async () => {
        await initialize();
        const row = await db.getFirstAsync<{ snapshot: string }>(
          "SELECT snapshot FROM rounds WHERE status = 'active' ORDER BY updated_at DESC LIMIT 1",
        );
        return row ? decodeRound(row.snapshot) : null;
      }),

    saveRound: (round) => {
      const snapshot = JSON.stringify(round);
      const now = new Date().toISOString();
      return serial(async () => {
        await initialize();
        const validated = decodeRound(snapshot);
        await db.runAsync(
          `INSERT INTO rounds (id, status, created_at, updated_at, finished_at, snapshot)
           VALUES (?, ?, ?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             status = excluded.status,
             updated_at = excluded.updated_at,
             finished_at = excluded.finished_at,
             snapshot = excluded.snapshot`,
          validated.id,
          validated.status,
          validated.createdAt,
          now,
          validated.finishedAt,
          snapshot,
        );
      });
    },

    listFinishedRounds: () =>
      serial(async () => {
        await initialize();
        const rows = await db.getAllAsync<{ snapshot: string }>(
          "SELECT snapshot FROM rounds WHERE status = 'finished' ORDER BY COALESCE(finished_at, updated_at) DESC, updated_at DESC",
        );
        return rows.map((row) => decodeRound(row.snapshot));
      }),

    deleteRound: (roundId) =>
      serial(async () => {
        await initialize();
        await db.runAsync('DELETE FROM rounds WHERE id = ?', roundId);
      }),

    listCourses: () =>
      serial(async () => {
        await initialize();
        const rows = await db.getAllAsync<{ snapshot: string }>(
          'SELECT snapshot FROM courses ORDER BY updated_at DESC',
        );
        return rows.map((row) => decodeCourse(row.snapshot));
      }),

    saveCourse: (course) => {
      const snapshot = JSON.stringify(course);
      return serial(async () => {
        await initialize();
        const validated = decodeCourse(snapshot);
        await db.runAsync(
          `INSERT INTO courses (id, updated_at, snapshot)
           VALUES (?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             updated_at = excluded.updated_at,
             snapshot = excluded.snapshot`,
          validated.id,
          validated.updatedAt,
          snapshot,
        );
      });
    },

    deleteCourse: (courseId) =>
      serial(async () => {
        await initialize();
        try {
          await db.execAsync('BEGIN IMMEDIATE');
          await db.runAsync('DELETE FROM layouts WHERE course_id = ?', courseId);
          await db.runAsync('DELETE FROM courses WHERE id = ?', courseId);
          await db.execAsync('COMMIT');
        } catch (error) {
          try {
            await db.execAsync('ROLLBACK');
          } catch {
            /* Preserve the delete error. */
          }
          throw error;
        }
      }),

    listLayouts: () =>
      serial(async () => {
        await initialize();
        const rows = await db.getAllAsync<{ snapshot: string }>(
          'SELECT snapshot FROM layouts ORDER BY updated_at DESC',
        );
        return rows.map((row) => decodeLayout(row.snapshot));
      }),

    saveLayout: (layout) => {
      const snapshot = JSON.stringify(layout);
      return serial(async () => {
        await initialize();
        const validated = decodeLayout(snapshot);
        await db.runAsync(
          `INSERT INTO layouts (id, course_id, updated_at, snapshot)
           VALUES (?, ?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET
             course_id = excluded.course_id,
             updated_at = excluded.updated_at,
             snapshot = excluded.snapshot`,
          validated.id,
          validated.courseId,
          validated.updatedAt,
          snapshot,
        );
      });
    },

    deleteLayout: (layoutId) =>
      serial(async () => {
        await initialize();
        await db.runAsync('DELETE FROM layouts WHERE id = ?', layoutId);
      }),

    getPreference: (key) =>
      serial(async () => {
        await initialize();
        const row = await db.getFirstAsync<{ value: string }>(
          'SELECT value FROM app_prefs WHERE key = ?',
          key,
        );
        return row ? row.value : null;
      }),

    setPreference: (key, value) =>
      serial(async () => {
        await initialize();
        await db.runAsync(
          `INSERT INTO app_prefs (key, value) VALUES (?, ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
          key,
          value,
        );
      }),
  };
}

export function sqliteRoundStore(db: Database): RoundStore {
  const store = sqliteAppStore(db);
  return {
    load: () => store.loadActiveRound(),
    save: (round) => store.saveRound(round),
  };
}
