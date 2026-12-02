import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRound, moveToHole, setScore } from '../src/round.ts';
import { sqliteRoundStore, type Database } from '../src/storage.ts';

function adapter(db: DatabaseSync): Database {
  return {
    execAsync: async (sql) => { db.exec(sql); },
    runAsync: async (sql, ...params) => db.prepare(sql).run(...params),
    getFirstAsync: async <T>(sql: string) => (db.prepare(sql).get() as T | undefined) ?? null,
  };
}

test('real SQLite persists a full snapshot through close/reopen; failed writes and queue recovery', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hyzercaddy-'));
  let db = new DatabaseSync(join(dir, 'round.db'));
  try {
    let store = sqliteRoundStore(adapter(db));
    assert.equal(await store.load(), null);
    let id = 0;
    const round = createRound(["O'Brien", 'Taylor'], () => String(++id));
    const first = setScore(round, 0, round.players[0]!.id, 4);
    const last = moveToHole(setScore(first, 1, round.players[1]!.id, 'skipped'), 2);
    await Promise.all([store.save(round), store.save(first), store.save(last)]);
    db.close();
    db = new DatabaseSync(join(dir, 'round.db'));
    store = sqliteRoundStore(adapter(db));
    assert.deepEqual(await store.load(), last);
    db.exec("CREATE TRIGGER fail_save BEFORE UPDATE ON active_round BEGIN SELECT RAISE(ABORT, 'disk failure'); END;");
    await assert.rejects(store.save(first), /disk failure/);
    assert.deepEqual(await store.load(), last);
    db.exec('DROP TRIGGER fail_save');
    await store.save(first);
    assert.deepEqual(await store.load(), first);
    db.exec("UPDATE active_round SET snapshot = 'broken'");
    await assert.rejects(store.load());
    assert.equal(db.prepare('SELECT snapshot FROM active_round').get()!.snapshot, 'broken');
    db.exec('PRAGMA user_version = 2');
    await assert.rejects(sqliteRoundStore(adapter(db)).load(), /Unsupported/);
    assert.equal(db.prepare('PRAGMA user_version').get()!.user_version, 2);
  } finally { db.close(); rmSync(dir, { recursive: true, force: true }); }
});

test('an interrupted initial migration rolls back and can be retried', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const real = adapter(db);
    let failMigration = true;
    const store = sqliteRoundStore({
      ...real,
      execAsync: async (sql) => {
        if (failMigration && sql.includes('CREATE TABLE active_round')) {
          failMigration = false;
          // Simulate a failure after the table is created but before version/commit.
          db.exec('BEGIN IMMEDIATE; CREATE TABLE active_round (slot INTEGER PRIMARY KEY, snapshot TEXT NOT NULL);');
          throw new Error('interrupted migration');
        }
        await real.execAsync(sql);
      },
    });
    await assert.rejects(store.load(), /interrupted migration/);
    assert.equal(db.prepare('PRAGMA user_version').get()!.user_version, 0);
    assert.equal(db.prepare("SELECT name FROM sqlite_master WHERE name = 'active_round'").get(), undefined);
    assert.equal(await store.load(), null);
    assert.equal(db.prepare('PRAGMA user_version').get()!.user_version, 1);
    let id = 0;
    const round = createRound(['Alex'], () => String(++id));
    await store.save(round);
    assert.deepEqual(await store.load(), round);
  } finally { db.close(); }
});

test('queued saves capture their input and invalid snapshots preserve the committed round', async () => {
  const db = new DatabaseSync(':memory:');
  try {
    const store = sqliteRoundStore(adapter(db));
    let id = 0;
    const round = createRound(['Alex'], () => String(++id));
    const expected = JSON.parse(JSON.stringify(round));
    const saving = store.save(round);
    round.players[0]!.name = 'Changed after save was requested';
    round.holes[0]!.scores[round.players[0]!.id] = 4;
    await saving;
    assert.deepEqual(await store.load(), expected);
    round.holes[0]!.scores[round.players[0]!.id] = 0;
    await assert.rejects(store.save(round), /invalid/);
    assert.deepEqual(await store.load(), expected);
    const valid = setScore(round, 0, round.players[0]!.id, 3);
    await store.save(valid);
    assert.deepEqual(await store.load(), valid);
  } finally { db.close(); }
});
