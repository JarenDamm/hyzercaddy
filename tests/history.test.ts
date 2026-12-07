import { cloneCourse, sampleCourse } from '../src/course';
import {
  computeHistoryTrend,
  filterFinishedRounds,
  formatRoundsCsv,
  listHistoryCourses,
} from '../src/history';
import { createRoundFromCourse, finishRound, setScore } from '../src/round';

test('filters finished rounds by format, course, and search query and computes trends + CSV', () => {
  let id = 0;
  const nextId = () => `hist-${++id}`;

  const courseB = cloneCourse(sampleCourse);
  delete courseB.sample;
  courseB.id = 'course-b';
  courseB.name = 'Cedar Valley';

  // Round 1: Practice Pines, Singles, Jaren shoots +1
  let r1 = createRoundFromCourse({
    course: sampleCourse,
    names: ['Jaren'],
    mode: 'fixed',
    newId: nextId,
    now: new Date('2026-12-01T10:00:00.000Z'),
  });
  r1 = setScore(r1, 0, r1.players[0]!.id, 4);
  r1 = setScore(r1, 1, r1.players[0]!.id, 4);
  r1 = setScore(r1, 2, r1.players[0]!.id, 3);
  const f1 = finishRound(r1, new Date('2026-12-01T11:00:00.000Z'));

  // Round 2: Practice Pines, Singles, Jaren shoots -2 (improving!)
  let r2 = createRoundFromCourse({
    course: sampleCourse,
    names: ['Jaren'],
    mode: 'fixed',
    newId: nextId,
    now: new Date('2026-12-05T10:00:00.000Z'),
  });
  r2 = setScore(r2, 0, r2.players[0]!.id, 2);
  r2 = setScore(r2, 1, r2.players[0]!.id, 3);
  r2 = setScore(r2, 2, r2.players[0]!.id, 3);
  const f2 = finishRound(r2, new Date('2026-12-05T11:00:00.000Z'));

  // Round 3: Cedar Valley, Doubles, Jaren & Alex
  let r3 = createRoundFromCourse({
    course: courseB,
    names: ['Jaren', 'Alex'],
    format: 'doubles',
    teams: [{ members: ['Jaren', 'Alex'] }],
    mode: 'fixed',
    newId: nextId,
    now: new Date('2026-12-06T10:00:00.000Z'),
  });
  r3 = setScore(r3, 0, r3.players[0]!.id, 2);
  const f3 = finishRound(r3, new Date('2026-12-06T11:00:00.000Z'));

  const all = [f3, f2, f1];
  expect(listHistoryCourses(all)).toEqual([
    { id: sampleCourse.id, name: 'Practice Pines', count: 2 },
    { id: 'course-b', name: 'Cedar Valley', count: 1 },
  ]);

  expect(filterFinishedRounds(all, { query: '', format: 'doubles', courseId: null })).toHaveLength(1);
  expect(filterFinishedRounds(all, { query: 'alex', format: 'all', courseId: null })).toHaveLength(1);
  expect(
    filterFinishedRounds(all, { query: '', format: 'singles', courseId: sampleCourse.id }),
  ).toHaveLength(2);

  const trend = computeHistoryTrend([f2, f1], 'Jaren');
  expect(trend).toMatchObject({
    roundsCount: 2,
    averageRelative: -0.5,
    bestRelative: -2,
    bestStrokes: 8,
    deltaFromAvg: -3, // -2 latest vs +1 prior avg
  });
  expect(trend?.recentPoints.map((p) => p.relative)).toEqual([1, -2]);

  const csv = formatRoundsCsv([f2, f3]);
  expect(csv).toContain('Date,Course,Format,Mode,Player,HolesPlayed,Strokes,RelativePar');
  expect(csv).toContain('Practice Pines,singles,fixed,Jaren,3,8,-2');
  expect(csv).toContain('Cedar Valley,doubles,fixed,Jaren & Alex,1,2,-1');
});
