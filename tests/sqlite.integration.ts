import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createCourseDraft, sampleCourse } from '../src/course.ts';
import { createLayoutFromCourse } from '../src/layout.ts';
import {
  createRound,
  createRoundFromCourse,
  drawHoleSelection,
  finishRound,
  moveToHole,
  setScore,
} from '../src/round.ts';
import { CURRENT_DB_VERSION, sqliteAppStore, type Database } from '../src/storage.ts';

function adapter(db: DatabaseSync): Database {
  return {
    execAsync: async (sql) => {
      db.exec(sql);
    },
    runAsync: async (sql, ...params) => db.prepare(sql).run(...params),
    getFirstAsync: async <T>(sql: string, ...params: (string | number | null)[]) =>
      (db.prepare(sql).get(...params) as T | undefined) ?? null,
    getAllAsync: async <T>(sql: string, ...params: (string | number | null)[]) =>
      db.prepare(sql).all(...params) as T[],
  };
}

test('real SQLite v2 persists courses, active round, and finished history through close/reopen', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hyzercaddy-'));
  let db = new DatabaseSync(join(dir, 'round.db'));
  try {
    let store = sqliteAppStore(adapter(db));
    assert.equal(await store.loadActiveRound(), null);
    assert.deepEqual(await store.listCourses(), []);
    assert.deepEqual(await store.listFinishedRounds(), []);

    let id = 0;
    const nextId = () => String(++id);

    // Save a custom course and a personal layout.
    const course = createCourseDraft('Pine Valley', 2, nextId);
    course.holes[0]!.tees = [{ id: nextId(), label: 'Short' }];
    course.holes[0]!.baskets = [{ id: nextId(), label: 'A' }];
    course.holes[1]!.tees = [{ id: nextId(), label: 'Long' }];
    course.holes[1]!.baskets = [{ id: nextId(), label: 'B' }];
    await store.saveCourse(course);

    const layout = createLayoutFromCourse(course, 'Quick 2', 'first', nextId);
    await store.saveLayout(layout);

    // Save concurrent active round updates on custom course.
    const round = createRoundFromCourse({
      course,
      names: ["O'Brien", 'Taylor'],
      mode: 'random',
      newId: nextId,
    });
    const drawn = drawHoleSelection(round, 0, () => 0);
    const first = setScore(drawn, 0, round.players[0]!.id, 4);
    const last = moveToHole(setScore(first, 1, round.players[1]!.id, 'skipped'), 1);
    await Promise.all([store.saveRound(round), store.saveRound(first), store.saveRound(last)]);

    db.close();
    db = new DatabaseSync(join(dir, 'round.db'));
    store = sqliteAppStore(adapter(db));

    assert.deepEqual(await store.listCourses(), [course]);
    assert.deepEqual(await store.listLayouts(), [layout]);
    assert.deepEqual(await store.loadActiveRound(), last);

    // Trigger write failure preserves last committed record.
    db.exec("CREATE TRIGGER fail_save BEFORE UPDATE ON rounds BEGIN SELECT RAISE(ABORT, 'disk failure'); END;");
    await assert.rejects(store.saveRound(first), /disk failure/);
    assert.deepEqual(await store.loadActiveRound(), last);
    db.exec('DROP TRIGGER fail_save');

    // Finish the round and verify it moves to history and clears active round.
    const finished = finishRound(last, new Date('2026-12-02T19:00:00.000Z'));
    await store.saveRound(finished);
    assert.equal(await store.loadActiveRound(), null);
    assert.deepEqual(await store.listFinishedRounds(), [finished]);

    // Deleting a course also removes its associated layouts while preserving finished rounds.
    await store.deleteCourse(course.id);
    assert.deepEqual(await store.listCourses(), []);
    assert.deepEqual(await store.listLayouts(), []);
    assert.deepEqual(await store.listFinishedRounds(), [finished]);

    // Corrupt snapshot and future DB version fail closed without overwriting.
    db.exec("UPDATE rounds SET snapshot = 'broken'");
    await assert.rejects(store.listFinishedRounds());
    assert.equal(db.prepare('SELECT snapshot FROM rounds').get()!.snapshot, 'broken');

    db.exec(`PRAGMA user_version = ${CURRENT_DB_VERSION + 1}`);
    await assert.rejects(sqliteAppStore(adapter(db)).loadActiveRound(), /Unsupported/);
    assert.equal(db.prepare('PRAGMA user_version').get()!.user_version, CURRENT_DB_VERSION + 1);
  } finally {
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test('migrates a real schema v1 active_round database cleanly to v2 without data loss', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const legacyV1Round = {
      schemaVersion: 1,
      id: 'v1-round-1',
      createdAt: '2026-09-17T10:00:00.000Z',
      course: { id: sampleCourse.id, name: sampleCourse.name, revision: 1, sample: true },
      players: [
        { id: 'p1', name: 'Alex' },
        { id: 'p2', name: 'Taylor' },
      ],
      currentHole: 1,
      holes: [
        {
          id: 'h1',
          label: 'Pine tunnel',
          tee: { id: 't1', label: 'Short' },
          basket: { id: 'b1', label: 'Short' },
          par: 3,
          scores: { p1: 4, p2: 3 },
        },
        {
          id: 'h2',
          label: 'Meadow bend',
          tee: { id: 't2', label: 'Long' },
          basket: { id: 'b2', label: 'Middle' },
          par: 4,
          scores: { p1: 5, p2: 'skipped' },
        },
      ],
    };

    db.exec(`
      CREATE TABLE active_round (
        slot INTEGER PRIMARY KEY CHECK (slot = 1),
        snapshot TEXT NOT NULL
      );
      PRAGMA user_version = 1;
    `);
    db.prepare('INSERT INTO active_round (slot, snapshot) VALUES (1, ?)').run(
      JSON.stringify(legacyV1Round),
    );

    const store = sqliteAppStore(adapter(db));
    const active = await store.loadActiveRound();
    assert.ok(active);
    assert.equal(active.schemaVersion, 2);
    assert.equal(active.id, 'v1-round-1');
    assert.equal(active.currentHole, 1);
    assert.equal(active.holes[0]!.scores.p1, 4);
    assert.equal(active.holes[1]!.scores.p2, 'skipped');
    assert.equal(db.prepare('PRAGMA user_version').get()!.user_version, CURRENT_DB_VERSION);
    assert.equal(
      db.prepare("SELECT name FROM sqlite_master WHERE name = 'active_round'").get(),
      undefined,
    );
  } finally {
    db.close();
  }
});

test('an interrupted initial migration rolls back and can be retried', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const real = adapter(db);
    let failMigration = true;
    const store = sqliteAppStore({
      ...real,
      execAsync: async (sql) => {
        if (failMigration && sql.includes('CREATE TABLE IF NOT EXISTS courses')) {
          failMigration = false;
          db.exec('BEGIN IMMEDIATE; CREATE TABLE courses (id TEXT PRIMARY KEY, updated_at TEXT NOT NULL, snapshot TEXT NOT NULL);');
          throw new Error('interrupted migration');
        }
        await real.execAsync(sql);
      },
    });
    await assert.rejects(store.loadActiveRound(), /interrupted migration/);
    assert.equal(db.prepare('PRAGMA user_version').get()!.user_version, 0);
    assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name = 'courses'").get(), undefined);
    assert.equal(await store.loadActiveRound(), null);
    assert.equal(db.prepare('PRAGMA user_version').get()!.user_version, CURRENT_DB_VERSION);
    let id = 0;
    const round = createRound(['Alex'], () => String(++id));
    await store.saveRound(round);
    assert.deepEqual(await store.loadActiveRound(), round);
  } finally {
    db.close();
  }
});

test('queued saves capture their input and invalid snapshots preserve the committed round', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const store = sqliteAppStore(adapter(db));
    let id = 0;
    const round = createRound(['Alex'], () => String(++id));
    const expected = JSON.parse(JSON.stringify(round));
    const saving = store.saveRound(round);
    round.players[0]!.name = 'Changed after save was requested';
    round.holes[0]!.scores[round.players[0]!.id] = 4;
    await saving;
    assert.deepEqual(await store.loadActiveRound(), expected);
    round.holes[0]!.scores[round.players[0]!.id] = 0;
    await assert.rejects(store.saveRound(round), /invalid/);
    assert.deepEqual(await store.loadActiveRound(), expected);
    const valid = setScore(round, 0, round.players[0]!.id, 3);
    await store.saveRound(valid);
    assert.deepEqual(await store.loadActiveRound(), valid);
  } finally {
    db.close();
  }
});

test('migrates a schema v2 database to v3 preserving existing courses and rounds while adding layouts', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    let id = 0;
    const nextId = () => String(++id);
    const existingRound = createRound(['Alex'], nextId);
    db.exec(`
      CREATE TABLE courses (id TEXT PRIMARY KEY, updated_at TEXT NOT NULL, snapshot TEXT NOT NULL);
      CREATE TABLE rounds (
        id TEXT PRIMARY KEY,
        status TEXT NOT NULL CHECK (status IN ('active', 'finished')),
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        finished_at TEXT,
        snapshot TEXT NOT NULL
      );
      PRAGMA user_version = 2;
    `);
    db.prepare(
      'INSERT INTO rounds (id, status, created_at, updated_at, finished_at, snapshot) VALUES (?, ?, ?, ?, ?, ?)',
    ).run(
      existingRound.id,
      existingRound.status,
      existingRound.createdAt,
      existingRound.createdAt,
      null,
      JSON.stringify(existingRound),
    );

    const store = sqliteAppStore(adapter(db));
    const loaded = await store.loadActiveRound();
    assert.deepEqual(loaded, existingRound);
    assert.equal(db.prepare('PRAGMA user_version').get()!.user_version, CURRENT_DB_VERSION);

    const layout = createLayoutFromCourse(sampleCourse, 'Shorts', 'first', nextId);
    await store.saveLayout(layout);
    assert.deepEqual(await store.listLayouts(), [layout]);

    // Verify v4 app_prefs persists theme choice too.
    assert.equal(await store.getPreference('theme'), null);
    await store.setPreference('theme', 'dark');
    assert.equal(await store.getPreference('theme'), 'dark');
  } finally {
    db.close();
  }
});
