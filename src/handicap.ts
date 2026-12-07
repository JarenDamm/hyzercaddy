import { totals, type Round } from './round.ts';

export type HandicapSettings = {
  factorPct: number; // e.g. 80 = 80% of average relative to par
  maxRounds: number; // rolling window of most recent finished singles rounds (e.g. 5)
  establishedMinRounds: number; // rounds required to be "Established" vs "Est." (e.g. 3)
  courseOnly: boolean; // true = only count rounds on the selected league course
  allowNegative: boolean; // true = scratch/under-par players carry negative (plus) handicaps
};

export type PlayerHandicapSummary = {
  playerName: string;
  roundsUsed: number;
  averageRelative: number | null;
  handicap: number;
  established: boolean;
  isOverride: boolean;
  recentRelatives: number[];
};

export const DEFAULT_HANDICAP_SETTINGS: HandicapSettings = {
  factorPct: 80,
  maxRounds: 5,
  establishedMinRounds: 3,
  courseOnly: false,
  allowNegative: true,
};

function round1(value: number): number {
  const r = Math.round(value * 10) / 10;
  return Object.is(r, -0) ? 0 : r;
}

export function formatHandicap(value: number): string {
  const r = round1(value);
  if (r === 0) return '0';
  const body = Number.isInteger(r) ? String(Math.abs(r)) : Math.abs(r).toFixed(1);
  return r > 0 ? `+${body}` : `-${body}`;
}

export function formatNetScore(netScore: number): string {
  const r = round1(netScore);
  return Number.isInteger(r) ? String(r) : r.toFixed(1);
}

export function computeNetScore(grossScore: number, handicap: number): number {
  return round1(grossScore - handicap);
}

export function sanitizeHandicapSettings(
  raw: Partial<HandicapSettings> | undefined,
): HandicapSettings {
  const factorPct =
    typeof raw?.factorPct === 'number' &&
    Number.isFinite(raw.factorPct) &&
    raw.factorPct >= 10 &&
    raw.factorPct <= 100
      ? Math.round(raw.factorPct)
      : DEFAULT_HANDICAP_SETTINGS.factorPct;

  const maxRounds =
    typeof raw?.maxRounds === 'number' &&
    Number.isInteger(raw.maxRounds) &&
    raw.maxRounds >= 1 &&
    raw.maxRounds <= 30
      ? raw.maxRounds
      : DEFAULT_HANDICAP_SETTINGS.maxRounds;

  const establishedMinRounds =
    typeof raw?.establishedMinRounds === 'number' &&
    Number.isInteger(raw.establishedMinRounds) &&
    raw.establishedMinRounds >= 1 &&
    raw.establishedMinRounds <= 10
      ? raw.establishedMinRounds
      : DEFAULT_HANDICAP_SETTINGS.establishedMinRounds;

  return {
    factorPct,
    maxRounds,
    establishedMinRounds,
    courseOnly: typeof raw?.courseOnly === 'boolean' ? raw.courseOnly : DEFAULT_HANDICAP_SETTINGS.courseOnly,
    allowNegative:
      typeof raw?.allowNegative === 'boolean'
        ? raw.allowNegative
        : DEFAULT_HANDICAP_SETTINGS.allowNegative,
  };
}

export function sanitizeHandicapOverrides(
  raw: unknown,
): Record<string, number> {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return {};
  const result: Record<string, number> = {};
  for (const [key, val] of Object.entries(raw as Record<string, unknown>)) {
    const cleanedKey = key.trim().toLowerCase();
    if (!cleanedKey) continue;
    if (typeof val === 'number' && Number.isFinite(val) && val >= -30 && val <= 60) {
      result[cleanedKey] = round1(val);
    }
  }
  return result;
}

// Computes player handicaps from finished singles rounds plus optional manual overrides.
// Rounds are ordered newest-first; only the player's latest `settings.maxRounds` count.
export function computePlayerHandicaps(
  rounds: readonly Round[],
  settings: HandicapSettings,
  options?: {
    courseId?: string | null;
    overrides?: Record<string, number>;
    extraNames?: readonly string[];
  },
): PlayerHandicapSummary[] {
  const overrides = options?.overrides ?? {};
  const courseId = options?.courseId ?? null;

  const byPlayer = new Map<
    string,
    {
      playerName: string;
      samples: { relative: number; atMs: number }[];
    }
  >();

  for (const round of rounds) {
    if (round.status !== 'finished' || round.format !== 'singles') continue;
    if (settings.courseOnly && courseId && round.course.id !== courseId) continue;

    const atMs = Date.parse(round.finishedAt ?? round.createdAt) || 0;
    for (const player of round.players) {
      const trimmed = player.name.trim();
      if (!trimmed) continue;
      const t = totals(round, player.id);
      if (t.played === 0) continue;

      const key = trimmed.toLowerCase();
      const bucket = byPlayer.get(key) ?? { playerName: trimmed, samples: [] };
      bucket.samples.push({ relative: t.relative, atMs });
      byPlayer.set(key, bucket);
    }
  }

  // Ensure override players and extraNames appear in the handicap sheet even with 0 local rounds.
  const ensureName = (rawName: string) => {
    const trimmed = rawName.trim();
    if (!trimmed) return;
    const key = trimmed.toLowerCase();
    if (!byPlayer.has(key)) {
      byPlayer.set(key, { playerName: trimmed, samples: [] });
    }
  };
  for (const name of options?.extraNames ?? []) {
    ensureName(name);
  }
  for (const overrideKey of Object.keys(overrides)) {
    if (!byPlayer.has(overrideKey)) {
      const titled = overrideKey
        .split(' ')
        .map((w) => (w ? w[0]!.toUpperCase() + w.slice(1) : ''))
        .join(' ');
      byPlayer.set(overrideKey, { playerName: titled, samples: [] });
    }
  }

  const summaries: PlayerHandicapSummary[] = [];
  for (const [key, acc] of byPlayer.entries()) {
    const sorted = [...acc.samples].sort((a, b) => b.atMs - a.atMs);
    const windowSamples = sorted.slice(0, settings.maxRounds);
    const roundsUsed = windowSamples.length;
    const recentRelatives = windowSamples.map((s) => s.relative);
    const averageRelative =
      roundsUsed > 0
        ? round1(recentRelatives.reduce((sum, r) => sum + r, 0) / roundsUsed)
        : null;

    const hasOverride = Object.hasOwn(overrides, key);
    let handicap = 0;
    if (hasOverride) {
      handicap = round1(overrides[key]!);
    } else if (averageRelative !== null) {
      const rawHcp = round1(averageRelative * (settings.factorPct / 100));
      handicap = settings.allowNegative ? rawHcp : Math.max(0, rawHcp);
    }

    summaries.push({
      playerName: acc.playerName,
      roundsUsed,
      averageRelative,
      handicap,
      established: hasOverride || roundsUsed >= settings.establishedMinRounds,
      isOverride: hasOverride,
      recentRelatives,
    });
  }

  return summaries.sort(
    (a, b) => a.handicap - b.handicap || a.playerName.localeCompare(b.playerName),
  );
}

export function lookupPlayerHandicap(
  summaries: readonly PlayerHandicapSummary[],
  playerName: string,
): PlayerHandicapSummary | null {
  const key = playerName.trim().toLowerCase();
  if (!key) return null;
  return summaries.find((s) => s.playerName.trim().toLowerCase() === key) ?? null;
}
