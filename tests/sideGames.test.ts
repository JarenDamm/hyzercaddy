import {
  createRoundFromCourse,
  decodeRound,
  sampleCourse,
  setScore,
} from '../src/round';
import {
  addAcePotContribution,
  adjustAcePotBalance,
  computeMatchPlayStandings,
  computeSkinsStandings,
  createEmptyAcePotState,
  formatAcePotClaimSummary,
  parseAcePotState,
  recordAcePotPayout,
} from '../src/sideGames';

test('computeSkinsStandings handles pushes, carry-overs, shotgun play order, and dollar values', () => {
  let id = 0;
  let round = createRoundFromCourse({
    course: sampleCourse,
    names: ['Alex', 'Taylor', 'Sam'],
    mode: 'fixed',
    startingHole: 1, // Play order: Hole 2 -> Hole 3 -> Hole 1
    sideGame: { type: 'skins', skinValue: 5 },
    newId: () => `sk-${++id}`,
  });

  const [alex, taylor, sam] = round.players;

  // Hole 2 (first played): Alex & Taylor tie at 3 -> push (1 carry-over, 2 skins on the line!)
  round = setScore(round, 1, alex!.id, 3);
  round = setScore(round, 1, taylor!.id, 3);
  round = setScore(round, 1, sam!.id, 4);

  const afterH2 = computeSkinsStandings(round, 5);
  expect(afterH2.currentCarryOver).toBe(1);
  expect(afterH2.skinsOnTheLine).toBe(2);
  expect(afterH2.totalSkinsAwarded).toBe(0);

  // Hole 3 (second played): Taylor wins outright with 2 -> collects 2 skins ($10)
  round = setScore(round, 2, alex!.id, 3);
  round = setScore(round, 2, taylor!.id, 2);
  round = setScore(round, 2, sam!.id, 4);

  const afterH3 = computeSkinsStandings(round, 5);
  expect(afterH3.currentCarryOver).toBe(0);
  expect(afterH3.skinsOnTheLine).toBe(1);
  expect(afterH3.perPlayer[0]).toMatchObject({
    playerName: 'Taylor',
    skins: 2,
    value: 10,
  });

  // sideGame survives JSON round-trip via decodeRound
  const decoded = decodeRound(JSON.stringify(round));
  expect(decoded.sideGame).toEqual({ type: 'skins', skinValue: 5 });
});

test('computeMatchPlayStandings tracks UP, DORMIE, and early close-out', () => {
  let id = 0;
  let round = createRoundFromCourse({
    course: sampleCourse,
    names: ['Alex', 'Taylor'],
    mode: 'fixed',
    sideGame: { type: 'match-play' },
    newId: () => `mp-${++id}`,
  });
  const [alex, taylor] = round.players;

  // Hole 1: Alex wins -> 1 UP, 2 to play
  round = setScore(round, 0, alex!.id, 2);
  round = setScore(round, 0, taylor!.id, 3);
  expect(computeMatchPlayStandings(round)).toMatchObject({
    leaderName: 'Alex',
    holesUp: 1,
    holesRemaining: 2,
    isDormie: false,
    isClinched: false,
    statusText: 'Alex 1 UP · 2 to play',
  });

  // Hole 2: Alex wins again -> 2 UP with 1 to play => Alex wins 2 & 1!
  round = setScore(round, 1, alex!.id, 3);
  round = setScore(round, 1, taylor!.id, 4);
  expect(computeMatchPlayStandings(round)).toMatchObject({
    leaderName: 'Alex',
    holesUp: 2,
    holesRemaining: 1,
    isClinched: true,
    statusText: 'Alex wins 2 & 1',
  });
});

test('Ace Pot accumulates carry-over contributions and splits multi-winner payouts cleanly', () => {
  let id = 0;
  let pot = createEmptyAcePotState(); // balance $0, $1/player
  pot = { ...pot, buyInPerPlayer: 2 };
  pot = addAcePotContribution(pot, 15); // +$30
  pot = adjustAcePotBalance(pot, 10); // +$10 => $40
  expect(pot.balance).toBe(40);

  // Two players hit aces on a 50% payout rule -> $20 total ($10 each), $20 remains carried over!
  pot = recordAcePotPayout(pot, {
    winners: ['Alex', 'Jordan'],
    courseName: 'Practice Pines',
    holeNumber: 2,
    payoutPercent: 50,
    newId: () => `ace-${++id}`,
    now: new Date('2026-12-07T18:00:00.000Z'),
  });

  expect(pot.balance).toBe(20);
  expect(pot.history).toHaveLength(1);
  expect(pot.history[0]).toMatchObject({
    winners: ['Alex', 'Jordan'],
    payoutTotal: 20,
    payoutEach: 10,
    holeNumber: 2,
  });
  expect(formatAcePotClaimSummary(pot.history[0]!)).toContain('$10 each');

  const reparsed = parseAcePotState(JSON.stringify(pot));
  expect(reparsed.balance).toBe(20);
  expect(reparsed.history).toHaveLength(1);
});
