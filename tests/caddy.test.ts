import {
  caddyTargetKey,
  computeCourseScoringSummary,
  computeHoleScoringStats,
  computePlayerLifetimeStats,
  countCaddyHolesForCourse,
  formatAvgRelative,
  formatFlightNumbers,
  parseCaddyBook,
  parseFlightNumber,
  parsePlayerProfile,
  removeDiscFromCaddyBook,
  resolveCaddyEntry,
  upsertCaddyEntry,
  type CaddyBook,
} from '../src/caddy';
import {
  createRound,
  createRoundFromCourse,
  finishRound,
  sampleCourse,
  setHoleManualSelection,
  setScore,
} from '../src/round';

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

test('computes per-combo and per-hole scoring stats plus course easiest/hardest holes', () => {
  let id = 0;
  const newId = () => `r-${++id}`;
  const h1 = sampleCourse.holes[0]!;
  const shortTee = h1.tees[0]!;
  const longTee = h1.tees[1]!;
  const shortBasket = h1.baskets[0]!;
  const longBasket = h1.baskets[1]!;

  // Round 1 (Short -> Short on Hole 1: birdie 2 on Par 3; Hole 2: bogey 5 on Par 4)
  let r1 = createRound(['Jaren'], newId, new Date('2026-12-01T10:00:00.000Z'));
  r1 = setScore(r1, 0, r1.players[0]!.id, 2);
  r1 = setScore(r1, 1, r1.players[0]!.id, 5);
  r1 = setScore(r1, 2, r1.players[0]!.id, 3);
  const f1 = finishRound(r1, new Date('2026-12-01T11:00:00.000Z'));

  // Round 2 (Long -> Long on Hole 1: par 4 on Par 4; Hole 2: bogey 5 on Par 4; Hole 3: birdie 2)
  let r2 = createRound(['Jaren'], newId, new Date('2026-12-05T10:00:00.000Z'));
  r2 = setHoleManualSelection(r2, 0, longTee.id, longBasket.id);
  r2 = setScore(r2, 0, r2.players[0]!.id, 4);
  r2 = setScore(r2, 1, r2.players[0]!.id, 5);
  r2 = setScore(r2, 2, r2.players[0]!.id, 2);
  const f2 = finishRound(r2, new Date('2026-12-05T11:00:00.000Z'));

  // Doubles round should not skew personal singles hole averages.
  let d1 = createRoundFromCourse({
    course: sampleCourse,
    names: ['Jaren', 'Alex'],
    format: 'doubles',
    teams: [{ members: ['Jaren', 'Alex'] }],
    mode: 'fixed',
    newId,
  });
  d1 = setScore(d1, 0, d1.players[0]!.id, 1);
  const fd1 = finishRound(d1);

  // Exact combo Short -> Short on Hole 1
  const shortStats = computeHoleScoringStats([f1, f2, fd1], 'Jaren', {
    courseId: sampleCourse.id,
    holeId: h1.id,
    holeNumber: 1,
    teeId: shortTee.id,
    basketId: shortBasket.id,
  });
  expect(shortStats).toMatchObject({
    scope: 'combo',
    plays: 1,
    averageStrokes: 2,
    averageRelative: -1,
    bestStrokes: 2,
    birdieOrBetterPct: 100,
  });

  // Unplayed combo Short -> Long falls back to Hole overall (both Round 1 and Round 2)
  const fallbackStats = computeHoleScoringStats([f1, f2, fd1], 'Jaren', {
    courseId: sampleCourse.id,
    holeId: h1.id,
    holeNumber: 1,
    teeId: shortTee.id,
    basketId: longBasket.id,
  });
  expect(fallbackStats).toMatchObject({
    scope: 'hole',
    plays: 2,
    averageStrokes: 3,
    averageRelative: -0.5,
    bestStrokes: 2,
    birdieOrBetterPct: 50,
  });
  expect(fallbackStats?.recentScores.map((s) => s.strokes)).toEqual([4, 2]);

  // Course summary picks easiest (Hole 1 at -0.5) and toughest (Hole 2 at +1.0)
  const summary = computeCourseScoringSummary([f1, f2, fd1], 'Jaren', sampleCourse.id);
  expect(summary).toMatchObject({
    roundsPlayed: 2,
    averageRelative: 0,
    bestRelative: 0,
  });
  expect(summary?.easiestHole).toMatchObject({ holeNumber: 1, avgRelative: -0.5 });
  expect(summary?.hardestHole).toMatchObject({ holeNumber: 2, avgRelative: 1 });

  expect(formatAvgRelative(0)).toBe('E');
  expect(formatAvgRelative(-0.46)).toBe('-0.5');
  expect(formatAvgRelative(0.74)).toBe('+0.7');
});
