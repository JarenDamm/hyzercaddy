import { computeCourseScoringSummary, computeHoleScoringStats } from '../src/caddy';
import { sampleCourse } from '../src/course';
import { formatRoundsCsv } from '../src/history';
import {
  createRoundFromCourse,
  decodeRound,
  finishRound,
  formatHolePlayerStatsTags,
  formatRoundSummary,
  formatThrowStatsLine,
  roundThrowStats,
  setHolePlayerStats,
  setRoundTrackStats,
  setScore,
} from '../src/round';

test('tracks per-hole fairway, C1/C2 putt, and OB stats with pruning and serialization round-trip', () => {
  let id = 0;
  const newId = () => `ts-${++id}`;
  let round = createRoundFromCourse({
    course: sampleCourse,
    names: ['Jaren', 'Alex'],
    mode: 'fixed',
    trackStats: true,
    newId,
    now: new Date('2026-12-07T10:00:00.000Z'),
  });
  const jarenId = round.players[0]!.id;

  expect(round.trackStats).toBe(true);

  // Hole 1: Fairway hit, C1 made
  round = setScore(round, 0, jarenId, 2);
  round = setHolePlayerStats(round, 0, jarenId, { fairway: 'hit', c1Putt: 'made' });

  // Hole 2: Fairway miss, C2 made, 1 OB
  round = setScore(round, 1, jarenId, 5);
  round = setHolePlayerStats(round, 1, jarenId, { fairway: 'miss', c2Putt: 'made', obCount: 1 });

  // Hole 3: Fairway hit, C1 miss, C2 miss, then clear C2 back to null
  round = setScore(round, 2, jarenId, 4);
  round = setHolePlayerStats(round, 2, jarenId, { fairway: 'hit', c1Putt: 'miss', c2Putt: 'miss' });
  round = setHolePlayerStats(round, 2, jarenId, { c2Putt: null });

  const stats = roundThrowStats(round, jarenId);
  expect(stats).toEqual({
    fairwayHits: 2,
    fairwayAttempts: 3,
    fairwayPct: 67,
    c1Makes: 1,
    c1Attempts: 2,
    c1Pct: 50,
    c2Makes: 1,
    c2Attempts: 1,
    c2Pct: 100,
    obTotal: 1,
    obHoles: 1,
    holesWithStats: 3,
  });

  expect(formatThrowStatsLine(stats)).toBe('FWY 67% (2/3) · C1 50% (1/2) · C2 100% (1/1) · OB 1');
  expect(formatHolePlayerStatsTags(round.holes[1]!.stats?.[jarenId])).toEqual([
    'FWY ✗',
    'C2 ✓',
    'OB +1',
  ]);

  // Round-trip through JSON encode/decode preserves trackStats and hole stats cleanly.
  const decoded = decodeRound(JSON.stringify(round));
  expect(decoded.trackStats).toBe(true);
  expect(roundThrowStats(decoded, jarenId)).toEqual(stats);

  // Summary text includes Stats line for Jaren, not for Alex (no stats entered).
  const summary = formatRoundSummary(decoded);
  expect(summary).toContain('Stats: FWY 67% (2/3) · C1 50% (1/2) · C2 100% (1/1) · OB 1');

  // Turning tracking off mid-round preserves already-entered stats.
  const toggledOff = setRoundTrackStats(decoded, false);
  expect(toggledOff.trackStats).toBe(false);
  expect(roundThrowStats(toggledOff, jarenId).holesWithStats).toBe(3);

  // Clearing every stat field on Hole 1 prunes the empty player entry.
  const pruned = setHolePlayerStats(toggledOff, 0, jarenId, { fairway: null, c1Putt: null });
  expect(pruned.holes[0]!.stats).toBeUndefined();
});

test('aggregates throw and putting stats into Caddy Book hole/course analytics and CSV export', () => {
  let id = 0;
  const newId = () => `ca-${++id}`;

  let r1 = createRoundFromCourse({
    course: sampleCourse,
    names: ['Jaren'],
    mode: 'fixed',
    trackStats: true,
    newId,
    now: new Date('2026-12-01T10:00:00.000Z'),
  });
  const p1 = r1.players[0]!.id;
  r1 = setScore(r1, 0, p1, 2);
  r1 = setHolePlayerStats(r1, 0, p1, { fairway: 'hit', c1Putt: 'made' });
  r1 = setScore(r1, 1, p1, 5);
  r1 = setHolePlayerStats(r1, 1, p1, { fairway: 'miss', c1Putt: 'miss', obCount: 1 });
  const f1 = finishRound(r1, new Date('2026-12-01T11:00:00.000Z'));

  let r2 = createRoundFromCourse({
    course: sampleCourse,
    names: ['Jaren'],
    mode: 'fixed',
    trackStats: true,
    newId,
    now: new Date('2026-12-05T10:00:00.000Z'),
  });
  const p2 = r2.players[0]!.id;
  r2 = setScore(r2, 0, p2, 3);
  r2 = setHolePlayerStats(r2, 0, p2, { fairway: 'miss', c1Putt: 'made' });
  const f2 = finishRound(r2, new Date('2026-12-05T11:00:00.000Z'));

  const hole1Stats = computeHoleScoringStats([f2, f1], 'Jaren', {
    courseId: sampleCourse.id,
    holeId: sampleCourse.holes[0]!.id,
    holeNumber: 1,
    teeId: sampleCourse.holes[0]!.tees[0]!.id,
    basketId: sampleCourse.holes[0]!.baskets[0]!.id,
  });
  expect(hole1Stats?.throwStats).toMatchObject({
    fairwayHits: 1,
    fairwayAttempts: 2,
    fairwayPct: 50,
    c1Makes: 2,
    c1Attempts: 2,
    c1Pct: 100,
    obTotal: 0,
  });

  const courseSummary = computeCourseScoringSummary([f2, f1], 'Jaren', sampleCourse.id);
  expect(courseSummary?.throwStats).toMatchObject({
    fairwayHits: 1,
    fairwayAttempts: 3,
    fairwayPct: 33,
    c1Makes: 2,
    c1Attempts: 3,
    c1Pct: 67,
    obTotal: 1,
  });

  const csv = formatRoundsCsv([f1]);
  expect(csv).toContain('FairwayPct,C1PuttPct,C2PuttPct,OBStrokes');
  expect(csv).toContain('50%,50%,,1');
});
