export type ScorecardSectionId =
  | 'target'
  | 'scores'
  | 'sideGames'
  | 'caddyBook'
  | 'holeRules';

export type CollapsibleSectionVisibility = 'show' | 'collapsed' | 'hide';
export type SimpleSectionVisibility = 'show' | 'hide';

export type ScorecardLayoutPresetId = 'scoreFirst' | 'scoresTop' | 'minimal' | 'caddyFirst';

export type ScorecardLayoutPrefs = {
  order: ScorecardSectionId[];
  compactTarget: boolean;
  showTeeOrder: boolean;
  sideGames: SimpleSectionVisibility;
  caddyBook: CollapsibleSectionVisibility;
  holeRules: CollapsibleSectionVisibility;
};

export const ALL_SCORECARD_SECTIONS: readonly ScorecardSectionId[] = [
  'target',
  'scores',
  'sideGames',
  'caddyBook',
  'holeRules',
] as const;

export const SCORECARD_SECTION_META: Record<
  ScorecardSectionId,
  { label: string; description: string }
> = {
  target: {
    label: 'Hole Target',
    description: 'Tee → Basket, Par, distance, elevation & randomizer controls',
  },
  scores: {
    label: 'Scorecard',
    description: 'Player score steppers, Quick Par, Stats & Full grid',
  },
  sideGames: {
    label: 'Side Games',
    description: 'Live Skins & Match Play standings banner when active',
  },
  caddyBook: {
    label: 'My Caddy Book',
    description: 'Personal disc picks, shot notes & hole history stats',
  },
  holeRules: {
    label: 'Hole Rules & OB',
    description: 'OB definitions, mandos, play procedures & hole notes',
  },
};

export const SCORECARD_LAYOUT_PRESETS: readonly {
  id: ScorecardLayoutPresetId;
  label: string;
  summary: string;
  prefs: ScorecardLayoutPrefs;
}[] = [
  {
    id: 'scoreFirst',
    label: 'Score First',
    summary: 'Hole Target then Scores right at the top; Caddy Book & Rules below.',
    prefs: {
      order: ['target', 'scores', 'sideGames', 'caddyBook', 'holeRules'],
      compactTarget: false,
      showTeeOrder: true,
      sideGames: 'show',
      caddyBook: 'show',
      holeRules: 'show',
    },
  },
  {
    id: 'scoresTop',
    label: 'Scores at Top',
    summary: 'Scores first at the very top with compact Hole Target & collapsible details below.',
    prefs: {
      order: ['scores', 'target', 'sideGames', 'caddyBook', 'holeRules'],
      compactTarget: true,
      showTeeOrder: true,
      sideGames: 'show',
      caddyBook: 'collapsed',
      holeRules: 'collapsed',
    },
  },
  {
    id: 'minimal',
    label: 'Minimal',
    summary: 'Compact Hole Target + clean Scores only; Caddy Book & Rules tucked away.',
    prefs: {
      order: ['target', 'scores', 'sideGames', 'caddyBook', 'holeRules'],
      compactTarget: true,
      showTeeOrder: false,
      sideGames: 'show',
      caddyBook: 'collapsed',
      holeRules: 'collapsed',
    },
  },
  {
    id: 'caddyFirst',
    label: 'Caddy First',
    summary: 'Hole Target, OB Rules & My Caddy Book above Scores for pre-shot planning.',
    prefs: {
      order: ['target', 'holeRules', 'caddyBook', 'sideGames', 'scores'],
      compactTarget: false,
      showTeeOrder: true,
      sideGames: 'show',
      caddyBook: 'show',
      holeRules: 'show',
    },
  },
] as const;

export function createDefaultScorecardLayoutPrefs(): ScorecardLayoutPrefs {
  const base = SCORECARD_LAYOUT_PRESETS[0]!.prefs;
  return { ...base, order: [...base.order] };
}

export function applyScorecardPreset(presetId: ScorecardLayoutPresetId): ScorecardLayoutPrefs {
  const found = SCORECARD_LAYOUT_PRESETS.find((p) => p.id === presetId);
  const prefs = found ? found.prefs : SCORECARD_LAYOUT_PRESETS[0]!.prefs;
  return { ...prefs, order: [...prefs.order] };
}

export function detectScorecardPreset(
  prefs: ScorecardLayoutPrefs,
): ScorecardLayoutPresetId | null {
  for (const preset of SCORECARD_LAYOUT_PRESETS) {
    const p = preset.prefs;
    if (
      prefs.compactTarget === p.compactTarget &&
      prefs.showTeeOrder === p.showTeeOrder &&
      prefs.sideGames === p.sideGames &&
      prefs.caddyBook === p.caddyBook &&
      prefs.holeRules === p.holeRules &&
      prefs.order.length === p.order.length &&
      prefs.order.every((section, idx) => section === p.order[idx])
    ) {
      return preset.id;
    }
  }
  return null;
}

export function moveScorecardSection(
  prefs: ScorecardLayoutPrefs,
  sectionId: ScorecardSectionId,
  direction: -1 | 1,
): ScorecardLayoutPrefs {
  const index = prefs.order.indexOf(sectionId);
  if (index < 0) return prefs;
  const targetIndex = index + direction;
  if (targetIndex < 0 || targetIndex >= prefs.order.length) return prefs;
  const nextOrder = [...prefs.order];
  const [moved] = nextOrder.splice(index, 1);
  nextOrder.splice(targetIndex, 0, moved!);
  return { ...prefs, order: nextOrder };
}

function isSectionId(value: unknown): value is ScorecardSectionId {
  return (
    value === 'target' ||
    value === 'scores' ||
    value === 'sideGames' ||
    value === 'caddyBook' ||
    value === 'holeRules'
  );
}

function parseCollapsible(
  value: unknown,
  fallback: CollapsibleSectionVisibility,
): CollapsibleSectionVisibility {
  return value === 'show' || value === 'collapsed' || value === 'hide' ? value : fallback;
}

function parseSimple(value: unknown, fallback: SimpleSectionVisibility): SimpleSectionVisibility {
  return value === 'show' || value === 'hide' ? value : fallback;
}

export function parseScorecardLayoutPrefs(raw: string | null): ScorecardLayoutPrefs {
  const fallback = createDefaultScorecardLayoutPrefs();
  if (!raw) return fallback;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return fallback;
    }
    const obj = parsed as Record<string, unknown>;
    const seen = new Set<ScorecardSectionId>();
    const order: ScorecardSectionId[] = [];
    if (Array.isArray(obj.order)) {
      for (const item of obj.order) {
        if (isSectionId(item) && !seen.has(item)) {
          seen.add(item);
          order.push(item);
        }
      }
    }
    for (const section of ALL_SCORECARD_SECTIONS) {
      if (!seen.has(section)) {
        order.push(section);
      }
    }
    return {
      order,
      compactTarget:
        typeof obj.compactTarget === 'boolean' ? obj.compactTarget : fallback.compactTarget,
      showTeeOrder:
        typeof obj.showTeeOrder === 'boolean' ? obj.showTeeOrder : fallback.showTeeOrder,
      sideGames: parseSimple(obj.sideGames, fallback.sideGames),
      caddyBook: parseCollapsible(obj.caddyBook, fallback.caddyBook),
      holeRules: parseCollapsible(obj.holeRules, fallback.holeRules),
    };
  } catch {
    return fallback;
  }
}

export function formatScorecardLayoutSummary(prefs: ScorecardLayoutPrefs): string {
  const presetId = detectScorecardPreset(prefs);
  const preset = presetId
    ? SCORECARD_LAYOUT_PRESETS.find((item) => item.id === presetId)
    : null;
  if (preset) {
    return `${preset.label} · ${preset.summary}`;
  }
  const topLabel = SCORECARD_SECTION_META[prefs.order[0] ?? 'target'].label;
  const hiddenCount =
    (prefs.caddyBook === 'hide' ? 1 : 0) +
    (prefs.holeRules === 'hide' ? 1 : 0) +
    (prefs.sideGames === 'hide' ? 1 : 0) +
    (!prefs.showTeeOrder ? 1 : 0);
  return `Custom · ${topLabel} first${hiddenCount > 0 ? ` · ${hiddenCount} hidden` : ''}`;
}
