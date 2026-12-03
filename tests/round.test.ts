import {
  createRound,
  createRoundFromCourse,
  decodeRound,
  drawDoublesTeams,
  drawHoleSelection,
  extractRosterNames,
  finishRound,
  formatRoundSummary,
  isRoundComplete,
  mergeRecentPlayers,
  moveToHole,
  parseRecentPlayers,
  parseStrokes,
  sampleCourse,
  setHoleAvailableBaskets,
  setHoleManualSelection,
  setHolePar,
  setScore,
  skipHoleForGroup,
  totals,
  unskipHoleForGroup,
} from '../src/round';

let id = 0;
const fresh = () => createRound([' Alex ', 'Alex'], () => String(++id));

test.each(['', '0', '-1', '1.5', '1e2', 'Infinity', '9007199254740992'])(
  'rejects invalid strokes %s',
  (input) => {
    expect(() => parseStrokes(input)).toThrow();
  },
);

test('independent named players and snapshots; totals exclude skipped and unplayed par', () => {
  const original = fresh();
  const player = original.players[0]!.id;
  const scored = setScore(setScore(original, 0, player, 4), 1, player, 'skipped');
  expect(original.holes[0]!.scores[player]).toBeNull();
  expect(totals(scored, player)).toEqual({ strokes: 4, relative: 1, played: 1, skipped: 1 });
  expect(totals(scored, original.players[1]!.id).played).toBe(0);
  expect(totals(setScore(scored, 0, player, null), player).strokes).toBe(0);
  expect(parseStrokes(' 12 ')).toBe(12);
  expect(original.players[0]!.name).toBe('Alex');
  original.holes[0]!.tee!.label = 'Changed';
  expect(fresh().holes[0]!.tee!.label).toBe('Short');
});

test('validates names, hole bounds, and saved snapshots including v1 upgrade', () => {
  expect(() => createRound([' '], () => 'id')).toThrow();
  const round = fresh();
  expect(() => moveToHole(round, 3)).toThrow();
  expect(decodeRound(JSON.stringify(round))).toEqual(round);
  expect(() => decodeRound(JSON.stringify({ ...round, schemaVersion: 9 }))).toThrow();
  round.holes[0]!.scores[round.players[0]!.id] = 0;
  expect(() => decodeRound(JSON.stringify(round))).toThrow();

  // Verify legacy schemaVersion: 1 snapshots decode and upgrade cleanly to v2.
  const v1 = {
    schemaVersion: 1,
    id: 'legacy-1',
    createdAt: '2026-09-16T12:00:00.000Z',
    course: { id: sampleCourse.id, name: sampleCourse.name, revision: 1, sample: true },
    players: [{ id: 'p1', name: 'Alex' }],
    currentHole: 1,
    holes: [
      {
        id: 'h1',
        label: 'Pine tunnel',
        tee: { id: 't1', label: 'Short' },
        basket: { id: 'b1', label: 'Short' },
        par: 3,
        scores: { p1: 4 },
      },
      {
        id: 'h2',
        label: 'Meadow bend',
        tee: { id: 't2', label: 'Long' },
        basket: { id: 'b2', label: 'Middle' },
        par: 4,
        scores: { p1: null },
      },
    ],
  };
  const upgraded = decodeRound(JSON.stringify(v1));
  expect(upgraded.schemaVersion).toBe(2);
  expect(upgraded.status).toBe('active');
  expect(upgraded.mode).toBe('fixed');
  expect(upgraded.currentHole).toBe(1);
  expect(upgraded.holes[0]!.scores.p1).toBe(4);
});

test('randomization draws uniformly across available tee/basket combos and applies par overrides', () => {
  const round = createRoundFromCourse({
    course: sampleCourse,
    names: ['Alex', 'Taylor'],
    mode: 'random',
    newId: () => String(++id),
  });
  expect(round.holes[0]!.tee).toBeNull();
  expect(round.holes[0]!.basket).toBeNull();

  // Hole 1 has 2 tees (Short, Long) x 2 baskets (Short, Long) = 4 combinations.
  // Combo 0: Short->Short (Par 3), Combo 1: Short->Long (Par 3), Combo 2: Long->Short (Par 3), Combo 3: Long->Long (Par 4 override).
  const results = [0, 0.25, 0.5, 0.75].map((r) => drawHoleSelection(round, 0, () => r).holes[0]!);
  expect(results.map((h) => `${h.tee!.label}->${h.basket!.label}:${h.par}`)).toEqual([
    'Short->Short:3',
    'Short->Long:3',
    'Long->Short:3',
    'Long->Long:4',
  ]);

  // Reroll allowed before scores; may repeat same result.
  const drawn = drawHoleSelection(round, 0, () => 0.99);
  expect(drawn.holes[0]!.par).toBe(4);
  const rerolled = drawHoleSelection(drawn, 0, () => 0.99);
  expect(rerolled.holes[0]!.tee!.label).toBe('Long');

  // Once a player has a score, rerolling and changing availability are blocked until cleared.
  const scored = setScore(drawn, 0, drawn.players[0]!.id, 4);
  expect(() => drawHoleSelection(scored, 0, () => 0)).toThrow(/Clear recorded scores/);
  expect(() => setHoleAvailableBaskets(scored, 0, [])).toThrow(/Clear recorded scores/);
  expect(() => skipHoleForGroup(scored, 0)).toThrow(/Clear recorded scores/);

  const cleared = setScore(scored, 0, scored.players[0]!.id, null);
  const rerolledAfterClear = drawHoleSelection(cleared, 0, () => 0);
  expect(rerolledAfterClear.holes[0]!.tee!.label).toBe('Short');
  expect(rerolledAfterClear.holes[0]!.par).toBe(3);
});

test('movable basket availability, group skip, round-only par adjustment, and finishing rounds', () => {
  const round = createRoundFromCourse({
    course: sampleCourse,
    names: ['Alex', 'Taylor'],
    mode: 'random',
    newId: () => String(++id),
  });

  // Hole 2 has 3 baskets (Middle, Short, Long). Mark only Short installed.
  const shortBasketId = round.holes[1]!.baskets.find((b) => b.label === 'Short')!.id;
  const restricted = setHoleAvailableBaskets(round, 1, [shortBasketId]);
  const drawn = drawHoleSelection(restricted, 1, () => 0.99);
  // Second tee is Short, only available basket is Short -> Par override 3!
  expect(drawn.holes[1]!.tee!.label).toBe('Short');
  expect(drawn.holes[1]!.basket!.label).toBe('Short');
  expect(drawn.holes[1]!.par).toBe(3);

  // Round-only par adjustment changes hole par without touching course default.
  const parAdjusted = setHolePar(drawn, 1, 5);
  expect(parAdjusted.holes[1]!.par).toBe(5);
  expect(parAdjusted.holes[1]!.parAdjusted).toBe(true);
  expect(sampleCourse.holes[1]!.defaultPar).toBe(4);

  // Empty basket availability prevents drawing and supports group skip/unskip.
  const emptyHole = setHoleAvailableBaskets(parAdjusted, 2, []);
  expect(() => drawHoleSelection(emptyHole, 2, () => 0)).toThrow(/No installed basket/);
  const skipped = skipHoleForGroup(emptyHole, 2);
  expect(skipped.holes[2]!.groupSkipped).toBe(true);
  expect(skipped.holes[2]!.scores[skipped.players[0]!.id]).toBe('skipped');
  expect(skipped.holes[2]!.scores[skipped.players[1]!.id]).toBe('skipped');
  expect(totals(skipped, skipped.players[0]!.id)).toEqual({
    strokes: 0,
    relative: 0,
    played: 0,
    skipped: 1,
  });
  const unskipped = unskipHoleForGroup(skipped, 2);
  expect(unskipped.holes[2]!.groupSkipped).toBe(false);
  expect(unskipped.holes[2]!.scores[unskipped.players[0]!.id]).toBeNull();

  // Finishing an incomplete round keeps scores intact and marks incomplete.
  expect(isRoundComplete(parAdjusted)).toBe(false);
  const finished = finishRound(parAdjusted, new Date('2026-12-02T18:00:00.000Z'));
  expect(finished.status).toBe('finished');
  expect(finished.finishedAt).toBe('2026-12-02T18:00:00.000Z');
  expect(() => setScore(finished, 1, finished.players[0]!.id, 3)).toThrow(/Finished rounds/);
});

test('merges recent players case-insensitively and formats shareable round summary', () => {
  expect(mergeRecentPlayers(['Alex', 'Sam'], ['taylor', 'alex', '  '])).toEqual([
    'taylor',
    'alex',
    'Sam',
  ]);
  expect(parseRecentPlayers(JSON.stringify(['Alex', 'Taylor']))).toEqual(['Alex', 'Taylor']);
  expect(parseRecentPlayers('corrupt')).toEqual([]);

  const base = createRound(['Alex', 'Taylor'], () => String(++id));
  const round = setScore(base, 0, base.players[0]!.id, 3);
  const summary = formatRoundSummary(round);
  expect(summary).toContain('HyzerCaddy — Practice Pines (Fixed)');
  expect(summary).toContain('Alex:');
  expect(summary).toContain('H1 (Par 3 · Short → Short):');
});

test('manual tee/basket override updates par, locks after scoring, and clears flag on reroll', () => {
  const round = createRoundFromCourse({
    course: sampleCourse,
    names: ['Alex'],
    mode: 'random',
    newId: () => String(++id),
  });
  const drawn = drawHoleSelection(round, 0, () => 0); // Short -> Short (Par 3)
  expect(drawn.holes[0]!.tee!.label).toBe('Short');
  expect(drawn.holes[0]!.par).toBe(3);

  const longTee = drawn.holes[0]!.tees[1]!;
  const longBasket = drawn.holes[0]!.baskets[1]!;
  const overridden = setHoleManualSelection(drawn, 0, longTee.id, longBasket.id);
  expect(overridden.holes[0]!.tee!.label).toBe('Long');
  expect(overridden.holes[0]!.basket!.label).toBe('Long');
  expect(overridden.holes[0]!.par).toBe(4); // Combo override Par 4 auto-applied!
  expect(overridden.holes[0]!.manualOverride).toBe(true);
  expect(overridden.holes[0]!.parAdjusted).toBe(false);

  // Blocked once any score is recorded.
  const scored = setScore(overridden, 0, overridden.players[0]!.id, 4);
  expect(() => setHoleManualSelection(scored, 0, drawn.holes[0]!.tees[0]!.id, longBasket.id)).toThrow(
    /Clear recorded scores/,
  );

  // Rerolling before scores clears manualOverride.
  const rerolled = drawHoleSelection(overridden, 0, () => 0);
  expect(rerolled.holes[0]!.manualOverride).toBe(false);
});

test('draws doubles teams randomly with random solo on odd rosters and formats doubles rounds', () => {
  expect(() => drawDoublesTeams(['Alex'])).toThrow(/at least 2/i);

  const evenTeams = drawDoublesTeams(['Alex', 'Taylor', 'Sam', 'Jordan'], () => 0);
  expect(evenTeams).toHaveLength(2);
  expect(evenTeams.flatMap((t) => t.members).sort()).toEqual(['Alex', 'Jordan', 'Sam', 'Taylor']);

  const oddTeams = drawDoublesTeams(['Alex', 'Taylor', 'Sam'], () => 0.99);
  expect(oddTeams).toHaveLength(2);
  expect(oddTeams[0]!.members).toHaveLength(2);
  expect(oddTeams[1]!.members).toHaveLength(1);
  expect(oddTeams[1]!.soloRule).toBe('mulligan');

  const round = createRoundFromCourse({
    course: sampleCourse,
    names: ['Alex', 'Taylor', 'Sam'],
    mode: 'fixed',
    format: 'doubles',
    teams: [oddTeams[0]!, { ...oddTeams[1]!, soloRule: 'two-throws' }],
    newId: () => String(++id),
  });
  expect(round.format).toBe('doubles');
  expect(round.players).toHaveLength(2);
  expect(extractRosterNames(round).sort()).toEqual(['Alex', 'Sam', 'Taylor']);
  expect(decodeRound(JSON.stringify(round))).toEqual(round);
  expect(formatRoundSummary(round)).toContain('Doubles · Fixed');
  expect(formatRoundSummary(round)).toContain('2 throws / lie');
});
