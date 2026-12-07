import {
  addSeasonToState,
  buildWeekEntriesFromLeagueNight,
  computeSeasonStandings,
  createEmptySeasonLeagueState,
  createLeagueSeason,
  formatSeasonStandingsSummary,
  mergeSeasonLeagueStates,
  parsePlacementLadderText,
  parseSeasonLeagueState,
  recordSeasonWeek,
  scoreSeasonWeek,
  updateSeasonRules,
  type SeasonPointRules,
} from '../src/season';
import type { LiveLeagueEventSnapshot } from '../src/liveLeague';
import { sampleCourse } from '../src/course';

test('scores weekly ties with split placement average and calculates best-N-weeks season standings', () => {
  let id = 0;
  const newId = () => `sn-${++id}`;

  const rules: SeasonPointRules = {
    attendancePoints: 2,
    placementPoints: [10, 7, 5, 3],
    ctpBonusPoints: 1,
    aceBonusPoints: 3,
    bestNWeeks: 2,
  };

  let state = createEmptySeasonLeagueState();
  const season = createLeagueSeason({
    name: '2026 Summer League',
    rules,
    newId,
    now: new Date('2026-06-01T18:00:00.000Z'),
  });
  state = addSeasonToState(state, season);

  // Week 1: Alex & Taylor tie for 1st (-4) -> split (10+7)/2 = 8.5 + 2 attend = 10.5 each (+1 CTP for Taylor = 11.5).
  // Sam finishes 3rd (-2) -> 5 + 2 = 7 pts. Jordan attendance-only -> 2 pts.
  const week1Entries = [
    { playerName: 'Alex', score: -4, ctpWins: 0, aces: 0 },
    { playerName: 'Taylor', score: -4, ctpWins: 1, aces: 0 },
    { playerName: 'Sam', score: -2, ctpWins: 0, aces: 0 },
    { playerName: 'Jordan', score: null, ctpWins: 0, aces: 0 },
  ];
  const scoredW1 = scoreSeasonWeek(week1Entries, rules);
  expect(scoredW1.find((r) => r.playerName === 'Alex')).toMatchObject({
    rank: 1,
    tied: true,
    placementPoints: 8.5,
    totalPoints: 10.5,
  });
  expect(scoredW1.find((r) => r.playerName === 'Taylor')).toMatchObject({
    rank: 1,
    tied: true,
    placementPoints: 8.5,
    ctpPoints: 1,
    totalPoints: 11.5,
  });
  expect(scoredW1.find((r) => r.playerName === 'Sam')).toMatchObject({
    rank: 3,
    tied: false,
    placementPoints: 5,
    totalPoints: 7,
  });
  expect(scoredW1.find((r) => r.playerName === 'Jordan')).toMatchObject({
    rank: null,
    totalPoints: 2,
  });

  state = recordSeasonWeek(state, season.id, {
    courseName: 'Practice Pines',
    format: 'doubles',
    entries: week1Entries,
    newId,
  });

  // Week 2: Alex wins outright (10 + 2 = 12) + Ace (+3) = 15 pts; Taylor 2nd (7 + 2 = 9).
  state = recordSeasonWeek(state, season.id, {
    courseName: 'Practice Pines',
    format: 'doubles',
    entries: [
      { playerName: 'Alex', score: -6, ctpWins: 0, aces: 1 },
      { playerName: 'Taylor', score: -3, ctpWins: 0, aces: 0 },
    ],
    newId,
  });

  // Week 3: Alex finishes 3rd (5 + 2 = 7) -> dropped because Best 2 weeks count! (15 + 10.5 = 25.5 counted, 32.5 gross)
  // Taylor wins outright (10 + 2 = 12) -> Best 2: 12 + 11.5 = 23.5 counted (9 dropped).
  state = recordSeasonWeek(state, season.id, {
    courseName: 'Practice Pines',
    format: 'doubles',
    entries: [
      { playerName: 'Taylor', score: -5, ctpWins: 0, aces: 0 },
      { playerName: 'Sam', score: -4, ctpWins: 0, aces: 0 },
      { playerName: 'Alex', score: -1, ctpWins: 0, aces: 0 },
    ],
    newId,
  });

  const active = state.seasons[0]!;
  const standings = computeSeasonStandings(active);
  expect(standings[0]).toMatchObject({
    rank: 1,
    playerName: 'Alex',
    weeksPlayed: 3,
    countedWeeks: 2,
    droppedWeeks: 1,
    countedPoints: 25.5,
    totalPoints: 32.5,
    wins: 2,
    aces: 1,
  });
  expect(standings[1]).toMatchObject({
    rank: 2,
    playerName: 'Taylor',
    weeksPlayed: 3,
    countedWeeks: 2,
    droppedWeeks: 1,
    countedPoints: 23.5,
    totalPoints: 32.5,
    wins: 2,
    ctpWins: 1,
  });

  // Updating rules to count all weeks recalculates cleanly (both have 32.5 pts and 2 wins -> T1!).
  state = updateSeasonRules(state, season.id, { bestNWeeks: null });
  const allWeeksStandings = computeSeasonStandings(state.seasons[0]!);
  expect(allWeeksStandings[0]?.rank).toBe(1);
  expect(allWeeksStandings[0]?.tied).toBe(true);
  expect(allWeeksStandings[1]?.rank).toBe(1);
  expect(allWeeksStandings[1]?.tied).toBe(true);

  // Round-trip serialization & share text
  const roundTripped = parseSeasonLeagueState(JSON.stringify(state));
  expect(roundTripped.seasons).toHaveLength(1);
  expect(roundTripped.seasons[0]!.weeks).toHaveLength(3);
  expect(formatSeasonStandingsSummary(roundTripped.seasons[0]!)).toContain('2026 Summer League');
  expect(parsePlacementLadderText('10, 7, 5 3, 2, 1')).toEqual([10, 7, 5, 3, 2, 1]);
});

test('imports live doubles scores and CTP winners into week entries and merges cloud seasons non-destructively', () => {
  const snapshot: LiveLeagueEventSnapshot = {
    id: 'evt-1',
    eventCode: 'HZ4K9M',
    format: 'doubles',
    title: 'Thursday Doubles',
    courseId: sampleCourse.id,
    courseName: sampleCourse.name,
    courseSnapshot: sampleCourse,
    roundMode: 'fixed',
    ctpHoleIndices: [1],
    confirmedCtpWinners: { '1': 'Taylor' },
    status: 'finalized',
    updatedAt: '2026-12-07T19:00:00.000Z',
    fetchedAt: '2026-12-07T19:00:00.000Z',
    cards: [
      {
        id: 'c1',
        cardIndex: 0,
        startingHoleIndex: 0,
        startingHoleNumber: 1,
        participants: [{ name: 'Alex & Taylor', members: ['Alex', 'Taylor'] }],
        scores: [
          {
            participantName: 'Alex & Taylor',
            strokes: 49,
            relativePar: -5,
            holesCompleted: 18,
            totalHoles: 18,
            finished: true,
          },
        ],
        submissionVersion: 1,
        lastSubmittedAt: '2026-12-07T19:00:00.000Z',
      },
    ],
    ctpReports: [],
  };

  const imported = buildWeekEntriesFromLeagueNight({
    liveSnapshot: snapshot,
    attendeeNames: ['Alex', 'Taylor', 'Sam'],
    confirmedCtpWinners: { '1': 'Taylor' },
  });
  expect(imported).toEqual([
    { playerName: 'Alex', score: 49, ctpWins: 0, aces: 0 },
    { playerName: 'Taylor', score: 49, ctpWins: 1, aces: 0 },
    { playerName: 'Sam', score: null, ctpWins: 0, aces: 0 },
  ]);

  // Cloud merge unions distinct weeks across two devices for the same season ID.
  const base = createLeagueSeason({
    name: 'Fall Series',
    newId: () => 'season-1',
    now: new Date('2026-09-01T12:00:00.000Z'),
  });
  const local = recordSeasonWeek(addSeasonToState(createEmptySeasonLeagueState(), base), 'season-1', {
    courseName: 'Course A',
    format: 'doubles',
    entries: [{ playerName: 'Alex', score: 50, ctpWins: 0, aces: 0 }],
    newId: () => 'w-1',
    now: new Date('2026-09-02T12:00:00.000Z'),
  });
  const remote = recordSeasonWeek(addSeasonToState(createEmptySeasonLeagueState(), base), 'season-1', {
    courseName: 'Course A',
    format: 'doubles',
    entries: [{ playerName: 'Taylor', score: 48, ctpWins: 0, aces: 0 }],
    newId: () => 'w-2',
    now: new Date('2026-09-09T12:00:00.000Z'),
  });

  const merged = mergeSeasonLeagueStates(local, remote);
  expect(merged.seasons).toHaveLength(1);
  expect(merged.seasons[0]!.weeks.map((w) => w.id)).toEqual(['w-1', 'w-2']);
});
