import { cloneCourse, sampleCourse } from '../src/course';
import {
  computeNetScore,
  computePlayerHandicaps,
  DEFAULT_HANDICAP_SETTINGS,
  formatHandicap,
  lookupPlayerHandicap,
} from '../src/handicap';
import { createRoundFromCourse, finishRound, setScore } from '../src/round';
import {
  addSeasonToState,
  computeSeasonStandings,
  createEmptySeasonLeagueState,
  createLeagueSeason,
  parseSeasonLeagueState,
  recordSeasonWeek,
  scoreSeasonWeek,
  setSeasonHandicapOverride,
  updateSeasonHandicapSettings,
} from '../src/season';

test('computes rolling singles handicaps with factor, course filter, negative cap, and manual overrides', () => {
  let id = 0;
  const newId = () => `hc-${++id}`;

  const courseB = cloneCourse(sampleCourse);
  delete courseB.sample;
  courseB.id = 'course-b';
  courseB.name = 'Cedar Valley';

  const makeSinglesRound = (
    course: typeof sampleCourse,
    playerName: string,
    scores: [number, number, number],
    dateIso: string,
  ) => {
    let r = createRoundFromCourse({
      course,
      names: [playerName],
      mode: 'fixed',
      newId,
      now: new Date(dateIso),
    });
    const pid = r.players[0]!.id;
    r = setScore(r, 0, pid, scores[0]);
    r = setScore(r, 1, pid, scores[1]);
    r = setScore(r, 2, pid, scores[2]);
    return finishRound(r, new Date(dateIso));
  };

  // Sample course par is 3 + 4 + 3 = 10.
  // Alex: 3 rounds on sampleCourse with relative +5, +5, +5 -> avg +5.0 -> 80% = +4.0 (established).
  // Taylor: 2 rounds with relative -2, -3 -> avg -2.5 -> 80% = -2.0 (Est., negative handicap).
  // Sam: 1 round on courseB with +10 -> avg +10.0 -> 80% = +8.0.
  const rounds = [
    makeSinglesRound(sampleCourse, 'Alex', [5, 5, 5], '2026-12-01T10:00:00.000Z'),
    makeSinglesRound(sampleCourse, 'Alex', [5, 5, 5], '2026-12-02T10:00:00.000Z'),
    makeSinglesRound(sampleCourse, 'Alex', [5, 5, 5], '2026-12-03T10:00:00.000Z'),
    makeSinglesRound(sampleCourse, 'Taylor', [2, 3, 3], '2026-12-02T10:00:00.000Z'),
    makeSinglesRound(sampleCourse, 'Taylor', [2, 3, 2], '2026-12-04T10:00:00.000Z'),
    makeSinglesRound(courseB, 'Sam', [7, 7, 6], '2026-12-05T10:00:00.000Z'),
  ];

  const allHandicaps = computePlayerHandicaps(rounds, DEFAULT_HANDICAP_SETTINGS, {
    courseId: sampleCourse.id,
    overrides: { jordan: 6.5 },
  });

  const alex = lookupPlayerHandicap(allHandicaps, 'Alex');
  expect(alex).toMatchObject({
    roundsUsed: 3,
    averageRelative: 5,
    handicap: 4,
    established: true,
    isOverride: false,
  });

  const taylor = lookupPlayerHandicap(allHandicaps, 'Taylor');
  expect(taylor).toMatchObject({
    roundsUsed: 2,
    averageRelative: -2.5,
    handicap: -2,
    established: false,
    isOverride: false,
  });

  const jordan = lookupPlayerHandicap(allHandicaps, 'Jordan');
  expect(jordan).toMatchObject({
    roundsUsed: 0,
    handicap: 6.5,
    established: true,
    isOverride: true,
  });

  // Course-only filter excludes Sam's courseB round.
  const courseOnly = computePlayerHandicaps(
    rounds,
    { ...DEFAULT_HANDICAP_SETTINGS, courseOnly: true, allowNegative: false },
    { courseId: sampleCourse.id },
  );
  expect(lookupPlayerHandicap(courseOnly, 'Sam')).toBeNull();
  expect(lookupPlayerHandicap(courseOnly, 'Taylor')?.handicap).toBe(0);

  expect(formatHandicap(4)).toBe('+4');
  expect(formatHandicap(-2.5)).toBe('-2.5');
  expect(formatHandicap(0)).toBe('0');
  expect(computeNetScore(54, 4.5)).toBe(49.5);
});

test('ranks season weeks by Net score (Gross - HCP) when useHandicaps is enabled', () => {
  let id = 0;
  const newId = () => `nh-${++id}`;

  let state = createEmptySeasonLeagueState();
  state = updateSeasonHandicapSettings(state, { factorPct: 90, courseOnly: true });
  state = setSeasonHandicapOverride(state, 'Alex', 5);

  const season = createLeagueSeason({
    name: 'Handicap Singles',
    rules: {
      attendancePoints: 2,
      placementPoints: [10, 7, 5],
      ctpBonusPoints: 1,
      aceBonusPoints: 3,
      bestNWeeks: null,
      useHandicaps: true,
    },
    newId,
  });
  state = addSeasonToState(state, season);

  // Taylor shoots 50 Gross with 0 HCP -> Net 50.
  // Alex shoots 54 Gross with +5 HCP -> Net 49 -> wins 1st place on Net!
  const entries = [
    { playerName: 'Taylor', score: 50, handicap: 0, ctpWins: 0, aces: 0 },
    { playerName: 'Alex', score: 54, handicap: 5, ctpWins: 0, aces: 0 },
  ];
  const scored = scoreSeasonWeek(entries, season.rules);
  expect(scored[0]).toMatchObject({
    playerName: 'Alex',
    score: 54,
    handicap: 5,
    netScore: 49,
    rank: 1,
    totalPoints: 12,
  });
  expect(scored[1]).toMatchObject({
    playerName: 'Taylor',
    score: 50,
    handicap: 0,
    netScore: 50,
    rank: 2,
    totalPoints: 9,
  });

  state = recordSeasonWeek(state, season.id, {
    courseName: 'Practice Pines',
    format: 'singles',
    entries,
    newId,
  });

  const roundTripped = parseSeasonLeagueState(JSON.stringify(state));
  expect(roundTripped.handicapSettings?.factorPct).toBe(90);
  expect(roundTripped.handicapOverrides?.alex).toBe(5);
  expect(computeSeasonStandings(roundTripped.seasons[0]!)[0]?.playerName).toBe('Alex');
});
