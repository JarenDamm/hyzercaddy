import {
  buildPuttingArchiveRecord,
  checkTargetReached,
  completePuttingMatch,
  computeFramePoints,
  computePuttingPlacements,
  DEFAULT_PUTTING_SETTINGS,
  formatPuttingBracketSummary,
  generatePuttingBracket,
  mergePuttingLeagueStates,
  parsePuttingLeagueState,
  recordPuttingFrame,
  standardSeedOrder,
  undoLastPuttingFrame,
  type PuttingPlayer,
} from '../src/puttingLeague';

function makePlayers(names: string[]): PuttingPlayer[] {
  return names.map((name, i) => ({ id: `p-${i + 1}`, name, seed: i + 1, paid: true }));
}

test('calculates frame points with all-made bonus, cancellation scoring, and win-by-2 check', () => {
  expect(
    computeFramePoints(2, 1, {
      puttsPerFrame: 2,
      bothMadeBonus: true,
      cancellationScoring: false,
    }),
  ).toEqual({ pointsA: 3, pointsB: 1 });

  expect(
    computeFramePoints(2, 1, {
      puttsPerFrame: 2,
      bothMadeBonus: true,
      cancellationScoring: true,
    }),
  ).toEqual({ pointsA: 2, pointsB: 0 });

  expect(
    computeFramePoints(1, 1, {
      puttsPerFrame: 2,
      bothMadeBonus: true,
      cancellationScoring: true,
    }),
  ).toEqual({ pointsA: 0, pointsB: 0 });

  expect(checkTargetReached(21, 20, { targetPoints: 21, mustWinByTwo: false })).toBe('a');
  expect(checkTargetReached(21, 20, { targetPoints: 21, mustWinByTwo: true })).toBeNull();
  expect(checkTargetReached(22, 20, { targetPoints: 21, mustWinByTwo: true })).toBe('a');
  expect(standardSeedOrder(8)).toEqual([1, 8, 4, 5, 2, 7, 3, 6]);
});

test('runs a seeded 3-player double elimination bracket with Bye propagation and Grand Final Reset', () => {
  let id = 0;
  const newId = () => `de-${++id}`;
  const players = makePlayers(['Alex', 'Taylor', 'Sam']); // Seeds #1, #2, #3

  let bracket = generatePuttingBracket({
    title: 'Winter Putting',
    checkIns: players,
    settings: { ...DEFAULT_PUTTING_SETTINGS, bracketType: 'double', seedingMode: 'seeded' },
    newId,
  });

  // #1 Alex gets Round 1 Bye into Winners Final (w-r2-m1 slot a).
  const w1m1 = bracket.matches.find((m) => m.id === 'w-r1-m1')!;
  expect(w1m1.status).toBe('bye');
  expect(w1m1.winnerId).toBe('p-1');

  // Round 1 real match: #2 Taylor vs #3 Sam (ready).
  const w1m2 = bracket.matches.find((m) => m.id === 'w-r1-m2')!;
  expect(w1m2.status).toBe('ready');
  expect(w1m2.playerAId).toBe('p-2');
  expect(w1m2.playerBId).toBe('p-3');

  // Frame scoring + undo check on w-r1-m2
  bracket = recordPuttingFrame(bracket, 'w-r1-m2', 2, 1); // 3 - 1
  bracket = recordPuttingFrame(bracket, 'w-r1-m2', 1, 2); // 4 - 4
  bracket = undoLastPuttingFrame(bracket, 'w-r1-m2'); // back to 3 - 1
  expect(bracket.matches.find((m) => m.id === 'w-r1-m2')!.scoreA).toBe(3);
  expect(bracket.matches.find((m) => m.id === 'w-r1-m2')!.scoreB).toBe(1);

  // Taylor beats Sam -> Taylor meets Alex in Winners Final; Sam auto-advances via Losers R1 Bye into Losers Final!
  bracket = completePuttingMatch(bracket, 'w-r1-m2', 'a', { scoreA: 21, scoreB: 14 });
  expect(bracket.matches.find((m) => m.id === 'l-r1-m1')!.status).toBe('bye');
  expect(bracket.matches.find((m) => m.id === 'l-r2-m1')!.playerAId).toBe('p-3');

  // Winners Final: Alex beats Taylor -> Alex to Grand Final (slot a), Taylor drops to Losers Final (slot b).
  bracket = completePuttingMatch(bracket, 'w-r2-m1', 'a', { scoreA: 21, scoreB: 18 });
  const losersFinal = bracket.matches.find((m) => m.id === 'l-r2-m1')!;
  expect(losersFinal.status).toBe('ready');
  expect(losersFinal.playerAId).toBe('p-3');
  expect(losersFinal.playerBId).toBe('p-2');

  // Losers Final: Sam upsets Taylor -> Sam reaches Grand Final (slot b), Taylor finishes 3rd.
  bracket = completePuttingMatch(bracket, 'l-r2-m1', 'a', { scoreA: 21, scoreB: 19 });
  const gf1 = bracket.matches.find((m) => m.id === 'gf-1')!;
  expect(gf1.status).toBe('ready');
  expect(gf1.playerAId).toBe('p-1');
  expect(gf1.playerBId).toBe('p-3');

  // Grand Final Match 1: Losers champ Sam beats undefeated Alex -> triggers Grand Final Reset (gf-2)!
  bracket = completePuttingMatch(bracket, 'gf-1', 'b', { scoreA: 17, scoreB: 21 });
  expect(bracket.championId).toBeNull();
  const gf2 = bracket.matches.find((m) => m.id === 'gf-2')!;
  expect(gf2.status).toBe('ready');
  expect(gf2.playerAId).toBe('p-1');
  expect(gf2.playerBId).toBe('p-3');

  // Grand Final Reset: Sam wins again -> Sam is Champion!
  bracket = completePuttingMatch(bracket, 'gf-2', 'b', { scoreA: 19, scoreB: 21 });
  expect(bracket.championId).toBe('p-3');

  const placements = computePuttingPlacements(bracket);
  expect(placements.map((p) => p.player.name)).toEqual(['Sam', 'Alex', 'Taylor']);
  expect(formatPuttingBracketSummary(bracket)).toContain('Champion: Sam');
});

test('runs a 5-player single elimination bracket cleanly and merges archive records', () => {
  let id = 0;
  const newId = () => `se-${++id}`;
  const players = makePlayers(['P1', 'P2', 'P3', 'P4', 'P5']);

  let bracket = generatePuttingBracket({
    title: 'Brewery Night',
    checkIns: players,
    settings: {
      ...DEFAULT_PUTTING_SETTINGS,
      bracketType: 'single',
      seedingMode: 'seeded',
      buyInText: '5',
    },
    newId,
  });

  // In 8-slot single elim with 5 players, seeds 1, 2, 3 get Byes; only 4v5 plays Round 1.
  const readyR1 = bracket.matches.filter((m) => m.status === 'ready');
  expect(readyR1).toHaveLength(2); // Match 4v5 (R1) AND Semifinal 2 (#2 vs #3 already populated via Byes!)

  // Complete all ready matches until a champion is crowned.
  let steps = 0;
  while (!bracket.championId && steps < 20) {
    const nextReady = bracket.matches.find((m) => m.status === 'ready')!;
    bracket = completePuttingMatch(bracket, nextReady.id, 'a');
    steps++;
  }
  expect(bracket.championId).toBe('p-1');
  expect(steps).toBe(4); // Exactly N-1 = 4 matches in single elimination!

  const rec = buildPuttingArchiveRecord(bracket, newId);
  expect(rec).toMatchObject({
    championName: 'P1',
    playerCount: 5,
    totalPot: 25,
  });

  const stateA = parsePuttingLeagueState(
    JSON.stringify({
      title: 'Brewery Night',
      settings: bracket.settings,
      checkIns: players,
      activeBracket: null,
      archive: [rec],
    }),
  );
  const stateB = parsePuttingLeagueState(
    JSON.stringify({
      title: 'Brewery Night',
      settings: bracket.settings,
      checkIns: [],
      activeBracket: null,
      archive: [{ ...rec, id: 'other-night', title: 'Week 2' }],
    }),
  );
  expect(mergePuttingLeagueStates(stateA, stateB).archive).toHaveLength(2);
});
