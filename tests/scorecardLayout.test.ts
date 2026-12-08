import {
  ALL_SCORECARD_SECTIONS,
  applyScorecardPreset,
  createDefaultScorecardLayoutPrefs,
  detectScorecardPreset,
  formatScorecardLayoutSummary,
  moveScorecardSection,
  parseScorecardLayoutPrefs,
} from '../src/scorecardLayout';

test('presets apply expected order and visibility and detect back cleanly', () => {
  const def = createDefaultScorecardLayoutPrefs();
  expect(def.order).toEqual(['target', 'scores', 'sideGames', 'caddyBook', 'holeRules']);
  expect(detectScorecardPreset(def)).toBe('scoreFirst');

  const scoresTop = applyScorecardPreset('scoresTop');
  expect(scoresTop.order[0]).toBe('scores');
  expect(scoresTop.compactTarget).toBe(true);
  expect(scoresTop.caddyBook).toBe('collapsed');
  expect(scoresTop.holeRules).toBe('collapsed');
  expect(detectScorecardPreset(scoresTop)).toBe('scoresTop');

  const minimal = applyScorecardPreset('minimal');
  expect(minimal.showTeeOrder).toBe(false);
  expect(minimal.compactTarget).toBe(true);
  expect(detectScorecardPreset(minimal)).toBe('minimal');

  const caddyFirst = applyScorecardPreset('caddyFirst');
  expect(caddyFirst.order).toEqual(['target', 'holeRules', 'caddyBook', 'sideGames', 'scores']);
  expect(detectScorecardPreset(caddyFirst)).toBe('caddyFirst');
});

test('moveScorecardSection reorders safely and marks layout as custom', () => {
  const base = createDefaultScorecardLayoutPrefs();
  // Moving first item up is a no-op.
  expect(moveScorecardSection(base, 'target', -1)).toBe(base);
  // Moving last item down is a no-op.
  expect(moveScorecardSection(base, 'holeRules', 1)).toBe(base);

  const moved = moveScorecardSection(base, 'scores', -1);
  expect(moved.order[0]).toBe('scores');
  expect(moved.order[1]).toBe('target');
  expect(detectScorecardPreset(moved)).toBeNull();
  expect(formatScorecardLayoutSummary({ ...moved, caddyBook: 'hide' })).toContain(
    'Custom · Scorecard first · 1 hidden',
  );
});

test('parseScorecardLayoutPrefs recovers from malformed, partial, or duplicate stored data', () => {
  expect(parseScorecardLayoutPrefs(null)).toEqual(createDefaultScorecardLayoutPrefs());
  expect(parseScorecardLayoutPrefs('{bad json')).toEqual(createDefaultScorecardLayoutPrefs());

  const parsed = parseScorecardLayoutPrefs(
    JSON.stringify({
      order: ['scores', 'scores', 'bogus', 'caddyBook'],
      compactTarget: true,
      showTeeOrder: false,
      sideGames: 'hide',
      caddyBook: 'collapsed',
      holeRules: 'invalid',
    }),
  );
  expect(parsed.order).toEqual(['scores', 'caddyBook', 'target', 'sideGames', 'holeRules']);
  expect(new Set(parsed.order)).toEqual(new Set(ALL_SCORECARD_SECTIONS));
  expect(parsed.compactTarget).toBe(true);
  expect(parsed.showTeeOrder).toBe(false);
  expect(parsed.sideGames).toBe('hide');
  expect(parsed.caddyBook).toBe('collapsed');
  expect(parsed.holeRules).toBe('show');
});
