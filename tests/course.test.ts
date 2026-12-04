import {
  comboKey,
  countCourseRandomLayouts,
  countRemovedConfiguredHoles,
  courseReadiness,
  createCourseDraft,
  decodeCourse,
  formatCombinationCount,
  pruneInvalidParOverrides,
  resizeCourseHoles,
  resolveCombinationPar,
  sampleCourse,
} from '../src/course';

let seq = 0;
const nextId = () => `id-${++seq}`;

test('creates variable-length course drafts and tracks hole readiness progress', () => {
  const draft = createCourseDraft('Cedar Ridge', 12, nextId);
  expect(draft.intendedHoleCount).toBe(12);
  expect(draft.holes).toHaveLength(12);
  expect(courseReadiness(draft)).toEqual({
    readyCount: 0,
    intendedCount: 12,
    isComplete: false,
    incompleteHoleNumbers: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12],
    missingName: false,
  });

  // Configure 2 holes (blank notes must not block readiness).
  draft.holes[0]!.tees = [{ id: nextId(), label: 'Short' }];
  draft.holes[0]!.baskets = [{ id: nextId(), label: 'A' }];
  draft.holes[1]!.tees = [{ id: nextId(), label: 'Long' }];
  draft.holes[1]!.baskets = [{ id: nextId(), label: 'B' }];
  const progress = courseReadiness(draft);
  expect(progress.readyCount).toBe(2);
  expect(progress.isComplete).toBe(false);
  expect(progress.incompleteHoleNumbers).toHaveLength(10);

  expect(() => createCourseDraft('Bad', 0, nextId)).toThrow();
  expect(() => createCourseDraft('Bad', 100, nextId)).toThrow();
});

test('resizing holes preserves existing entries and counts removed configured holes', () => {
  const draft = createCourseDraft('Oak Park', 6, nextId);
  draft.holes[0]!.label = 'Opening tunnel';
  draft.holes[5]!.tees = [{ id: nextId(), label: 'Main' }];
  draft.holes[5]!.baskets = [{ id: nextId(), label: 'Pin' }];

  expect(countRemovedConfiguredHoles(draft, 5)).toBe(1);
  expect(countRemovedConfiguredHoles(draft, 9)).toBe(0);

  const grown = resizeCourseHoles(draft, 9, nextId);
  expect(grown.holes).toHaveLength(9);
  expect(grown.holes[0]!.label).toBe('Opening tunnel');
  expect(grown.holes[5]!.tees[0]!.label).toBe('Main');

  const shrunk = resizeCourseHoles(grown, 4, nextId);
  expect(shrunk.intendedHoleCount).toBe(4);
  expect(shrunk.holes).toHaveLength(4);
  expect(shrunk.holes[0]!.label).toBe('Opening tunnel');
});

test('resolves combination par overrides and prunes stale overrides', () => {
  const hole = sampleCourse.holes[0]!;
  const shortTee = hole.tees[0]!;
  const longTee = hole.tees[1]!;
  const shortBasket = hole.baskets[0]!;
  const longBasket = hole.baskets[1]!;

  expect(resolveCombinationPar(hole, shortTee.id, shortBasket.id)).toBe(3);
  expect(resolveCombinationPar(hole, longTee.id, longBasket.id)).toBe(4);

  const pruned = pruneInvalidParOverrides({
    ...hole,
    tees: [shortTee],
    parOverrides: { [comboKey(longTee.id, longBasket.id)]: 4, [comboKey(shortTee.id, longBasket.id)]: 5 },
  });
  expect(pruned.parOverrides).toEqual({ [comboKey(shortTee.id, longBasket.id)]: 5 });
});

test('decodeCourse round-trips valid courses and rejects corrupt data', () => {
  expect(decodeCourse(JSON.stringify(sampleCourse))).toEqual(sampleCourse);
  // Legacy course JSON without obNotes / playProcedure still decodes cleanly with empty defaults.
  const legacyCourse = {
    ...sampleCourse,
    holes: sampleCourse.holes.map(({ obNotes: _ob, playProcedure: _proc, ...rest }) => rest),
  };
  const decodedLegacy = decodeCourse(JSON.stringify(legacyCourse));
  expect(decodedLegacy.holes[0]!.obNotes).toBe('');
  expect(decodedLegacy.holes[0]!.playProcedure).toBe('');
  expect(() => decodeCourse(JSON.stringify({ ...sampleCourse, schemaVersion: 99 }))).toThrow();
  expect(() =>
    decodeCourse(
      JSON.stringify({
        ...sampleCourse,
        holes: [sampleCourse.holes[0], sampleCourse.holes[0]],
      }),
    ),
  ).toThrow(/invalid/i);
});

test('counts and formats playable random layouts across small, 18-hole, and huge courses without overflow', () => {
  // Practice Pines: (2x2) * (2x3) * (2x2) = 4 * 6 * 4 = 96.
  expect(countCourseRandomLayouts(sampleCourse.holes)).toBe(96n);
  expect(formatCombinationCount(96n)).toBe('96');
  expect(formatCombinationCount(4096n)).toBe('4,096');

  // 18 holes of 2 tees x 2 baskets = 4^18 = 68,719,476,736 (~68.7B).
  const holes18 = Array.from({ length: 18 }, () => ({ tees: [1, 2], baskets: [1, 2] }));
  const count18 = countCourseRandomLayouts(holes18);
  expect(count18).toBe(68_719_476_736n);
  expect(formatCombinationCount(count18)).toBe('68.7B');

  // 27 holes of 3 tees x 4 baskets = 12^27 (exceeds Number.MAX_SAFE_INTEGER cleanly via BigInt).
  const holes27 = Array.from({ length: 27 }, () => ({ tees: [1, 2, 3], baskets: [1, 2, 3, 4] }));
  const count27 = countCourseRandomLayouts(holes27);
  expect(count27 > 1_000_000_000_000_000_000_000n).toBe(true);
  expect(formatCombinationCount(count27)).toMatch(/× 10/);

  // Incomplete hole returns 0n.
  expect(countCourseRandomLayouts([{ tees: [], baskets: [1] }])).toBe(0n);
});
