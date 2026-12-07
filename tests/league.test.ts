import {
  applyTemplateToLeagueEvent,
  buildLeagueEventArchiveRecord,
  collectCtpReportsForCourse,
  computeBackwardGaps,
  createEmptyLeagueEvent,
  createLeagueTemplate,
  defaultPriorityHoles,
  distributeTeamsToStartingHoles,
  formatArchivedEventSummary,
  formatLeagueDrawSummary,
  parseLeagueEventArchive,
  parseLeagueEventState,
  parseLeagueTemplates,
  runMasterShotgunDraw,
  upsertLeagueTemplate,
} from '../src/league';
import {
  createRoundFromCourse,
  decodeRound,
  recordCtpClaim,
  sampleCourse,
  type DoublesTeamInput,
} from '../src/round';

function makeTeams(count: number): DoublesTeamInput[] {
  return Array.from({ length: count }, (_, i) => ({
    members: [`P${i * 2 + 1}`, `P${i * 2 + 2}`],
  }));
}

test('places 3-team card at the active starting hole with the largest backward loop gap (CONTEXT.md 18-hole example)', () => {
  // Active starts: 1, 3, 5, 17 (0-based: 0, 2, 4, 16) — no card on 15.
  // Backward gaps on an 18-hole loop: H1=2 (from 17), H3=2 (from 1), H5=2 (from 3), H17=12 (from 5).
  const gaps = computeBackwardGaps([0, 2, 4, 16], 18);
  expect(gaps.get(0)).toBe(2);
  expect(gaps.get(2)).toBe(2);
  expect(gaps.get(4)).toBe(2);
  expect(gaps.get(16)).toBe(12);

  // 9 teams -> 4 active cards (1, 3, 5, 17): three 2-team cards and one 3-team card on Hole 17.
  const draw = distributeTeamsToStartingHoles(makeTeams(9), [0, 2, 4, 16, 14], 18);
  expect(draw.usedFallbackHoles).toBe(false);
  expect(draw.fullCourseFallback).toBe(false);
  expect(draw.cards.map((c) => [c.startingHoleNumber, c.teams.length, c.gapBehind])).toEqual([
    [1, 2, 2],
    [3, 2, 2],
    [5, 2, 2],
    [17, 3, 12],
  ]);
});

test('defaults 3-team card to Hole 1 when every hole on the course has an active card', () => {
  const all18 = Array.from({ length: 18 }, (_, i) => i);
  // 37 teams on 18 holes -> 17 cards of 2 teams + 1 card of 3 teams -> Hole 1 fallback.
  const draw = distributeTeamsToStartingHoles(makeTeams(37), all18, 18);
  expect(draw.fullCourseFallback).toBe(true);
  expect(draw.cards).toHaveLength(18);
  expect(draw.cards[0]!.startingHoleNumber).toBe(1);
  expect(draw.cards[0]!.teams).toHaveLength(3);
  expect(draw.cards.slice(1).every((c) => c.teams.length === 2)).toBe(true);
});

test('handles 3 teams as a single 3-team card and works on variable-length courses', () => {
  // 3 teams -> 1 card of 3 teams (never splits into 2 + 1 lone team).
  const small = distributeTeamsToStartingHoles(makeTeams(3), defaultPriorityHoles(18), 18);
  expect(small.cards).toHaveLength(1);
  expect(small.cards[0]!.startingHoleNumber).toBe(1);
  expect(small.cards[0]!.teams).toHaveLength(3);

  // 12-hole course, priority holes 1, 4, 10 (0-based: 0, 3, 9), 7 teams -> 3 cards.
  // Backward gaps: H1=3 (from 10), H4=3 (from 1), H10=6 (from 4) -> H10 gets 3 teams.
  const twelve = distributeTeamsToStartingHoles(makeTeams(7), [0, 3, 9], 12);
  expect(twelve.cards.map((c) => [c.startingHoleNumber, c.teams.length, c.gapBehind])).toEqual([
    [1, 2, 3],
    [4, 2, 3],
    [10, 3, 6],
  ]);
});

test('master shotgun draw pairs odd rosters with random solo and formats shareable summary', () => {
  const roster = ['Alex', 'Taylor', 'Sam', 'Jordan', 'Casey', 'Pat', 'Riley', 'Morgan', 'Drew'];
  // 9 players -> 5 teams (4 pairs + 1 solo) -> 2 cards (one 2-team, one 3-team).
  const result = runMasterShotgunDraw({
    roster,
    priorityHoleIndices: [0, 16, 4], // Holes 1, 17 -> gaps: H1=2, H17=16 -> H17 gets 3-team card!
    holeCount: 18,
    rng: () => 0.99,
  });

  expect(result.cards).toHaveLength(2);
  expect(result.cards[0]!.startingHoleNumber).toBe(1);
  expect(result.cards[0]!.teams).toHaveLength(2);
  expect(result.cards[1]!.startingHoleNumber).toBe(17);
  expect(result.cards[1]!.teams).toHaveLength(3);
  expect(result.cards[1]!.gapBehind).toBe(16);

  const soloTeams = result.cards.flatMap((c) => c.teams).filter((t) => t.members.length === 1);
  expect(soloTeams).toHaveLength(1);
  expect(soloTeams[0]!.soloRule).toBe('mulligan');

  const summary = formatLeagueDrawSummary('Cedar Creek', result, '9/9 paid ($45 pot)', [4, 12]);
  expect(summary).toContain('HyzerCaddy Doubles Draw — Cedar Creek');
  expect(summary).toContain('CTP Holes: Hole 4, Hole 12');
  expect(summary).toContain('Hole 17 (3 teams · 16-hole gap behind):');
  expect(summary).toContain('[Solo: 1 mulligan / hole]');
  expect(summary).toContain('9/9 paid ($45 pot)');
});

test('records and retains individual CTP reports on designated holes across shotgun starts', () => {
  let id = 0;
  let round = createRoundFromCourse({
    course: sampleCourse,
    names: ['Alex', 'Taylor', 'Sam', 'Jordan'],
    format: 'doubles',
    teams: [{ members: ['Alex', 'Taylor'] }, { members: ['Sam', 'Jordan'] }],
    mode: 'fixed',
    startingHole: 2,
    ctpHoleIndices: [1], // Hole 2 is CTP
    newId: () => String(++id),
  });

  // Non-CTP hole rejects CTP claim.
  expect(() => recordCtpClaim(round, 0, 'Alex', () => String(++id))).toThrow(/not marked as a CTP/i);

  // Two individual claims on Hole 2 are both retained in chronological order.
  round = recordCtpClaim(round, 1, 'Alex', () => String(++id), new Date('2026-12-04T12:00:00.000Z'));
  round = recordCtpClaim(round, 1, 'Jordan', () => String(++id), new Date('2026-12-04T12:05:00.000Z'));
  expect(round.ctpReports).toHaveLength(2);
  expect(round.ctpReports.map((r) => r.playerName)).toEqual(['Alex', 'Jordan']);
  expect(decodeRound(JSON.stringify(round)).ctpReports).toHaveLength(2);

  const collected = collectCtpReportsForCourse(sampleCourse.id, [round]);
  expect(collected[1]?.map((r) => r.playerName)).toEqual(['Alex', 'Jordan']);

  // Persisted league event state parses safely.
  const parsed = parseLeagueEventState(
    JSON.stringify({
      courseId: sampleCourse.id,
      ctpHoleIndices: [1],
      attendees: [{ id: 'a1', name: 'Alex', paid: true }],
      buyInText: '5',
      roundMode: 'random',
      drawResult: null,
      confirmedCtpWinners: { '1': 'Jordan' },
    }),
    sampleCourse.id,
  );
  expect(parsed.ctpHoleIndices).toEqual([1]);
  expect(parsed.confirmedCtpWinners['1']).toBe('Jordan');
});

test('saves reusable league templates separate from event overrides and archives completed events', () => {
  let id = 0;
  const nextId = () => `tpl-${++id}`;

  const tpl = createLeagueTemplate(
    {
      name: 'Thursday Doubles',
      format: 'doubles',
      courseId: sampleCourse.id,
      priorityHoleIndices: [0, 2],
      ctpHoleIndices: [1],
      buyInText: '5',
      roundMode: 'random',
    },
    nextId,
  );
  const templates = upsertLeagueTemplate([], tpl);
  expect(parseLeagueTemplates(JSON.stringify(templates))).toHaveLength(1);

  // Loading template into tonight's event does not mutate the template when event changes.
  const baseEvent = createEmptyLeagueEvent(sampleCourse.id);
  const event = applyTemplateToLeagueEvent(tpl, baseEvent);
  event.buyInText = '10';
  event.attendees = [
    { id: 'a1', name: 'Alex', paid: true },
    { id: 'a2', name: 'Taylor', paid: true },
    { id: 'a3', name: 'Sam', paid: false },
    { id: 'a4', name: 'Jordan', paid: true },
  ];
  event.drawResult = runMasterShotgunDraw({
    roster: event.attendees.map((a) => a.name),
    priorityHoleIndices: [0, 2],
    holeCount: sampleCourse.holes.length,
    rng: () => 0.1,
  });
  event.confirmedCtpWinners = { '1': 'Taylor' };

  expect(tpl.buyInText).toBe('5');

  const archived = buildLeagueEventArchiveRecord({
    title: 'Thursday Doubles',
    course: sampleCourse,
    event,
    newId: nextId,
    now: new Date('2026-12-07T18:00:00.000Z'),
  });
  expect(archived.paidCount).toBe(3);
  expect(archived.totalPot).toBe(30);
  expect(archived.ctpWinners).toEqual([{ holeNumber: 2, winnerName: 'Taylor' }]);
  expect(parseLeagueEventArchive(JSON.stringify([archived]))).toHaveLength(1);

  // Player summary omits private buy-in/pot details; Director summary includes them.
  const playerSummary = formatArchivedEventSummary(archived, false);
  expect(playerSummary).toContain('Hole 2: Taylor');
  expect(playerSummary).not.toContain('$30');

  const directorSummary = formatArchivedEventSummary(archived, true);
  expect(directorSummary).toContain('$30 pot');
});

test('A/B skill pool draw pairs A players with B players while keeping odd solo selection random', () => {
  const poolA = ['A1', 'A2', 'A3'];
  const poolB = ['B1', 'B2', 'B3'];

  const evenDraw = runMasterShotgunDraw({
    roster: [...poolA, ...poolB],
    poolA,
    poolB,
    priorityHoleIndices: [0, 2],
    holeCount: sampleCourse.holes.length,
    rng: () => 0.4,
  });
  const teams = evenDraw.cards.flatMap((c) => c.teams);
  expect(teams).toHaveLength(3);
  for (const team of teams) {
    expect(team.members).toHaveLength(2);
    const hasA = team.members.some((m) => poolA.includes(m));
    const hasB = team.members.some((m) => poolB.includes(m));
    expect(hasA && hasB).toBe(true);
  }

  // With odd total (5 players: 3 A + 2 B), rng=0 picks an A player as solo, rng=0.99 picks a B player.
  const soloFromA = runMasterShotgunDraw({
    roster: ['A1', 'A2', 'A3', 'B1', 'B2'],
    poolA: ['A1', 'A2', 'A3'],
    poolB: ['B1', 'B2'],
    priorityHoleIndices: [0],
    holeCount: sampleCourse.holes.length,
    rng: () => 0,
  })
    .cards.flatMap((c) => c.teams)
    .find((t) => t.members.length === 1);
  expect(['A1', 'A2', 'A3']).toContain(soloFromA?.members[0]);

  const soloFromB = runMasterShotgunDraw({
    roster: ['A1', 'A2', 'A3', 'B1', 'B2'],
    poolA: ['A1', 'A2', 'A3'],
    poolB: ['B1', 'B2'],
    priorityHoleIndices: [0],
    holeCount: sampleCourse.holes.length,
    rng: () => 0.99,
  })
    .cards.flatMap((c) => c.teams)
    .find((t) => t.members.length === 1);
  expect(['B1', 'B2']).toContain(soloFromB?.members[0]);
});
