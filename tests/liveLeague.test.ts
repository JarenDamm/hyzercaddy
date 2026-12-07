import { sampleCourse } from '../src/course';
import {
  buildLiveScoresFromRound,
  computeLiveStandings,
  createSupabaseLiveLeagueClient,
  decodeLiveLeagueQr,
  encodeLiveLeagueQr,
  enqueueLiveSyncItem,
  extractLiveBagTagScores,
  formatLiveSyncStatus,
  mergeLiveCtpReports,
  parseLiveLeagueLocalState,
  type LiveLeagueEventSnapshot,
} from '../src/liveLeague';
import { createRoundFromCourse, decodeRound, setScore } from '../src/round';

function makeSnapshot(overrides?: Partial<LiveLeagueEventSnapshot>): LiveLeagueEventSnapshot {
  const now = '2026-12-07T16:00:00.000Z';
  return {
    id: 'evt-1',
    eventCode: 'HZ7K2M',
    format: 'doubles',
    title: 'Pine Ridge Doubles',
    courseId: sampleCourse.id,
    courseName: sampleCourse.name,
    courseSnapshot: sampleCourse,
    roundMode: 'fixed',
    ctpHoleIndices: [1],
    confirmedCtpWinners: {},
    status: 'live',
    updatedAt: now,
    fetchedAt: now,
    cards: [
      {
        id: 'card-1',
        cardIndex: 0,
        startingHoleIndex: 0,
        startingHoleNumber: 1,
        participants: [
          { name: 'Alex & Taylor', members: ['Alex', 'Taylor'] },
          { name: 'Sam & Jordan', members: ['Sam', 'Jordan'] },
        ],
        scores: [
          {
            participantName: 'Alex & Taylor',
            strokes: 5,
            relativePar: -1,
            holesCompleted: 2,
            totalHoles: 3,
            finished: false,
          },
          {
            participantName: 'Sam & Jordan',
            strokes: 6,
            relativePar: 0,
            holesCompleted: 2,
            totalHoles: 3,
            finished: false,
          },
        ],
        submissionVersion: 2,
        lastSubmittedAt: now,
      },
      {
        id: 'card-2',
        cardIndex: 1,
        startingHoleIndex: 1,
        startingHoleNumber: 2,
        participants: [
          { name: 'Casey & Drew', members: ['Casey', 'Drew'] },
          { name: 'Morgan', members: ['Morgan'], soloRule: 'mulligan' },
        ],
        scores: [
          {
            participantName: 'Casey & Drew',
            strokes: 5,
            relativePar: -1,
            holesCompleted: 2,
            totalHoles: 3,
            finished: false,
          },
          {
            participantName: 'Morgan',
            strokes: 0,
            relativePar: 0,
            holesCompleted: 0,
            totalHoles: 3,
            finished: false,
          },
        ],
        submissionVersion: 1,
        lastSubmittedAt: now,
      },
    ],
    ctpReports: [],
    ...overrides,
  };
}

test('computeLiveStandings ranks provisional scores with ties and overlays unsynced local card', () => {
  const snapshot = makeSnapshot();
  const baseRows = computeLiveStandings(snapshot, { myCardId: 'card-2' });

  expect(baseRows.map((r) => [r.rankLabel, r.participantName, r.relativePar])).toEqual([
    ['T1', 'Alex & Taylor', -1],
    ['T1', 'Casey & Drew', -1],
    ['3', 'Sam & Jordan', 0],
    ['—', 'Morgan', 0],
  ]);
  expect(baseRows.find((r) => r.participantName === 'Casey & Drew')?.isMyCard).toBe(true);

  // Overlay local unsynced birdie for Casey & Drew (-2 thru 3)
  const overlaid = computeLiveStandings(snapshot, {
    myCardId: 'card-2',
    localOverlay: {
      cardId: 'card-2',
      unsynced: true,
      scores: [
        {
          participantName: 'Casey & Drew',
          strokes: 8,
          relativePar: -2,
          holesCompleted: 3,
          totalHoles: 3,
          finished: true,
        },
        {
          participantName: 'Morgan',
          strokes: 10,
          relativePar: 0,
          holesCompleted: 3,
          totalHoles: 3,
          finished: true,
        },
      ],
    },
  });

  expect(overlaid[0]?.rankLabel).toBe('1');
  expect(overlaid[0]?.participantName).toBe('Casey & Drew');
  expect(overlaid[0]?.localUnsynced).toBe(true);
});

test('formatLiveSyncStatus clearly distinguishes live, offline queued, and stale cached views', () => {
  const now = new Date('2026-12-07T16:05:00.000Z');
  const fresh = formatLiveSyncStatus('2026-12-07T16:04:45.000Z', 0, null, now);
  expect(fresh.tone).toBe('live');
  expect(fresh.badge).toBe('LIVE');

  const offline = formatLiveSyncStatus('2026-12-07T16:04:45.000Z', 2, 'Network down', now);
  expect(offline.tone).toBe('offline');
  expect(offline.badge).toBe('OFFLINE · CACHED');
  expect(offline.detail).toContain('2 unsynced updates');

  const stale = formatLiveSyncStatus('2026-12-07T16:00:00.000Z', 0, null, now);
  expect(stale.tone).toBe('stale');
  expect(stale.badge).toBe('CACHED');
});

test('enqueueLiveSyncItem collapses same card scores while preserving all offline CTP reports', () => {
  const first = enqueueLiveSyncItem([], {
    eventCode: 'HZ7K2M',
    cardId: 'card-1',
    scorekeeperCode: 'ABCD',
    scores: [],
    ctpReports: [
      {
        id: 'ctp-1',
        holeIndex: 1,
        holeNumber: 2,
        playerName: 'Alex',
        recordedAt: '2026-12-07T16:01:00.000Z',
      },
    ],
    clientVersion: 1,
    queuedAt: '2026-12-07T16:01:00.000Z',
  });

  const second = enqueueLiveSyncItem(first, {
    eventCode: 'HZ7K2M',
    cardId: 'card-1',
    scorekeeperCode: 'ABCD',
    scores: [
      {
        participantName: 'Alex & Taylor',
        strokes: 3,
        relativePar: 0,
        holesCompleted: 1,
        totalHoles: 3,
        finished: false,
      },
    ],
    ctpReports: [
      {
        id: 'ctp-2',
        holeIndex: 1,
        holeNumber: 2,
        playerName: 'Taylor',
        recordedAt: '2026-12-07T16:02:00.000Z',
      },
    ],
    clientVersion: 2,
    queuedAt: '2026-12-07T16:02:00.000Z',
  });

  expect(second).toHaveLength(1);
  expect(second[0]!.clientVersion).toBe(2);
  expect(second[0]!.ctpReports.map((r) => r.playerName)).toEqual(['Alex', 'Taylor']);
});

test('mergeLiveCtpReports deduplicates by id and extractLiveBagTagScores maps member scores', () => {
  const snapshot = makeSnapshot({
    format: 'bag-tags',
    cards: [
      {
        id: 'card-1',
        cardIndex: 0,
        startingHoleIndex: 0,
        startingHoleNumber: 1,
        participants: [
          { name: 'Alex', memberId: 'm1', startingTag: 4 },
          { name: 'Taylor', memberId: 'm2', startingTag: 5 },
        ],
        scores: [
          {
            participantName: 'Alex',
            memberId: 'm1',
            startingTag: 4,
            strokes: 55,
            relativePar: 1,
            holesCompleted: 18,
            totalHoles: 18,
            finished: true,
          },
          {
            participantName: 'Taylor',
            memberId: 'm2',
            startingTag: 5,
            strokes: 52,
            relativePar: -2,
            holesCompleted: 18,
            totalHoles: 18,
            finished: true,
          },
        ],
        submissionVersion: 1,
        lastSubmittedAt: '2026-12-07T16:00:00.000Z',
      },
    ],
    ctpReports: [
      {
        id: 'ctp-1',
        cardId: 'card-1',
        holeIndex: 1,
        holeNumber: 2,
        playerName: 'Alex',
        recordedAt: '2026-12-07T16:01:00.000Z',
      },
      {
        id: 'ctp-2',
        cardId: 'card-2',
        holeIndex: 1,
        holeNumber: 2,
        playerName: 'Casey',
        recordedAt: '2026-12-07T16:03:00.000Z',
      },
    ],
  });

  const merged = mergeLiveCtpReports(
    {
      1: [
        {
          id: 'ctp-1',
          holeIndex: 1,
          holeNumber: 2,
          playerName: 'Alex',
          recordedAt: '2026-12-07T16:01:00.000Z',
        },
      ],
    },
    snapshot,
  );
  expect(merged[1]?.map((r) => r.playerName)).toEqual(['Alex', 'Casey']);
  expect(extractLiveBagTagScores(snapshot)).toEqual({ m1: '55', m2: '52' });
});

test('Round.liveLeague and buildLiveScoresFromRound round-trip through decodeRound', () => {
  let id = 0;
  let round = createRoundFromCourse({
    course: sampleCourse,
    names: ['Alex', 'Taylor'],
    mode: 'fixed',
    liveLeague: {
      eventId: 'evt-1',
      eventCode: 'HZ7K2M',
      format: 'bag-tags',
      title: 'Pine Ridge Bag Tags',
      cardId: 'card-1',
      cardIndex: 0,
      startingHoleNumber: 1,
      scorekeeperCode: 'ABCD',
      clientVersion: 1,
    },
    newId: () => `id-${++id}`,
  });
  round = setScore(round, 0, round.players[0]!.id, 2);

  const decoded = decodeRound(JSON.stringify(round));
  expect(decoded.liveLeague?.eventCode).toBe('HZ7K2M');
  expect(decoded.liveLeague?.scorekeeperCode).toBe('ABCD');

  const scores = buildLiveScoresFromRound(decoded, [
    { name: 'Alex', memberId: 'm1', startingTag: 4 },
    { name: 'Taylor', memberId: 'm2', startingTag: 5 },
  ]);
  expect(scores[0]).toMatchObject({
    participantName: 'Alex',
    memberId: 'm1',
    startingTag: 4,
    strokes: 2,
    relativePar: -1,
    holesCompleted: 1,
  });
});

test('createSupabaseLiveLeagueClient invokes RPCs and persists local state cleanly', async () => {
  const snapshot = makeSnapshot();
  const fetchMock = jest.fn(async (url: string) => {
    if (url.endsWith('/rpc/get_live_league_event')) {
      return new Response(JSON.stringify(snapshot), { status: 200 });
    }
    return new Response(JSON.stringify({ message: 'Not found' }), { status: 404 });
  });

  const client = createSupabaseLiveLeagueClient(
    { url: 'https://example.supabase.co', anonKey: 'anon-key' },
    fetchMock as unknown as typeof fetch,
  );
  const fetched = await client.getEvent('hz7k-2m');
  expect(fetched.eventCode).toBe('HZ7K2M');
  expect(fetchMock).toHaveBeenCalledTimes(1);

  const reparsed = parseLiveLeagueLocalState(
    JSON.stringify({
      hosted: null,
      joined: { snapshot: fetched, claimedCardId: 'card-2', scorekeeperCode: 'WXYZ' },
      pendingSyncs: [],
      lastSyncError: null,
    }),
  );
  expect(reparsed.joined?.snapshot.eventCode).toBe('HZ7K2M');
  expect(reparsed.joined?.claimedCardId).toBe('card-2');
});

test('encodes and decodes HCL1 Live League QR codes and invokes director control RPCs', async () => {
  const eventQr = encodeLiveLeagueQr('hz7k2m');
  expect(eventQr).toBe('HCL1:HZ7K2M');
  expect(decodeLiveLeagueQr(eventQr)).toEqual({ eventCode: 'HZ7K2M' });

  const cardQr = encodeLiveLeagueQr('hz7k2m', 'k9p4');
  expect(cardQr).toBe('HCL1:HZ7K2M:K9P4');
  expect(decodeLiveLeagueQr(`  ${cardQr.toLowerCase()}  `)).toEqual({
    eventCode: 'HZ7K2M',
    cardCode: 'K9P4',
  });
  expect(decodeLiveLeagueQr('HC1:not-live')).toBeNull();

  const snapshot = makeSnapshot();
  const fetchMock = jest.fn(async (url: string) => {
    if (url.endsWith('/rpc/reissue_live_card_code')) {
      return new Response(
        JSON.stringify({ cardId: 'card-1', scorekeeperCode: 'Z8M2', snapshot }),
        { status: 200 },
      );
    }
    if (url.endsWith('/rpc/director_override_live_card_scores')) {
      return new Response(JSON.stringify(snapshot), { status: 200 });
    }
    return new Response('{}', { status: 404 });
  });

  const client = createSupabaseLiveLeagueClient(
    { url: 'https://example.supabase.co', anonKey: 'anon-key' },
    fetchMock as unknown as typeof fetch,
  );
  const reissued = await client.reissueCardCode({
    eventCode: 'HZ7K2M',
    cardId: 'card-1',
    directorSecret: 'sec-1',
  });
  expect(reissued.scorekeeperCode).toBe('Z8M2');

  const overridden = await client.directorOverrideCardScores({
    eventCode: 'HZ7K2M',
    cardId: 'card-1',
    directorSecret: 'sec-1',
    scores: [],
  });
  expect(overridden.eventCode).toBe('HZ7K2M');
});
