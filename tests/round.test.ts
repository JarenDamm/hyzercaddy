import { createRound, decodeRound, moveToHole, parseStrokes, setScore, totals } from '../src/round';

let id = 0;
const fresh = () => createRound([' Alex ', 'Alex'], () => String(++id));

test.each(['', '0', '-1', '1.5', '1e2', 'Infinity', '9007199254740992'])('rejects invalid strokes %s', (input) => {
  expect(() => parseStrokes(input)).toThrow();
});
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
  original.holes[0]!.tee.label = 'Changed';
  expect(fresh().holes[0]!.tee.label).toBe('Short');
});
test('validates names, hole bounds, and saved snapshots', () => {
  expect(() => createRound([' '], () => 'id')).toThrow();
  const round = fresh();
  expect(() => moveToHole(round, 3)).toThrow();
  expect(decodeRound(JSON.stringify(round))).toEqual(round);
  expect(() => decodeRound(JSON.stringify({ ...round, schemaVersion: 2 }))).toThrow();
  round.holes[0]!.scores[round.players[0]!.id] = 0;
  expect(() => decodeRound(JSON.stringify(round))).toThrow();
});
