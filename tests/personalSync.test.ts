import { createEmptyBagTagState } from '../src/bagTags';
import { cloneCourse, sampleCourse } from '../src/course';
import { createLayoutFromCourse } from '../src/layout';
import {
  createSupabasePersonalSyncClient,
  formatPersonalSyncSummary,
  mergePersonalBackups,
  parsePersonalSyncMeta,
  sanitizePersonalBackupPayload,
  type PersonalBackupPayload,
} from '../src/personalSync';
import {
  applyScorecardPreset,
  createDefaultScorecardLayoutPrefs,
} from '../src/scorecardLayout';
import { createRoundFromCourse, finishRound, setScore } from '../src/round';

function makeCourse(id: string, name: string, revision: number, updatedAt: string) {
  const c = cloneCourse(sampleCourse);
  delete c.sample;
  c.id = id;
  c.name = name;
  c.revision = revision;
  c.updatedAt = updatedAt;
  return c;
}

test('mergePersonalBackups non-destructively merges courses, layouts, rounds, discs, caddy notes, and bag tags', () => {
  const localCourse = makeCourse('c-local', 'Local Park', 1, '2026-12-06T10:00:00.000Z');
  const sharedOlder = makeCourse('c-shared', 'Shared Old', 1, '2026-12-06T10:00:00.000Z');
  const sharedNewer = makeCourse('c-shared', 'Shared New', 2, '2026-12-07T10:00:00.000Z');
  const remoteCourse = makeCourse('c-remote', 'Remote Woods', 1, '2026-12-07T09:00:00.000Z');

  let seq = 0;
  const newId = () => `id-${++seq}`;
  const localLayout = createLayoutFromCourse(localCourse, 'Shorts', 'first', newId);
  const remoteLayout = createLayoutFromCourse(remoteCourse, 'Longs', 'first', newId);

  let r1 = createRoundFromCourse({
    course: localCourse,
    names: ['Jaren'],
    mode: 'fixed',
    newId,
    now: new Date('2026-12-06T12:00:00.000Z'),
  });
  r1 = finishRound(setScore(r1, 0, r1.players[0]!.id, 3), new Date('2026-12-06T13:00:00.000Z'));

  let r2 = createRoundFromCourse({
    course: remoteCourse,
    names: ['Jaren'],
    mode: 'fixed',
    newId,
    now: new Date('2026-12-07T12:00:00.000Z'),
  });
  r2 = finishRound(setScore(r2, 0, r2.players[0]!.id, 2), new Date('2026-12-07T13:00:00.000Z'));

  const local: PersonalBackupPayload = {
    schemaVersion: 1,
    exportedAt: '2026-12-07T10:00:00.000Z',
    profile: {
      displayName: '',
      bag: [
        {
          id: 'd-local',
          name: 'Hex',
          brand: 'Axiom',
          category: 'midrange',
          speed: 5,
          glide: 5,
          turn: -1,
          fade: 1,
          color: '#3B82F6',
        },
      ],
    },
    caddyBook: {
      'c-shared': {
        h1: {
          default: {
            discIds: ['d-local'],
            note: 'Older local note',
            updatedAt: '2026-12-06T10:00:00.000Z',
          },
        },
      },
    },
    courses: [localCourse, sharedOlder],
    layouts: [localLayout],
    finishedRounds: [r1],
    savedPriorityHoles: { 'c-local': [0, 2] },
    bagTagState: {
      ...createEmptyBagTagState(),
      members: [
        {
          id: 'm1',
          name: 'Alex',
          currentTag: 4,
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-06T00:00:00.000Z',
        },
      ],
    },
  };

  const remote: PersonalBackupPayload = {
    schemaVersion: 1,
    exportedAt: '2026-12-07T11:00:00.000Z',
    profile: {
      displayName: 'Jaren',
      bag: [
        {
          id: 'd-remote',
          name: 'Crave',
          brand: 'Axiom',
          category: 'fairway',
          speed: 6.5,
          glide: 5,
          turn: -1,
          fade: 1,
          color: '#EF4444',
        },
      ],
    },
    caddyBook: {
      'c-shared': {
        h1: {
          default: {
            discIds: ['d-remote'],
            note: 'Newer cloud note',
            updatedAt: '2026-12-07T11:00:00.000Z',
          },
        },
      },
      'c-remote': {
        h2: {
          default: {
            discIds: ['d-remote'],
            note: 'Hyzer flip down the gap',
            updatedAt: '2026-12-07T11:00:00.000Z',
          },
        },
      },
    },
    courses: [sharedNewer, remoteCourse],
    layouts: [remoteLayout],
    finishedRounds: [r2],
    savedPriorityHoles: { 'c-remote': [0, 4] },
    bagTagState: {
      ...createEmptyBagTagState(),
      members: [
        {
          id: 'm2',
          name: 'Taylor',
          currentTag: 5,
          createdAt: '2026-12-01T00:00:00.000Z',
          updatedAt: '2026-12-07T00:00:00.000Z',
        },
      ],
    },
  };

  const { merged, stats } = mergePersonalBackups(local, remote);

  expect(merged.profile.displayName).toBe('Jaren');
  expect(merged.profile.bag.map((d) => d.name)).toEqual(['Hex', 'Crave']);
  expect(merged.courses.map((c) => c.id)).toEqual(['c-shared', 'c-remote', 'c-local']);
  expect(merged.courses.find((c) => c.id === 'c-shared')?.name).toBe('Shared New');
  expect(merged.layouts.map((l) => l.name)).toEqual(expect.arrayContaining(['Shorts', 'Longs']));
  expect(merged.finishedRounds.map((r) => r.id)).toEqual([r2.id, r1.id]);
  expect(merged.caddyBook['c-shared']?.h1?.default?.note).toBe('Newer cloud note');
  expect(merged.caddyBook['c-remote']?.h2?.default?.note).toBe('Hyzer flip down the gap');
  expect(merged.savedPriorityHoles).toEqual({ 'c-local': [0, 2], 'c-remote': [0, 4] });
  expect(merged.bagTagState.members.map((m) => m.name)).toEqual(['Alex', 'Taylor']);

  expect(stats).toEqual({
    addedCourses: 1,
    addedLayouts: 1,
    addedRounds: 1,
    addedDiscs: 1,
    addedCaddyEntries: 1,
    addedBagTagMembers: 1,
    addedBagTagHistory: 0,
  });

  const summary = formatPersonalSyncSummary(3, stats);
  expect(summary).toContain('Rev 3');
  expect(summary).toContain('1 course');
  expect(summary).toContain('1 round');
  expect(summary).toContain('1 disc');
});

test('createSupabasePersonalSyncClient fetches and saves authenticated backups cleanly', async () => {
  const payload: PersonalBackupPayload = {
    schemaVersion: 1,
    exportedAt: '2026-12-07T12:00:00.000Z',
    profile: { displayName: 'Jaren', bag: [] },
    caddyBook: {},
    courses: [],
    layouts: [],
    finishedRounds: [],
    savedPriorityHoles: {},
    bagTagState: createEmptyBagTagState(),
  };

  const fetchMock = jest.fn(async (url: string, init?: RequestInit) => {
    const authHeader = (init?.headers as Record<string, string>)?.Authorization;
    expect(authHeader).toBe('Bearer access-123');
    if (url.endsWith('/rpc/get_personal_backup')) {
      return new Response('null', { status: 200 });
    }
    if (url.endsWith('/rpc/upsert_personal_backup')) {
      return new Response(
        JSON.stringify({ revision: 1, updatedAt: '2026-12-07T12:01:00.000Z', payload }),
        { status: 200 },
      );
    }
    return new Response('{}', { status: 404 });
  });

  const client = createSupabasePersonalSyncClient(
    { url: 'https://example.supabase.co', anonKey: 'anon-key' },
    fetchMock as unknown as typeof fetch,
  );
  const session = {
    accessToken: 'access-123',
    refreshToken: 'refresh-123',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    user: { id: 'u1', email: 'jaren@example.com' },
  };

  expect(await client.fetchBackup(session)).toBeNull();
  const saved = await client.saveBackup(session, payload);
  expect(saved.revision).toBe(1);
  expect(saved.payload.profile.displayName).toBe('Jaren');

  expect(
    parsePersonalSyncMeta(
      JSON.stringify({
        lastSyncedAt: saved.updatedAt,
        revision: saved.revision,
        userEmail: session.user.email,
      }),
    ),
  ).toEqual({
    lastSyncedAt: '2026-12-07T12:01:00.000Z',
    revision: 1,
    userEmail: 'jaren@example.com',
  });
});

test('Personal Cloud Sync merges scorecardLayout and appearance preferences for fresh vs customized devices', () => {
  const basePayload = (overrides: Partial<PersonalBackupPayload>): PersonalBackupPayload => ({
    schemaVersion: 1,
    exportedAt: '2026-12-11T10:00:00.000Z',
    profile: { displayName: 'Jaren', bag: [] },
    caddyBook: {},
    courses: [],
    layouts: [],
    finishedRounds: [],
    savedPriorityHoles: {},
    bagTagState: createEmptyBagTagState(),
    ...overrides,
  });

  const remoteCustom = basePayload({
    scorecardLayout: applyScorecardPreset('scoresTop'),
    appearance: { theme: 'dark', colorTheme: 'ocean' },
  });

  // 1. Fresh device with default layout/appearance restores remote customizations.
  const freshLocal = basePayload({
    scorecardLayout: createDefaultScorecardLayoutPrefs(),
    appearance: { theme: 'system', colorTheme: 'forest' },
  });
  const restored = mergePersonalBackups(freshLocal, remoteCustom);
  expect(restored.merged.scorecardLayout?.order[0]).toBe('scores');
  expect(restored.merged.appearance).toEqual({ theme: 'dark', colorTheme: 'ocean' });

  // 2. Device with explicit local customizations preserves local edits over remote.
  const customLocal = basePayload({
    scorecardLayout: applyScorecardPreset('minimal'),
    appearance: { theme: 'light', colorTheme: 'sunset' },
  });
  const keptLocal = mergePersonalBackups(customLocal, remoteCustom);
  expect(keptLocal.merged.scorecardLayout?.showTeeOrder).toBe(false);
  expect(keptLocal.merged.appearance).toEqual({ theme: 'light', colorTheme: 'sunset' });

  // 3. Sanitizer handles round-trip and recovers from malformed preferences.
  const sanitized = sanitizePersonalBackupPayload({
    ...remoteCustom,
    appearance: { theme: 'bogus', colorTheme: 'ocean' },
  });
  expect(sanitized?.scorecardLayout?.order[0]).toBe('scores');
  expect(sanitized?.appearance).toEqual({ theme: 'system', colorTheme: 'ocean' });
});
