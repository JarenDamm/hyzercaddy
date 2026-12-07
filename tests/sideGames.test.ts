import {
  createRoundFromCourse,
  decodeRound,
  sampleCourse,
  setScore,
} from '../src/round';
import {
  activeBonusAceHoleForCourse,
  addAcePotContribution,
  adjustAcePotBalance,
  adjustBonusAcePotBalance,
  computeMatchPlayStandings,
  computeSkinsStandings,
  createEmptyAcePotState,
  drawBonusAceHole,
  formatAcePotClaimSummary,
  parseAcePotState,
  recordAcePotPayout,
  toggleBonusAceEligibleHole,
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

test('draws random Bonus Ace Hole from eligible holes and pays out bonus pool only on Bonus Ace Hole hits', () => {
  let id = 0;
  let pot = createEmptyAcePotState();
  pot = adjustAcePotBalance(pot, 100);
  pot = adjustBonusAcePotBalance(pot, 50);

  // Exclude Hole 1 (index 0) and Hole 2 (index 1), leaving only Hole 3 eligible.
  pot = toggleBonusAceEligibleHole(pot, sampleCourse, 0);
  pot = toggleBonusAceEligibleHole(pot, sampleCourse, 1);
  pot = drawBonusAceHole(pot, sampleCourse, () => 0.0);

  expect(activeBonusAceHoleForCourse(pot, sampleCourse.id)).toEqual({
    holeIndex: 2,
    holeNumber: 3,
  });

  // Ace on non-bonus Hole 1 pays standard pool ($100) and leaves $50 bonus pool untouched.
  const afterNormalAce = recordAcePotPayout(pot, {
    winners: ['Sam'],
    courseName: sampleCourse.name,
    holeNumber: 1,
    newId: () => `a-${++id}`,
  });
  expect(afterNormalAce.balance).toBe(0);
  expect(afterNormalAce.bonusBalance).toBe(50);
  expect(afterNormalAce.history[0]?.isBonusHole).toBeUndefined();

  // Ace on tonight's Bonus Ace Hole 3 pays standard ($100) + bonus ($50) = $150!
  const afterBonusAce = recordAcePotPayout(pot, {
    winners: ['Taylor'],
    courseName: sampleCourse.name,
    holeNumber: 3,
    newId: () => `a-${++id}`,
  });
  expect(afterBonusAce.balance).toBe(0);
  expect(afterBonusAce.bonusBalance).toBe(0);
  expect(afterBonusAce.history[0]).toMatchObject({
    payoutTotal: 150,
    bonusPayoutTotal: 50,
    isBonusHole: true,
    holeNumber: 3,
  });
  expect(formatAcePotClaimSummary(afterBonusAce.history[0]!)).toContain('★ BONUS ACE (+$50)');

  // Bonus Ace hole persists cleanly through parseAcePotState & Round decodeRound.
  const reparsed = parseAcePotState(JSON.stringify(pot));
  expect(activeBonusAceHoleForCourse(reparsed, sampleCourse.id)).toEqual({
    holeIndex: 2,
    holeNumber: 3,
  });
  const round = createRoundFromCourse({
    course: sampleCourse,
    names: ['Taylor'],
    mode: 'fixed',
    bonusAceHoleIndex: 2,
    newId: () => `r-${++id}`,
  });
  expect(decodeRound(JSON.stringify(round)).bonusAceHoleIndex).toBe(2);
});
