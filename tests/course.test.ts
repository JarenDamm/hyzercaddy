import {
  comboKey,
  countRemovedConfiguredHoles,
  courseReadiness,
  createCourseDraft,
  decodeCourse,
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
