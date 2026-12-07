import {
  computeNetScore,
  DEFAULT_HANDICAP_SETTINGS,
  sanitizeHandicapOverrides,
  sanitizeHandicapSettings,
  type HandicapSettings,
} from './handicap.ts';
import type { LiveLeagueEventSnapshot } from './liveLeague';

export type SeasonWeekFormat = 'doubles' | 'singles' | 'bag-tags';

export type SeasonPointRules = {
  attendancePoints: number;
  placementPoints: number[]; // Index 0 = 1st place, 1 = 2nd, etc.
  ctpBonusPoints: number;
  aceBonusPoints: number;
  bestNWeeks: number | null; // null = all weeks count
  useHandicaps?: boolean; // true = rank weekly scores by Net (gross - handicap)
};

export type SeasonWeekEntry = {
  playerName: string;
  score: number | null; // lower is better (raw strokes or relative par); null = attendance only
  handicap?: number | null; // applied strokes handicap when useHandicaps is enabled
  ctpWins: number;
  aces: number;
  bonusPoints?: number;
};

export type SeasonWeekRecord = {
  id: string;
  weekNumber: number;
  label: string;
  dateIso: string;
  courseName: string;
  format: SeasonWeekFormat;
  entries: SeasonWeekEntry[];
};

export type LeagueSeason = {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  rules: SeasonPointRules;
  weeks: SeasonWeekRecord[];
};

export type SeasonLeagueState = {
  seasons: LeagueSeason[];
  activeSeasonId: string | null;
  handicapSettings?: HandicapSettings;
  handicapOverrides?: Record<string, number>;
};

export type ScoredWeekEntry = {
  playerName: string;
  score: number | null;
  handicap: number | null;
  netScore: number | null;
  rank: number | null;
  tied: boolean;
  attendancePoints: number;
  placementPoints: number;
  ctpPoints: number;
  acePoints: number;
  bonusPoints: number;
  totalPoints: number;
  ctpWins: number;
  aces: number;
};

export type SeasonStandingRow = {
  rank: number;
  tied: boolean;
  playerName: string;
  weeksPlayed: number;
  countedWeeks: number;
  droppedWeeks: number;
  countedPoints: number;
  totalPoints: number;
  wins: number;
  podiums: number;
  ctpWins: number;
  aces: number;
  averagePoints: number;
  weeklyPoints: { weekId: string; weekNumber: number; points: number; counted: boolean }[];
};

export const DEFAULT_SEASON_POINT_RULES: SeasonPointRules = {
  attendancePoints: 2,
  placementPoints: [10, 7, 5, 3, 2, 1],
  ctpBonusPoints: 1,
  aceBonusPoints: 3,
  bestNWeeks: null,
  useHandicaps: false,
};

function roundPts(value: number): number {
  return Math.round(value * 10) / 10;
}

export function formatPoints(points: number): string {
  const rounded = roundPts(points);
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

export function createEmptySeasonLeagueState(): SeasonLeagueState {
  return {
    seasons: [],
    activeSeasonId: null,
    handicapSettings: { ...DEFAULT_HANDICAP_SETTINGS },
    handicapOverrides: {},
  };
}

export function sanitizeSeasonRules(raw: Partial<SeasonPointRules> | undefined): SeasonPointRules {
  const attendancePoints =
    typeof raw?.attendancePoints === 'number' &&
    Number.isFinite(raw.attendancePoints) &&
    raw.attendancePoints >= 0
      ? roundPts(raw.attendancePoints)
      : DEFAULT_SEASON_POINT_RULES.attendancePoints;

  const placementPoints = Array.isArray(raw?.placementPoints)
    ? raw.placementPoints
        .filter((n): n is number => typeof n === 'number' && Number.isFinite(n) && n >= 0)
        .map(roundPts)
    : [...DEFAULT_SEASON_POINT_RULES.placementPoints];

  const ctpBonusPoints =
    typeof raw?.ctpBonusPoints === 'number' &&
    Number.isFinite(raw.ctpBonusPoints) &&
    raw.ctpBonusPoints >= 0
      ? roundPts(raw.ctpBonusPoints)
      : DEFAULT_SEASON_POINT_RULES.ctpBonusPoints;

  const aceBonusPoints =
    typeof raw?.aceBonusPoints === 'number' &&
    Number.isFinite(raw.aceBonusPoints) &&
    raw.aceBonusPoints >= 0
      ? roundPts(raw.aceBonusPoints)
      : DEFAULT_SEASON_POINT_RULES.aceBonusPoints;

  const bestNWeeks =
    typeof raw?.bestNWeeks === 'number' && Number.isInteger(raw.bestNWeeks) && raw.bestNWeeks > 0
      ? raw.bestNWeeks
      : null;

  return {
    attendancePoints,
    placementPoints,
    ctpBonusPoints,
    aceBonusPoints,
    bestNWeeks,
    ...(raw?.useHandicaps ? { useHandicaps: true } : {}),
  };
}

export function parsePlacementLadderText(input: string): number[] {
  return input
    .split(/[\s,]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => Number(part))
    .filter((n) => Number.isFinite(n) && n >= 0)
    .map(roundPts);
}

export function formatPlacementLadderText(points: readonly number[]): string {
  return points.map(formatPoints).join(', ');
}

export function createLeagueSeason(options: {
  name: string;
  rules?: Partial<SeasonPointRules>;
  newId: () => string;
  now?: Date;
}): LeagueSeason {
  const cleanedName = options.name.trim();
  if (!cleanedName) {
    throw new Error('Enter a name for the season (e.g. 2026 Summer League).');
  }
  const iso = (options.now ?? new Date()).toISOString();
  return {
    id: options.newId(),
    name: cleanedName,
    createdAt: iso,
    updatedAt: iso,
    rules: sanitizeSeasonRules(options.rules),
    weeks: [],
  };
}

export function addSeasonToState(
  state: SeasonLeagueState,
  season: LeagueSeason,
): SeasonLeagueState {
  return {
    ...state,
    seasons: [season, ...state.seasons],
    activeSeasonId: season.id,
  };
}

export function deleteSeasonFromState(
  state: SeasonLeagueState,
  seasonId: string,
): SeasonLeagueState {
  const remaining = state.seasons.filter((s) => s.id !== seasonId);
  return {
    ...state,
    seasons: remaining,
    activeSeasonId:
      state.activeSeasonId === seasonId ? remaining[0]?.id ?? null : state.activeSeasonId,
  };
}

export function updateSeasonHandicapSettings(
  state: SeasonLeagueState,
  patch: Partial<HandicapSettings>,
): SeasonLeagueState {
  const base = sanitizeHandicapSettings(state.handicapSettings);
  return {
    ...state,
    handicapSettings: sanitizeHandicapSettings({ ...base, ...patch }),
  };
}

export function setSeasonHandicapOverride(
  state: SeasonLeagueState,
  playerName: string,
  handicap: number | null,
): SeasonLeagueState {
  const key = playerName.trim().toLowerCase();
  if (!key) return state;
  const next = { ...(state.handicapOverrides ?? {}) };
  if (handicap === null || !Number.isFinite(handicap)) {
    delete next[key];
  } else {
    next[key] = roundPts(handicap);
  }
  return {
    ...state,
    handicapOverrides: next,
  };
}

export function updateSeasonRules(
  state: SeasonLeagueState,
  seasonId: string,
  rules: Partial<SeasonPointRules>,
  now = new Date(),
): SeasonLeagueState {
  return {
    ...state,
    seasons: state.seasons.map((season) =>
      season.id === seasonId
        ? {
            ...season,
            rules: sanitizeSeasonRules({ ...season.rules, ...rules }),
            updatedAt: now.toISOString(),
          }
        : season,
    ),
  };
}

export function recordSeasonWeek(
  state: SeasonLeagueState,
  seasonId: string,
  input: {
    label?: string;
    courseName: string;
    format: SeasonWeekFormat;
    entries: readonly SeasonWeekEntry[];
    dateIso?: string;
    newId: () => string;
    now?: Date;
  },
): SeasonLeagueState {
  const season = state.seasons.find((s) => s.id === seasonId);
  if (!season) {
    throw new Error('Select or create a season first.');
  }

  // Deduplicate players by case-insensitive name (preserving first casing, keeping best score / summed bonuses).
  const byKey = new Map<string, SeasonWeekEntry>();
  for (const raw of input.entries) {
    const trimmed = raw.playerName.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    const score = typeof raw.score === 'number' && Number.isFinite(raw.score) ? raw.score : null;
    const handicap =
      typeof raw.handicap === 'number' && Number.isFinite(raw.handicap)
        ? roundPts(raw.handicap)
        : null;
    const ctpWins = Math.max(0, Math.floor(raw.ctpWins || 0));
    const aces = Math.max(0, Math.floor(raw.aces || 0));
    const bonusPoints =
      typeof raw.bonusPoints === 'number' && Number.isFinite(raw.bonusPoints)
        ? roundPts(raw.bonusPoints)
        : 0;

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, {
        playerName: trimmed,
        score,
        ...(handicap !== null ? { handicap } : {}),
        ctpWins,
        aces,
        ...(bonusPoints !== 0 ? { bonusPoints } : {}),
      });
    } else {
      const bestScore =
        existing.score === null
          ? score
          : score === null
            ? existing.score
            : Math.min(existing.score, score);
      const nextBonus = roundPts((existing.bonusPoints ?? 0) + bonusPoints);
      const nextHcp = existing.handicap ?? handicap;
      byKey.set(key, {
        playerName: existing.playerName,
        score: bestScore,
        ...(nextHcp !== null && nextHcp !== undefined ? { handicap: nextHcp } : {}),
        ctpWins: existing.ctpWins + ctpWins,
        aces: existing.aces + aces,
        ...(nextBonus !== 0 ? { bonusPoints: nextBonus } : {}),
      });
    }
  }

  const cleanedEntries = Array.from(byKey.values());
  if (cleanedEntries.length === 0) {
    throw new Error('Add at least one player to record a league week.');
  }

  const nextWeekNumber =
    season.weeks.reduce((max, w) => Math.max(max, w.weekNumber), 0) + 1;
  const iso = input.dateIso ?? (input.now ?? new Date()).toISOString();
  const weekRecord: SeasonWeekRecord = {
    id: input.newId(),
    weekNumber: nextWeekNumber,
    label: input.label?.trim() || `Week ${nextWeekNumber} · ${input.courseName}`,
    dateIso: iso,
    courseName: input.courseName.trim() || 'League Course',
    format: input.format,
    entries: cleanedEntries,
  };

  return {
    ...state,
    seasons: state.seasons.map((s) =>
      s.id === seasonId
        ? {
            ...s,
            weeks: [...s.weeks, weekRecord],
            updatedAt: (input.now ?? new Date()).toISOString(),
          }
        : s,
    ),
  };
}

export function deleteSeasonWeek(
  state: SeasonLeagueState,
  seasonId: string,
  weekId: string,
  now = new Date(),
): SeasonLeagueState {
  return {
    ...state,
    seasons: state.seasons.map((season) =>
      season.id === seasonId
        ? {
            ...season,
            weeks: season.weeks.filter((w) => w.id !== weekId),
            updatedAt: now.toISOString(),
          }
        : season,
    ),
  };
}

// Scores a single league week under the season's point rules.
// Lower score (or Net score when useHandicaps is enabled) ranks higher;
// tied scores split (average) the occupied placement slots.
export function scoreSeasonWeek(
  entries: readonly SeasonWeekEntry[],
  rules: SeasonPointRules,
): ScoredWeekEntry[] {
  const useHandicaps = Boolean(rules.useHandicaps);
  const scored = entries.filter((e) => typeof e.score === 'number' && Number.isFinite(e.score));
  const unscored = entries.filter((e) => typeof e.score !== 'number' || !Number.isFinite(e.score));

  const effectiveScore = (e: SeasonWeekEntry): number => {
    const gross = e.score as number;
    if (!useHandicaps) return gross;
    const hcp = typeof e.handicap === 'number' && Number.isFinite(e.handicap) ? e.handicap : 0;
    return computeNetScore(gross, hcp);
  };

  const sortedScored = [...scored].sort(
    (a, b) => effectiveScore(a) - effectiveScore(b) || a.playerName.localeCompare(b.playerName),
  );

  const results: ScoredWeekEntry[] = [];
  let i = 0;
  while (i < sortedScored.length) {
    let j = i + 1;
    const baseMetric = effectiveScore(sortedScored[i]!);
    while (j < sortedScored.length && effectiveScore(sortedScored[j]!) === baseMetric) {
      j++;
    }
    const groupSize = j - i;
    const rank = i + 1;
    const tied = groupSize > 1;
    let slotSum = 0;
    for (let slot = i; slot < j; slot++) {
      slotSum += rules.placementPoints[slot] ?? 0;
    }
    const avgPlacement = roundPts(slotSum / groupSize);

    for (let k = i; k < j; k++) {
      const entry = sortedScored[k]!;
      const ctpPoints = roundPts((entry.ctpWins || 0) * rules.ctpBonusPoints);
      const acePoints = roundPts((entry.aces || 0) * rules.aceBonusPoints);
      const bonusPoints = roundPts(entry.bonusPoints ?? 0);
      const totalPoints = roundPts(
        rules.attendancePoints + avgPlacement + ctpPoints + acePoints + bonusPoints,
      );
      const hcp =
        typeof entry.handicap === 'number' && Number.isFinite(entry.handicap)
          ? roundPts(entry.handicap)
          : null;
      results.push({
        playerName: entry.playerName,
        score: entry.score,
        handicap: hcp,
        netScore:
          useHandicaps && typeof entry.score === 'number'
            ? computeNetScore(entry.score, hcp ?? 0)
            : null,
        rank,
        tied,
        attendancePoints: rules.attendancePoints,
        placementPoints: avgPlacement,
        ctpPoints,
        acePoints,
        bonusPoints,
        totalPoints,
        ctpWins: entry.ctpWins || 0,
        aces: entry.aces || 0,
      });
    }
    i = j;
  }

  for (const entry of unscored.sort((a, b) => a.playerName.localeCompare(b.playerName))) {
    const ctpPoints = roundPts((entry.ctpWins || 0) * rules.ctpBonusPoints);
    const acePoints = roundPts((entry.aces || 0) * rules.aceBonusPoints);
    const bonusPoints = roundPts(entry.bonusPoints ?? 0);
    const totalPoints = roundPts(rules.attendancePoints + ctpPoints + acePoints + bonusPoints);
    const hcp =
      typeof entry.handicap === 'number' && Number.isFinite(entry.handicap)
        ? roundPts(entry.handicap)
        : null;
    results.push({
      playerName: entry.playerName,
      score: null,
      handicap: hcp,
      netScore: null,
      rank: null,
      tied: false,
      attendancePoints: rules.attendancePoints,
      placementPoints: 0,
      ctpPoints,
      acePoints,
      bonusPoints,
      totalPoints,
      ctpWins: entry.ctpWins || 0,
      aces: entry.aces || 0,
    });
  }

  return results;
}

export function computeSeasonStandings(season: LeagueSeason): SeasonStandingRow[] {
  const byPlayer = new Map<
    string,
    {
      playerName: string;
      wins: number;
      podiums: number;
      ctpWins: number;
      aces: number;
      weeks: { weekId: string; weekNumber: number; points: number }[];
    }
  >();

  for (const week of season.weeks) {
    const scoredWeek = scoreSeasonWeek(week.entries, season.rules);
    for (const item of scoredWeek) {
      const key = item.playerName.trim().toLowerCase();
      if (!key) continue;
      const existing = byPlayer.get(key) ?? {
        playerName: item.playerName.trim(),
        wins: 0,
        podiums: 0,
        ctpWins: 0,
        aces: 0,
        weeks: [],
      };
      if (item.rank === 1) existing.wins += 1;
      if (item.rank !== null && item.rank <= 3) existing.podiums += 1;
      existing.ctpWins += item.ctpWins;
      existing.aces += item.aces;
      existing.weeks.push({
        weekId: week.id,
        weekNumber: week.weekNumber,
        points: item.totalPoints,
      });
      byPlayer.set(key, existing);
    }
  }

  const bestN = season.rules.bestNWeeks;
  const rows: Omit<SeasonStandingRow, 'rank' | 'tied'>[] = [];

  for (const acc of byPlayer.values()) {
    const indexed = acc.weeks.map((w, idx) => ({ ...w, idx }));
    const sortedByPts = [...indexed].sort((a, b) => b.points - a.points || a.idx - b.idx);
    const countedSet = new Set<number>(
      bestN !== null && sortedByPts.length > bestN
        ? sortedByPts.slice(0, bestN).map((w) => w.idx)
        : sortedByPts.map((w) => w.idx),
    );

    let totalPoints = 0;
    let countedPoints = 0;
    const weeklyPoints = indexed.map((w) => {
      const counted = countedSet.has(w.idx);
      totalPoints += w.points;
      if (counted) countedPoints += w.points;
      return {
        weekId: w.weekId,
        weekNumber: w.weekNumber,
        points: w.points,
        counted,
      };
    });

    const weeksPlayed = acc.weeks.length;
    const countedWeeks = countedSet.size;
    rows.push({
      playerName: acc.playerName,
      weeksPlayed,
      countedWeeks,
      droppedWeeks: weeksPlayed - countedWeeks,
      countedPoints: roundPts(countedPoints),
      totalPoints: roundPts(totalPoints),
      wins: acc.wins,
      podiums: acc.podiums,
      ctpWins: acc.ctpWins,
      aces: acc.aces,
      averagePoints: weeksPlayed > 0 ? roundPts(totalPoints / weeksPlayed) : 0,
      weeklyPoints,
    });
  }

  rows.sort(
    (a, b) =>
      b.countedPoints - a.countedPoints ||
      b.wins - a.wins ||
      b.totalPoints - a.totalPoints ||
      b.weeksPlayed - a.weeksPlayed ||
      a.playerName.localeCompare(b.playerName),
  );

  // Assign tie-aware rank (identical countedPoints + wins + totalPoints share rank).
  const ranked: SeasonStandingRow[] = [];
  for (let i = 0; i < rows.length; i++) {
    const curr = rows[i]!;
    const prev = ranked[i - 1];
    const sameAsPrev =
      prev !== undefined &&
      prev.countedPoints === curr.countedPoints &&
      prev.wins === curr.wins &&
      prev.totalPoints === curr.totalPoints;
    const rank = sameAsPrev ? prev.rank : i + 1;
    ranked.push({ ...curr, rank, tied: sameAsPrev });
  }
  for (let i = 0; i < ranked.length; i++) {
    if (ranked[i + 1]?.rank === ranked[i]!.rank) {
      ranked[i]!.tied = true;
    }
  }
  return ranked;
}

// Prefills a week entry list from an active/hosted live league snapshot (expanding doubles teams
// into individual players with their team score) or from checked-in attendees + confirmed CTPs.
export function buildWeekEntriesFromLeagueNight(options: {
  liveSnapshot?: LiveLeagueEventSnapshot | null;
  attendeeNames: readonly string[];
  confirmedCtpWinners?: Record<string, string>;
}): SeasonWeekEntry[] {
  const ctpCounts = new Map<string, number>();
  const preferredCtps =
    options.confirmedCtpWinners && Object.keys(options.confirmedCtpWinners).length > 0
      ? Object.values(options.confirmedCtpWinners)
      : options.liveSnapshot
        ? Object.values(options.liveSnapshot.confirmedCtpWinners)
        : [];
  for (const winner of preferredCtps) {
    const key = winner.trim().toLowerCase();
    if (!key) continue;
    ctpCounts.set(key, (ctpCounts.get(key) ?? 0) + 1);
  }

  const byKey = new Map<string, SeasonWeekEntry>();
  if (options.liveSnapshot) {
    for (const card of options.liveSnapshot.cards) {
      const scoreMap = new Map(
        card.scores.map((s) => [s.participantName.trim().toLowerCase(), s]),
      );
      for (const participant of card.participants) {
        const scoreRow = scoreMap.get(participant.name.trim().toLowerCase());
        const numericScore =
          scoreRow && scoreRow.holesCompleted > 0 ? scoreRow.strokes : null;
        const members =
          participant.members && participant.members.length > 0
            ? participant.members
            : [participant.name];
        for (const member of members) {
          const trimmed = member.trim();
          if (!trimmed) continue;
          const key = trimmed.toLowerCase();
          byKey.set(key, {
            playerName: trimmed,
            score: numericScore,
            ctpWins: ctpCounts.get(key) ?? 0,
            aces: 0,
          });
        }
      }
    }
  }

  for (const rawName of options.attendeeNames) {
    const trimmed = rawName.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (!byKey.has(key)) {
      byKey.set(key, {
        playerName: trimmed,
        score: null,
        ctpWins: ctpCounts.get(key) ?? 0,
        aces: 0,
      });
    }
  }

  return Array.from(byKey.values());
}

export function formatSeasonRulesSummary(rules: SeasonPointRules): string {
  const parts: string[] = [];
  if (rules.attendancePoints > 0) parts.push(`${formatPoints(rules.attendancePoints)} attend`);
  if (rules.placementPoints.length > 0) {
    parts.push(`${rules.placementPoints.map(formatPoints).join('/')} place`);
  }
  if (rules.ctpBonusPoints > 0) parts.push(`+${formatPoints(rules.ctpBonusPoints)} CTP`);
  if (rules.aceBonusPoints > 0) parts.push(`+${formatPoints(rules.aceBonusPoints)} Ace`);
  if (rules.useHandicaps) parts.push('Net HCP');
  parts.push(rules.bestNWeeks ? `Best ${rules.bestNWeeks} wks` : 'All wks count');
  return parts.join(' · ');
}

export function formatSeasonStandingsSummary(season: LeagueSeason): string {
  const standings = computeSeasonStandings(season);
  const lines: string[] = [
    `HyzerCaddy Season Standings — ${season.name}`,
    `${season.weeks.length} ${season.weeks.length === 1 ? 'week' : 'weeks'} · ${formatSeasonRulesSummary(season.rules)}`,
    '',
  ];
  if (standings.length === 0) {
    lines.push('No weeks recorded yet.');
    return lines.join('\n');
  }
  for (const row of standings) {
    const rankLabel = row.tied ? `T${row.rank}` : `#${row.rank}`;
    const extras: string[] = [`${row.weeksPlayed}w`];
    if (row.wins > 0) extras.push(`${row.wins}W`);
    if (row.ctpWins > 0) extras.push(`${row.ctpWins} CTP`);
    if (row.aces > 0) extras.push(`${row.aces} Ace`);
    if (row.droppedWeeks > 0) {
      extras.push(`${formatPoints(row.totalPoints)} gross`);
    }
    lines.push(
      `${rankLabel} ${row.playerName}: ${formatPoints(row.countedPoints)} pts (${extras.join(' · ')})`,
    );
  }
  return lines.join('\n');
}

export function parseSeasonLeagueState(raw: string | null): SeasonLeagueState {
  if (!raw) return createEmptySeasonLeagueState();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return createEmptySeasonLeagueState();
    }
    const obj = parsed as Record<string, unknown>;
    const rawSeasons = Array.isArray(obj.seasons) ? obj.seasons : [];
    const seasons: LeagueSeason[] = [];
    for (const item of rawSeasons) {
      if (typeof item !== 'object' || item === null || Array.isArray(item)) continue;
      const s = item as Record<string, unknown>;
      if (typeof s.id !== 'string' || !s.id || typeof s.name !== 'string' || !s.name.trim()) {
        continue;
      }
      const rawWeeks = Array.isArray(s.weeks) ? s.weeks : [];
      const weeks: SeasonWeekRecord[] = [];
      for (const wItem of rawWeeks) {
        if (typeof wItem !== 'object' || wItem === null || Array.isArray(wItem)) continue;
        const w = wItem as Record<string, unknown>;
        if (typeof w.id !== 'string' || !w.id || !Array.isArray(w.entries)) continue;
        const entries: SeasonWeekEntry[] = [];
        for (const eItem of w.entries) {
          if (typeof eItem !== 'object' || eItem === null || Array.isArray(eItem)) continue;
          const e = eItem as Record<string, unknown>;
          if (typeof e.playerName !== 'string' || !e.playerName.trim()) continue;
          entries.push({
            playerName: e.playerName.trim(),
            score: typeof e.score === 'number' && Number.isFinite(e.score) ? e.score : null,
            ...(typeof e.handicap === 'number' && Number.isFinite(e.handicap)
              ? { handicap: roundPts(e.handicap) }
              : {}),
            ctpWins:
              typeof e.ctpWins === 'number' && Number.isFinite(e.ctpWins) && e.ctpWins > 0
                ? Math.floor(e.ctpWins)
                : 0,
            aces:
              typeof e.aces === 'number' && Number.isFinite(e.aces) && e.aces > 0
                ? Math.floor(e.aces)
                : 0,
            ...(typeof e.bonusPoints === 'number' &&
            Number.isFinite(e.bonusPoints) &&
            e.bonusPoints !== 0
              ? { bonusPoints: roundPts(e.bonusPoints) }
              : {}),
          });
        }
        const fmt: SeasonWeekFormat =
          w.format === 'singles' || w.format === 'bag-tags' ? w.format : 'doubles';
        weeks.push({
          id: w.id,
          weekNumber:
            typeof w.weekNumber === 'number' && Number.isInteger(w.weekNumber) && w.weekNumber > 0
              ? w.weekNumber
              : weeks.length + 1,
          label: typeof w.label === 'string' && w.label.trim() ? w.label.trim() : `Week ${weeks.length + 1}`,
          dateIso: typeof w.dateIso === 'string' ? w.dateIso : '',
          courseName: typeof w.courseName === 'string' ? w.courseName : '',
          format: fmt,
          entries,
        });
      }
      seasons.push({
        id: s.id,
        name: s.name.trim(),
        createdAt: typeof s.createdAt === 'string' ? s.createdAt : '',
        updatedAt: typeof s.updatedAt === 'string' ? s.updatedAt : '',
        rules: sanitizeSeasonRules(
          typeof s.rules === 'object' && s.rules !== null
            ? (s.rules as Partial<SeasonPointRules>)
            : undefined,
        ),
        weeks,
      });
    }
    const activeSeasonId =
      typeof obj.activeSeasonId === 'string' && seasons.some((s) => s.id === obj.activeSeasonId)
        ? obj.activeSeasonId
        : seasons[0]?.id ?? null;
    const handicapSettings = sanitizeHandicapSettings(
      typeof obj.handicapSettings === 'object' && obj.handicapSettings !== null
        ? (obj.handicapSettings as Partial<HandicapSettings>)
        : undefined,
    );
    const handicapOverrides = sanitizeHandicapOverrides(obj.handicapOverrides);
    return { seasons, activeSeasonId, handicapSettings, handicapOverrides };
  } catch {
    return createEmptySeasonLeagueState();
  }
}

export function mergeSeasonLeagueStates(
  local: SeasonLeagueState,
  remote: SeasonLeagueState,
): SeasonLeagueState {
  const byId = new Map<string, LeagueSeason>();
  for (const s of local.seasons) {
    byId.set(s.id, s);
  }
  for (const rs of remote.seasons) {
    const existing = byId.get(rs.id);
    if (!existing) {
      byId.set(rs.id, rs);
      continue;
    }
    const localMs = Date.parse(existing.updatedAt) || 0;
    const remoteMs = Date.parse(rs.updatedAt) || 0;
    const primary = remoteMs > localMs ? rs : existing;
    const secondary = remoteMs > localMs ? existing : rs;
    const weekMap = new Map<string, SeasonWeekRecord>();
    for (const w of secondary.weeks) weekMap.set(w.id, w);
    for (const w of primary.weeks) weekMap.set(w.id, w);
    const mergedWeeks = Array.from(weekMap.values()).sort(
      (a, b) => a.weekNumber - b.weekNumber || a.dateIso.localeCompare(b.dateIso),
    );
    byId.set(rs.id, {
      ...primary,
      weeks: mergedWeeks,
    });
  }
  const seasons = Array.from(byId.values()).sort((a, b) =>
    b.updatedAt.localeCompare(a.updatedAt),
  );
  const activeSeasonId =
    local.activeSeasonId && byId.has(local.activeSeasonId)
      ? local.activeSeasonId
      : remote.activeSeasonId && byId.has(remote.activeSeasonId)
        ? remote.activeSeasonId
        : seasons[0]?.id ?? null;
  return {
    seasons,
    activeSeasonId,
    handicapSettings: sanitizeHandicapSettings(local.handicapSettings ?? remote.handicapSettings),
    handicapOverrides: {
      ...(remote.handicapOverrides ?? {}),
      ...(local.handicapOverrides ?? {}),
    },
  };
}
