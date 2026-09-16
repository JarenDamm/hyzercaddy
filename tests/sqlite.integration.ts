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
