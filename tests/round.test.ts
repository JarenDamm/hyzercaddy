import {
  cloneCourse,
  comboKey,
} from '../src/course';
import {
  createLayoutFromCourse,
  inspectLayoutAgainstCourse,
} from '../src/layout';
import {
  addPlayerToRound,
  adjacentHoleIndex,
  createRound,
  createRoundFromCourse,
  decodeRound,
  drawDoublesTeams,
  drawHoleSelection,
  extractRosterNames,
  finishRound,
  formatRoundSummary,
  formatScoreStatsLine,
  isRoundComplete,
  mergeRecentPlayers,
  moveToHole,
  parseRecentPlayers,
  parseStrokes,
  removePlayerFromRound,
  renamePlayerInRound,
  roundPlayOrder,
  roundScoreStats,
  sampleCourse,
  setAllUnscoredToPar,
  setHoleAvailableBaskets,
  setHoleManualSelection,
  setHolePar,
  setHolePlayerStats,
  setScore,
  skipHoleForGroup,
  teeOrderForHole,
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

test('supports custom starting hole wrap-around, PDGA honors tee order, and score breakdown stats', () => {
  // Shotgun start on Hole 3 (index 2) of 3-hole Practice Pines -> play order [2, 0, 1].
  let round = createRoundFromCourse({
    course: sampleCourse,
    names: ['Alex', 'Taylor', 'Sam'],
    mode: 'fixed',
    startingHole: 2,
    newId: () => String(++id),
  });
  const [alex, taylor, sam] = round.players;

  expect(round.startingHole).toBe(2);
  expect(round.currentHole).toBe(2);
  expect(roundPlayOrder(round)).toEqual([2, 0, 1]);
  expect(adjacentHoleIndex(round, -1)).toBeNull();
  expect(adjacentHoleIndex(round, 1)).toBe(0);

  // On starting hole, tee order follows card order (no prior scores).
  expect(teeOrderForHole(round, 2)).toEqual({
    orderedPlayerIds: [alex!.id, taylor!.id, sam!.id],
    boxPlayerId: alex!.id,
    hasScoreBasedOrder: false,
  });

  // Score Hole 3 (Par 3): Taylor birdies (2), Alex pars (3), Sam double-bogeys (5).
  round = setScore(round, 2, alex!.id, 3);
  round = setScore(round, 2, taylor!.id, 2);
  round = setScore(round, 2, sam!.id, 5);
  round = moveToHole(round, 0); // Wrap to Hole 1.
  expect(adjacentHoleIndex(round, -1)).toBe(2);
  expect(adjacentHoleIndex(round, 1)).toBe(1);

  // On Hole 1, Taylor has the box (2 < 3 < 5).
  expect(teeOrderForHole(round, 0)).toEqual({
    orderedPlayerIds: [taylor!.id, alex!.id, sam!.id],
    boxPlayerId: taylor!.id,
    hasScoreBasedOrder: true,
  });

  // On Hole 1 (Par 3): Alex and Taylor tie with 3, Sam gets an Ace (1).
  round = setScore(round, 0, alex!.id, 3);
  round = setScore(round, 0, taylor!.id, 3);
  round = setScore(round, 0, sam!.id, 1);
  round = moveToHole(round, 1); // Final hole played (Hole 2).
  expect(adjacentHoleIndex(round, 1)).toBeNull();

  // On Hole 2: Sam gets box (1), then Taylor beats Alex via tie-back to Hole 3 (2 vs 3).
  expect(teeOrderForHole(round, 1)).toEqual({
    orderedPlayerIds: [sam!.id, taylor!.id, alex!.id],
    boxPlayerId: sam!.id,
    hasScoreBasedOrder: true,
  });

  // Verify roundScoreStats + formatted stats line + legacy decode without startingHole.
  const samStats = roundScoreStats(round, sam!.id);
  expect(samStats).toEqual({
    aces: 1,
    eaglesOrBetter: 1,
    birdies: 0,
    pars: 0,
    bogeys: 0,
    doubleBogeyPlus: 1,
    played: 2,
  });
  expect(formatScoreStatsLine(samStats)).toBe('1 Ace · 1 Eagle+ · 1 Double+');
  expect(formatRoundSummary(round)).toContain('1 Birdie · 1 Par');

  const legacyWithoutStart = JSON.parse(JSON.stringify(round)) as Record<string, unknown>;
  delete legacyWithoutStart.startingHole;
  expect(decodeRound(JSON.stringify(legacyWithoutStart)).startingHole).toBe(0);
});

test('adds latecomers respecting shotgun play order, renames, and removes players mid-round safely', () => {
  let seq = 0;
  const nextId = () => `mr-${++seq}`;

  // Shotgun start on Hole 3 (index 2): play order is [2, 0, 1]. Move to Hole 1 (index 0, 2nd hole played).
  let round = createRoundFromCourse({
    course: sampleCourse,
    names: ['Alex', 'Taylor'],
    mode: 'fixed',
    startingHole: 2,
    newId: nextId,
  });
  const alexId = round.players[0]!.id;
  const taylorId = round.players[1]!.id;
  round = setScore(round, 2, alexId, 3);
  round = setHolePlayerStats(round, 2, taylorId, { fairway: 'hit' });
  round = moveToHole(round, 0);

  // Add Sam on Hole 1 with skipPriorHoles=true -> Hole 3 (index 2) is skipped, Holes 1 & 2 are null.
  round = addPlayerToRound(round, { name: 'Sam', skipPriorHoles: true, newId: nextId });
  const sam = round.players[2]!;
  expect(sam.name).toBe('Sam');
  expect(round.holes[2]!.scores[sam.id]).toBe('skipped');
  expect(round.holes[0]!.scores[sam.id]).toBeNull();
  expect(round.holes[1]!.scores[sam.id]).toBeNull();

  // Rename Sam -> Sammy, then remove Taylor (also prunes Taylor's stats on Hole 3).
  round = renamePlayerInRound(round, sam.id, 'Sammy');
  expect(round.players[2]!.name).toBe('Sammy');

  round = removePlayerFromRound(round, taylorId);
  expect(round.players.map((p) => p.name)).toEqual(['Alex', 'Sammy']);
  expect(round.holes[2]!.scores[taylorId]).toBeUndefined();
  expect(round.holes[2]!.stats).toBeUndefined();

  // Round-trip through decodeRound remains 100% valid.
  expect(decodeRound(JSON.stringify(round)).players.map((p) => p.name)).toEqual(['Alex', 'Sammy']);

  // Cannot remove the last remaining player.
  const solo = removePlayerFromRound(round, sam.id);
  expect(() => removePlayerFromRound(solo, alexId)).toThrow(/at least 1 player/i);
});

test('setAllUnscoredToPar fills only unscored players to hole par and preserves existing or skipped scores', () => {
  let seq = 0;
  const nextId = () => `ap-${++seq}`;

  const randomRound = createRoundFromCourse({
    course: sampleCourse,
    names: ['Alex', 'Taylor', 'Sam'],
    mode: 'random',
    newId: nextId,
  });
  expect(() => setAllUnscoredToPar(randomRound, 0)).toThrow(
    /Randomize or select a tee and basket/i,
  );

  let fixed = createRoundFromCourse({
    course: sampleCourse,
    names: ['Alex', 'Taylor', 'Sam'],
    mode: 'fixed',
    newId: nextId,
  });
  const [alex, taylor, sam] = fixed.players;
  fixed = setScore(fixed, 0, alex!.id, 2); // Birdie on Par 3
  fixed = setScore(fixed, 0, sam!.id, 'skipped');

  const parred = setAllUnscoredToPar(fixed, 0);
  expect(parred.holes[0]!.scores[alex!.id]).toBe(2);
  expect(parred.holes[0]!.scores[taylor!.id]).toBe(3);
  expect(parred.holes[0]!.scores[sam!.id]).toBe('skipped');

  // Calling again when no null scores remain is a no-op.
  expect(setAllUnscoredToPar(parred, 0)).toBe(parred);
});

test('unplayable tee-to-basket combinations are excluded from Fixed starts, Random draws, Manual picks, Substitutions, and Layouts', () => {
  let seq = 0;
  const nextId = () => `up-${++seq}`;

  // Configure Hole 1 so Short -> Short and Long -> Short are BOTH unplayable except Short->Short blocked & Long->Short blocked.
  // Specifically: block Short -> Short and Long -> Short? Wait: let's block Short -> Short and Long -> Long so
  // only Short -> Long and Long -> Short are playable (classic split-fairway hole!).
  const course = cloneCourse(sampleCourse);
  const h1 = course.holes[0]!;
  const [shortTee, longTee] = h1.tees;
  const [shortBasket, longBasket] = h1.baskets;
  h1.disabledCombinations = [
    comboKey(shortTee!.id, shortBasket!.id),
    comboKey(longTee!.id, longBasket!.id),
  ];

  // 1. Fixed round skips disabled Short -> Short and starts on first playable combo (Short -> Long).
  const fixedRound = createRoundFromCourse({
    course,
    names: ['Alex'],
    mode: 'fixed',
    newId: nextId,
  });
  expect(fixedRound.holes[0]!.tee!.id).toBe(shortTee!.id);
  expect(fixedRound.holes[0]!.basket!.id).toBe(longBasket!.id);

  // 2. Randomizer NEVER draws Short -> Short or Long -> Long across the RNG range.
  const randomRound = createRoundFromCourse({
    course,
    names: ['Alex'],
    mode: 'random',
    newId: nextId,
  });
  const drawnCombos = new Set<string>();
  for (const r of [0, 0.25, 0.49, 0.5, 0.75, 0.99]) {
    const drawn = drawHoleSelection(randomRound, 0, () => r);
    const key = comboKey(drawn.holes[0]!.tee!.id, drawn.holes[0]!.basket!.id);
    drawnCombos.add(key);
    expect(h1.disabledCombinations).not.toContain(key);
  }
  expect(drawnCombos.size).toBe(2);

  // 3. Manual selection rejects disabled combos cleanly.
  expect(() => setHoleManualSelection(randomRound, 0, shortTee!.id, shortBasket!.id)).toThrow(
    /unplayable/i,
  );
  const validManual = setHoleManualSelection(randomRound, 0, longTee!.id, shortBasket!.id);
  expect(validManual.holes[0]!.tee!.id).toBe(longTee!.id);
  expect(validManual.holes[0]!.basket!.id).toBe(shortBasket!.id);

  // 4. Layout preset creation picks playable combos; inspecting a layout pointing at a disabled combo flags needsRepair.
  const freshLayout = createLayoutFromCourse(course, 'Valid', 'first', nextId);
  expect(freshLayout.holes[0]!.teeId).toBe(shortTee!.id);
  expect(freshLayout.holes[0]!.basketId).toBe(longBasket!.id);
  expect(inspectLayoutAgainstCourse(freshLayout, course).needsRepair).toBe(false);

  const brokenLayout = {
    ...freshLayout,
    holes: [
      { ...freshLayout.holes[0]!, teeId: shortTee!.id, basketId: shortBasket!.id },
      ...freshLayout.holes.slice(1),
    ],
  };
  const check = inspectLayoutAgainstCourse(brokenLayout, course);
  expect(check.needsRepair).toBe(true);
  expect(check.brokenEntries[0]?.unplayableCombination).toBe(true);
});

test('pre-rolled random rounds match across separate cards via shared layout code while still allowing reroll and override', () => {
  let seq = 0;
  const nextId = () => `pr-${++seq}`;

  const card1 = createRoundFromCourse({
    course: sampleCourse,
    names: ['Alex', 'Taylor'],
    mode: 'random',
    randomLayoutCode: 'K7M3P9',
    newId: nextId,
  });
  const card2 = createRoundFromCourse({
    course: sampleCourse,
    names: ['Sam', 'Jordan'],
    mode: 'random',
    randomLayoutCode: 'k7m3p9',
    newId: nextId,
  });

  // Every hole starts pre-populated and identical across Card 1 and Card 2.
  expect(card1.randomLayoutCode).toBe('K7M3P9');
  expect(card1.holes.every((h) => h.tee !== null && h.basket !== null)).toBe(true);
  expect(card1.holes.map((h) => `${h.tee!.id}:${h.basket!.id}`)).toEqual(
    card2.holes.map((h) => `${h.tee!.id}:${h.basket!.id}`),
  );

  // Round-trip & share summary preserve the shared code.
  expect(decodeRound(JSON.stringify(card1)).randomLayoutCode).toBe('K7M3P9');
  expect(formatRoundSummary(card1)).toContain('Randomized #K7M3P9');

  // Because mode remains 'random', players can still reroll or override before scoring.
  const rerolled = drawHoleSelection(card1, 0, () => 0);
  expect(rerolled.holes[0]!.tee!.label).toBe('Short');
  const randomLayout = createLayoutFromCourse(sampleCourse, 'Random Club', 'random', nextId, new Date(), () => 0.99);
  expect(inspectLayoutAgainstCourse(randomLayout, sampleCourse).needsRepair).toBe(false);

  // Locked shared code (-L) rolls the exact same holes and blocks rerolls & manual overrides.
  const lockedCard = createRoundFromCourse({
    course: sampleCourse,
    names: ['Casey'],
    mode: 'random',
    randomLayoutCode: 'K7M3P9-L',
    newId: nextId,
  });
  expect(lockedCard.layoutLocked).toBe(true);
  expect(lockedCard.randomLayoutCode).toBe('K7M3P9');
  expect(lockedCard.holes.map((h) => `${h.tee!.id}:${h.basket!.id}`)).toEqual(
    card1.holes.map((h) => `${h.tee!.id}:${h.basket!.id}`),
  );
  expect(() => drawHoleSelection(lockedCard, 0)).toThrow(/locked/i);
  expect(() =>
    setHoleManualSelection(
      lockedCard,
      0,
      lockedCard.holes[0]!.tees[0]!.id,
      lockedCard.holes[0]!.baskets[0]!.id,
    ),
  ).toThrow(/locked/i);
  expect(decodeRound(JSON.stringify(lockedCard)).layoutLocked).toBe(true);
  expect(formatRoundSummary(lockedCard)).toContain('Randomized #K7M3P9 (Locked)');
});
