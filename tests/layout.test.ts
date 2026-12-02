import { cloneCourse, sampleCourse } from '../src/course';
import {
  createLayoutFromCourse,
  decodeLayout,
  inspectLayoutAgainstCourse,
} from '../src/layout';
import {
  createRoundFromLayout,
  setScore,
  substituteHoleBasket,
} from '../src/round';

let seq = 0;
const nextId = () => `lay-${++seq}`;

test('creates personal layouts, validates decode, and detects broken course references for repair', () => {
  const layout = createLayoutFromCourse(sampleCourse, 'All Longs', 'last', nextId);
  expect(layout.holes).toHaveLength(3);
  expect(decodeLayout(JSON.stringify(layout))).toEqual(layout);
  expect(inspectLayoutAgainstCourse(layout, sampleCourse).canStart).toBe(true);

  // Removing a referenced basket position flags the layout for repair without silently substituting.
  const editedCourse = cloneCourse(sampleCourse);
  editedCourse.holes[0]!.baskets = [editedCourse.holes[0]!.baskets[0]!];
  const broken = inspectLayoutAgainstCourse(layout, editedCourse);
  expect(broken.needsRepair).toBe(true);
  expect(broken.canStart).toBe(false);
  expect(broken.brokenEntries).toHaveLength(1);
  expect(broken.brokenEntries[0]!.missingBasket).toBe(true);

  expect(() =>
    createRoundFromLayout({
      course: editedCourse,
      layout,
      names: ['Alex'],
      newId: nextId,
    }),
  ).toThrow(/needs repair/i);

  // Empty layout cannot start a round.
  const empty = { ...layout, holes: [] };
  expect(inspectLayoutAgainstCourse(empty, sampleCourse).isEmpty).toBe(true);
  expect(() =>
    createRoundFromLayout({
      course: sampleCourse,
      layout: empty,
      names: ['Alex'],
      newId: nextId,
    }),
  ).toThrow(/at least one hole/i);
});

test('layout rounds preserve snapshot and substitute empty baskets without altering saved layout or silently changing par', () => {
  const layout = createLayoutFromCourse(sampleCourse, 'Shorts', 'first', nextId);
  // Subset layout: play only Holes 1 and 3.
  const subset = { ...layout, holes: [layout.holes[0]!, layout.holes[2]!] };
  const originalHole1BasketId = subset.holes[0]!.basketId;

  const round = createRoundFromLayout({
    course: sampleCourse,
    layout: subset,
    names: ['Alex', 'Taylor'],
    newId: nextId,
  });

  expect(round.layout).toEqual({ id: subset.id, name: 'Shorts' });
  expect(round.holes).toHaveLength(2);
  expect(round.holes[0]!.basket!.label).toBe('Short');
  expect(round.holes[0]!.par).toBe(3);

  // Substitute empty Short basket with Long basket without passing adjustedPar -> keeps existing Par 3!
  const longBasketId = sampleCourse.holes[0]!.baskets[1]!.id;
  const subKeepPar = substituteHoleBasket(round, 0, longBasketId);
  expect(subKeepPar.holes[0]!.basket!.label).toBe('Long');
  expect(subKeepPar.holes[0]!.plannedBasket!.label).toBe('Short');
  expect(subKeepPar.holes[0]!.substituted).toBe(true);
  expect(subKeepPar.holes[0]!.par).toBe(3);
  expect(subKeepPar.holes[0]!.parAdjusted).toBe(false);
  // Saved layout remains completely untouched!
  expect(subset.holes[0]!.basketId).toBe(originalHole1BasketId);

  // Substitute with explicit optional par adjustment -> updates par and marks parAdjusted.
  const subAdjPar = substituteHoleBasket(round, 0, longBasketId, 4);
  expect(subAdjPar.holes[0]!.par).toBe(4);
  expect(subAdjPar.holes[0]!.parAdjusted).toBe(true);

  // Once a score is recorded, substitution is blocked until cleared.
  const scored = setScore(subAdjPar, 0, subAdjPar.players[0]!.id, 4);
  expect(() => substituteHoleBasket(scored, 0, originalHole1BasketId)).toThrow(/Clear recorded scores/);
});
