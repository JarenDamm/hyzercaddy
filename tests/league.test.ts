import {
  computeBackwardGaps,
  defaultPriorityHoles,
  distributeTeamsToStartingHoles,
  formatLeagueDrawSummary,
  runMasterShotgunDraw,
} from '../src/league';
import type { DoublesTeamInput } from '../src/round';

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

  const summary = formatLeagueDrawSummary('Cedar Creek', result, '9/9 paid ($45 pot)');
  expect(summary).toContain('HyzerCaddy Doubles Draw — Cedar Creek');
  expect(summary).toContain('Hole 17 (3 teams · 16-hole gap behind):');
  expect(summary).toContain('[Solo: 1 mulligan / hole]');
  expect(summary).toContain('9/9 paid ($45 pot)');
});
