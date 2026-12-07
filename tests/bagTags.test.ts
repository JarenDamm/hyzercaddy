import {
  applyTagSwapsToRoster,
  calculateEventTagSwaps,
  computeBalancedCardSizes,
  createDefaultBagTagSettings,
  formBagTagCards,
  formatBagTagResultsSummary,
  issueBagTagMember,
  redistributeTagGroup,
  type BagTagCheckIn,
  type BagTagMember,
} from '../src/bagTags';

test('issues unique physical bag tags and rejects duplicates or invalid numbers', () => {
  let id = 0;
  let roster: BagTagMember[] = [];
  roster = issueBagTagMember(roster, 'Alex', 18, () => `m-${++id}`);
  roster = issueBagTagMember(roster, 'Taylor', 4, () => `m-${++id}`);
  expect(roster.map((m) => [m.name, m.currentTag])).toEqual([
    ['Taylor', 4],
    ['Alex', 18],
  ]);

  expect(() => issueBagTagMember(roster, 'Sam', 4, () => `m-${++id}`)).toThrow(/already held/i);
  expect(() => issueBagTagMember(roster, 'Sam', 0, () => `m-${++id}`)).toThrow(/positive/i);
});

test('redistributes tags using exact CONTEXT.md tie-break rule (lower starting tag wins ties, never freezes)', () => {
  // Participating tags: 4, 5, 18, 20.
  // Holders of 5 and 20 tie for best score (52) -> receive 4 and 5 respectively.
  // Holders of 4 and 18 tie (55) -> receive 18 and 20 respectively.
  const swaps = redistributeTagGroup([
    { memberId: 'm4', name: 'Holder4', cardHoleNumber: 1, startingTag: 4, score: 55 },
    { memberId: 'm5', name: 'Holder5', cardHoleNumber: 1, startingTag: 5, score: 52 },
    { memberId: 'm18', name: 'Holder18', cardHoleNumber: 1, startingTag: 18, score: 55 },
    { memberId: 'm20', name: 'Holder20', cardHoleNumber: 1, startingTag: 20, score: 52 },
  ]);

  expect(swaps.map((s) => [s.name, s.startingTag, s.newTag])).toEqual([
    ['Holder5', 5, 4],
    ['Holder20', 20, 5],
    ['Holder4', 4, 18],
    ['Holder18', 18, 20],
  ]);
});

test('groups cards by actual attending tag order, enforces physical tag requirement, and supports within-card vs event-wide swaps', () => {
  let id = 0;
  let roster: BagTagMember[] = [];
  // Attending tags: 3, 5, 6, 12, 19, 25, 30 (and tag 99 forgot their physical tag).
  for (const [name, tag] of [
    ['A', 3],
    ['B', 5],
    ['C', 6],
    ['D', 12],
    ['E', 19],
    ['F', 25],
    ['G', 30],
    ['Forgot', 99],
  ] as const) {
    roster = issueBagTagMember(roster, name, tag, () => `m-${++id}`);
  }

  const checkIns: Record<string, BagTagCheckIn> = {};
  for (const m of roster) {
    checkIns[m.id] = { memberId: m.id, broughtTag: m.name !== 'Forgot' };
  }

  // Preferred card size 4 with 7 eligible players -> [4, 3] uneven cards; top card gets tags 3, 5, 6, 12.
  expect(computeBalancedCardSizes(7, 4)).toEqual([4, 3]);
  const settings = createDefaultBagTagSettings();
  const assignment = formBagTagCards({
    members: roster,
    checkIns,
    settings,
    priorityHoleIndices: [0, 2, 4],
    holeCount: 18,
  });

  expect(assignment.published).toBe(false);
  expect(assignment.hasUnevenCards).toBe(true);
  expect(assignment.cards).toHaveLength(2);
  expect(assignment.cards[0]!.players.map((p) => p.startingTag)).toEqual([3, 5, 6, 12]);
  expect(assignment.cards[1]!.players.map((p) => p.startingTag)).toEqual([19, 25, 30]);
  // Player who forgot physical tag is excluded completely when requirePhysicalTag is true.
  expect(assignment.cards.flatMap((c) => c.players.map((p) => p.name))).not.toContain('Forgot');

  // Within-card swap: Card 2's best score (48) only wins Card 2's lowest tag (#19), NOT #3.
  const scores: Record<string, string> = {};
  for (const m of roster) {
    scores[m.id] = m.name === 'G' ? '48' : '55';
  }
  const within = calculateEventTagSwaps(assignment, scores, 'within-card');
  expect(within.missingNames).toEqual([]);
  const gWithin = within.swaps.find((s) => s.name === 'G')!;
  expect(gWithin.newTag).toBe(19);

  // Event-wide swap: G's 48 wins overall lowest tag (#3)!
  const eventWide = calculateEventTagSwaps(assignment, scores, 'event-wide');
  const gWide = eventWide.swaps.find((s) => s.name === 'G')!;
  expect(gWide.newTag).toBe(3);

  const updatedRoster = applyTagSwapsToRoster(roster, eventWide.swaps);
  expect(updatedRoster[0]!.name).toBe('G');
  expect(updatedRoster[0]!.currentTag).toBe(3);

  const summary = formatBagTagResultsSummary({
    id: 'ev-1',
    courseName: 'Cedar Creek',
    dateIso: '2026-12-07T12:00:00.000Z',
    mode: 'event-wide',
    entries: eventWide.swaps,
  });
  expect(summary).toContain('HyzerCaddy Bag Tag Results — Cedar Creek');
  expect(summary).toContain('G (48): #30 → #3');
});
