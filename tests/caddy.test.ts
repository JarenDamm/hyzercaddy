import {
  caddyTargetKey,
  computePlayerLifetimeStats,
  countCaddyHolesForCourse,
  formatFlightNumbers,
  parseCaddyBook,
  parseFlightNumber,
  parsePlayerProfile,
  removeDiscFromCaddyBook,
  resolveCaddyEntry,
  upsertCaddyEntry,
  type CaddyBook,
} from '../src/caddy';
import { createRound, finishRound, sampleCourse, setScore } from '../src/round';

test('parses and formats disc flight numbers including half-steps', () => {
  expect(parseFlightNumber('12')).toBe(12);
  expect(parseFlightNumber('-1.5')).toBe(-1.5);
  expect(parseFlightNumber('')).toBeNull();
  expect(parseFlightNumber('abc')).toBeNull();

  expect(formatFlightNumbers({ speed: 12, glide: 5, turn: -1, fade: 3 })).toBe('12 | 5 | -1 | 3');
  expect(formatFlightNumbers({ speed: 4, glide: 3, turn: 0, fade: 3 })).toBe('4 | 3 | 0 | 3');
  expect(formatFlightNumbers({ speed: null, glide: null, turn: null, fade: null })).toBe('');
});

test('resolves per-combo caddy notes with hole-default fallback and prunes removed discs', () => {
  const hole = sampleCourse.holes[0]!;
  const shortTee = hole.tees[0]!;
  const longTee = hole.tees[1]!;
  const shortBasket = hole.baskets[0]!;
  const longBasket = hole.baskets[1]!;

  let book: CaddyBook = {};
  // Save a hole default fallback AND a specific Long -> Long combo plan.
  book = upsertCaddyEntry(book, sampleCourse.id, hole.id, 'default', ['d-zone'], 'Keep it low.');
  book = upsertCaddyEntry(
    book,
    sampleCourse.id,
    hole.id,
    caddyTargetKey(longTee.id, longBasket.id),
    ['d-destroyer'],
    'Hyzer flip over the pine.',
  );

  expect(countCaddyHolesForCourse(book, sampleCourse.id)).toBe(1);

  // Exact combo match returns combo plan.
  const longResolved = resolveCaddyEntry(book, sampleCourse.id, hole.id, longTee.id, longBasket.id);
  expect(longResolved?.source).toBe('combo');
  expect(longResolved?.entry.discIds).toEqual(['d-destroyer']);
  expect(longResolved?.entry.note).toBe('Hyzer flip over the pine.');

  // Other combo falls back to hole default.
  const shortResolved = resolveCaddyEntry(book, sampleCourse.id, hole.id, shortTee.id, shortBasket.id);
  expect(shortResolved?.source).toBe('hole');
  expect(shortResolved?.entry.discIds).toEqual(['d-zone']);

  // Removing a disc cleans its ID from caddy book while preserving written shot notes.
  const cleaned = removeDiscFromCaddyBook(book, 'd-destroyer');
  const afterRemove = resolveCaddyEntry(cleaned, sampleCourse.id, hole.id, longTee.id, longBasket.id);
  expect(afterRemove?.entry.discIds).toEqual([]);
  expect(afterRemove?.entry.note).toBe('Hyzer flip over the pine.');

  // Clearing both discs and note removes the entry cleanly.
  const cleared = upsertCaddyEntry(
    cleaned,
    sampleCourse.id,
    hole.id,
    caddyTargetKey(longTee.id, longBasket.id),
    [],
    '',
  );
  expect(
    resolveCaddyEntry(cleared, sampleCourse.id, hole.id, longTee.id, longBasket.id)?.source,
  ).toBe('hole');
});

test('computes lifetime player stats and safely decodes profile and caddy book JSON', () => {
  let id = 0;
  let r1 = createRound(['Jaren', 'Taylor'], () => String(++id));
  const jarenId = r1.players[0]!.id;
  r1 = setScore(r1, 0, jarenId, 2); // Birdie on Par 3 (-1)
  r1 = setScore(r1, 1, jarenId, 4); // Par on Par 4 (E)
  r1 = setScore(r1, 2, jarenId, 1); // Ace / Eagle+ on Par 3 (-2) -> total -3
  const f1 = finishRound(r1);

  const stats = computePlayerLifetimeStats([f1], 'jaren');
  expect(stats).toEqual({
    roundsPlayed: 1,
    birdies: 1,
    eaglesOrBetter: 1,
    aces: 1,
    bestRelative: -3,
  });

  const decodedProfile = parsePlayerProfile(
    JSON.stringify({
      displayName: 'Jaren',
      bag: [
        {
          id: 'd1',
          name: 'Destroyer',
          brand: 'Innova Star',
          category: 'distance',
          speed: 12,
          glide: 5,
          turn: -1,
          fade: 3,
          color: '#2BB673',
        },
      ],
    }),
  );
  expect(decodedProfile.displayName).toBe('Jaren');
  expect(decodedProfile.bag).toHaveLength(1);
  expect(parsePlayerProfile('invalid')).toEqual({ displayName: '', bag: [] });
  expect(parseCaddyBook('invalid')).toEqual({});
});
