import {
  drawDoublesTeams,
  formatSoloRuleLabel,
  formatTeamName,
  type CtpReport,
  type DoublesTeamInput,
  type Round,
  type RoundMode,
} from './round.ts';

export type LeagueRole = 'player' | 'director';

export type LeagueAttendee = {
  id: string;
  name: string;
  paid: boolean;
};

export type LeagueCard = {
  startingHoleIndex: number;
  startingHoleNumber: number;
  gapBehind: number;
  teams: DoublesTeamInput[];
};

export type ShotgunDrawResult = {
  cards: LeagueCard[];
  usedFallbackHoles: boolean;
  fullCourseFallback: boolean;
};

export type LeagueEventState = {
  courseId: string;
  ctpHoleIndices: number[];
  attendees: LeagueAttendee[];
  buyInText: string;
  roundMode: RoundMode;
  drawResult: ShotgunDrawResult | null;
  confirmedCtpWinners: Record<string, string>;
};

export function createEmptyLeagueEvent(courseId: string): LeagueEventState {
  return {
    courseId,
    ctpHoleIndices: [],
    attendees: [],
    buyInText: '',
    roundMode: 'random',
    drawResult: null,
    confirmedCtpWinners: {},
  };
}

export function parseLeagueEventState(raw: string | null, fallbackCourseId: string): LeagueEventState {
  if (!raw) return createEmptyLeagueEvent(fallbackCourseId);
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return createEmptyLeagueEvent(fallbackCourseId);
    }
    const obj = parsed as Record<string, unknown>;
    const courseId = typeof obj.courseId === 'string' && obj.courseId ? obj.courseId : fallbackCourseId;
    const ctpHoleIndices = Array.isArray(obj.ctpHoleIndices)
      ? obj.ctpHoleIndices.filter((v): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0)
      : [];
    const attendees: LeagueAttendee[] = Array.isArray(obj.attendees)
      ? obj.attendees
          .filter(
            (a): a is LeagueAttendee =>
              typeof a === 'object' &&
              a !== null &&
              typeof (a as Record<string, unknown>).id === 'string' &&
              typeof (a as Record<string, unknown>).name === 'string' &&
              typeof (a as Record<string, unknown>).paid === 'boolean',
          )
          .map((a) => ({ id: a.id, name: a.name, paid: a.paid }))
      : [];
    const buyInText = typeof obj.buyInText === 'string' ? obj.buyInText : '';
    const roundMode: RoundMode = obj.roundMode === 'fixed' ? 'fixed' : 'random';
    const drawResult =
      typeof obj.drawResult === 'object' &&
      obj.drawResult !== null &&
      Array.isArray((obj.drawResult as Record<string, unknown>).cards)
        ? (obj.drawResult as ShotgunDrawResult)
        : null;
    const confirmedCtpWinners: Record<string, string> = {};
    if (typeof obj.confirmedCtpWinners === 'object' && obj.confirmedCtpWinners !== null && !Array.isArray(obj.confirmedCtpWinners)) {
      for (const [k, v] of Object.entries(obj.confirmedCtpWinners as Record<string, unknown>)) {
        if (typeof v === 'string' && v.trim()) confirmedCtpWinners[k] = v.trim();
      }
    }
    return {
      courseId,
      ctpHoleIndices: Array.from(new Set(ctpHoleIndices)).sort((a, b) => a - b),
      attendees,
      buyInText,
      roundMode,
      drawResult,
      confirmedCtpWinners,
    };
  } catch {
    return createEmptyLeagueEvent(fallbackCourseId);
  }
}

export function collectCtpReportsForCourse(
  courseId: string,
  rounds: readonly Round[],
): Record<number, CtpReport[]> {
  const byHole: Record<number, CtpReport[]> = {};
  for (const round of rounds) {
    if (round.course.id !== courseId) continue;
    for (const report of round.ctpReports) {
      const bucket = byHole[report.holeIndex] ?? [];
      bucket.push(report);
      byHole[report.holeIndex] = bucket;
    }
  }
  for (const holeIdx of Object.keys(byHole)) {
    byHole[Number(holeIdx)]!.sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  }
  return byHole;
}

export function defaultPriorityHoles(holeCount: number): number[] {
  if (holeCount <= 0) return [];
  if (holeCount === 18) {
    // Standard 18-hole priority starts matching league shotgun conventions: 1, 3, 5, 15, 17.
    return [0, 2, 4, 14, 16];
  }
  if (holeCount <= 4) {
    return Array.from({ length: holeCount }, (_, i) => i);
  }
  const picks: number[] = [];
  for (let i = 0; i < holeCount; i += 2) {
    picks.push(i);
  }
  return picks;
}

export function sanitizePriorityHoles(indices: readonly number[], holeCount: number): number[] {
  const seen = new Set<number>();
  const valid: number[] = [];
  for (const idx of indices) {
    if (Number.isInteger(idx) && idx >= 0 && idx < holeCount && !seen.has(idx)) {
      seen.add(idx);
      valid.push(idx);
    }
  }
  return valid;
}

export function parseSavedPriorityHoles(raw: string | null, holeCount: number): number[] {
  if (!raw) return defaultPriorityHoles(holeCount);
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return defaultPriorityHoles(holeCount);
    const cleaned = sanitizePriorityHoles(
      parsed.filter((v): v is number => typeof v === 'number'),
      holeCount,
    );
    return cleaned.length > 0 ? cleaned : defaultPriorityHoles(holeCount);
  } catch {
    return defaultPriorityHoles(holeCount);
  }
}

// Measures the gap in holes from the previous occupied starting card behind each active
// starting hole in the direction of play, treating the course as a loop (1..N -> 1).
export function computeBackwardGaps(
  sortedHoleIndices: readonly number[],
  holeCount: number,
): Map<number, number> {
  const gaps = new Map<number, number>();
  const count = sortedHoleIndices.length;
  if (count === 0 || holeCount <= 0) return gaps;
  if (count === 1) {
    gaps.set(sortedHoleIndices[0]!, holeCount);
    return gaps;
  }
  for (let i = 0; i < count; i++) {
    const curr = sortedHoleIndices[i]!;
    const prev = sortedHoleIndices[(i - 1 + count) % count]!;
    const rawGap = (curr - prev + holeCount) % holeCount;
    gaps.set(curr, rawGap === 0 ? holeCount : rawGap);
  }
  return gaps;
}

// Distributes doubles teams onto active starting holes chosen in organizer priority order.
// Aims for 2 teams per card, using 3-team cards when needed to avoid a lone team, and places
// larger cards at the active starting hole with the largest backward gap (or Hole 1 when full).
export function distributeTeamsToStartingHoles(
  teams: readonly DoublesTeamInput[],
  priorityHoleIndices: readonly number[],
  holeCount: number,
  holeNumbers?: readonly number[],
): ShotgunDrawResult {
  if (holeCount < 1) {
    throw new Error('Course must have at least 1 hole.');
  }
  if (teams.length === 0) {
    return { cards: [], usedFallbackHoles: false, fullCourseFallback: false };
  }

  const cleanPriorities = sanitizePriorityHoles(priorityHoleIndices, holeCount);
  const desiredCardCount =
    teams.length <= 3 ? 1 : Math.min(Math.floor(teams.length / 2), holeCount);

  const activeHoles: number[] = [];
  const used = new Set<number>();
  for (const idx of cleanPriorities) {
    if (activeHoles.length >= desiredCardCount) break;
    activeHoles.push(idx);
    used.add(idx);
  }

  let usedFallbackHoles = false;
  if (activeHoles.length < desiredCardCount) {
    usedFallbackHoles = true;
    for (let idx = 0; idx < holeCount && activeHoles.length < desiredCardCount; idx++) {
      if (!used.has(idx)) {
        activeHoles.push(idx);
        used.add(idx);
      }
    }
  }

  const sortedActive = [...activeHoles].sort((a, b) => a - b);
  const gaps = computeBackwardGaps(sortedActive, holeCount);

  const cardCount = sortedActive.length;
  const baseSize = Math.floor(teams.length / cardCount);
  const extraCount = teams.length % cardCount;
  const fullCourseFallback = cardCount === holeCount && extraCount > 0;

  // Rank holes by largest backward gap first; break ties with Hole 1 (index 0) first,
  // then ascending hole index. This naturally defaults a full-course 3-team card to Hole 1.
  const rankedForLargeCards = [...sortedActive].sort((a, b) => {
    const gapDiff = (gaps.get(b) ?? 0) - (gaps.get(a) ?? 0);
    if (gapDiff !== 0) return gapDiff;
    return a - b;
  });

  const sizeByHole = new Map<number, number>();
  rankedForLargeCards.forEach((holeIdx, rank) => {
    sizeByHole.set(holeIdx, rank < extraCount ? baseSize + 1 : baseSize);
  });

  let cursor = 0;
  const cards: LeagueCard[] = sortedActive.map((holeIdx) => {
    const size = sizeByHole.get(holeIdx) ?? baseSize;
    const cardTeams = teams.slice(cursor, cursor + size).map((t) => ({
      ...t,
      members: [...t.members],
    }));
    cursor += size;
    return {
      startingHoleIndex: holeIdx,
      startingHoleNumber: holeNumbers?.[holeIdx] ?? holeIdx + 1,
      gapBehind: gaps.get(holeIdx) ?? holeCount,
      teams: cardTeams,
    };
  });

  return { cards, usedFallbackHoles, fullCourseFallback };
}

export function runMasterShotgunDraw(options: {
  roster: string[];
  priorityHoleIndices: readonly number[];
  holeCount: number;
  holeNumbers?: readonly number[];
  rng?: () => number;
}): ShotgunDrawResult {
  const teams = drawDoublesTeams(options.roster, options.rng);
  return distributeTeamsToStartingHoles(
    teams,
    options.priorityHoleIndices,
    options.holeCount,
    options.holeNumbers,
  );
}

export function formatLeagueDrawSummary(
  courseName: string,
  result: ShotgunDrawResult,
  buyInNote?: string,
  ctpHoleNumbers?: readonly number[],
): string {
  const totalTeams = result.cards.reduce((sum, c) => sum + c.teams.length, 0);
  const totalPlayers = result.cards.reduce(
    (sum, c) => sum + c.teams.reduce((tSum, t) => tSum + t.members.length, 0),
    0,
  );
  const lines: string[] = [
    `HyzerCaddy Doubles Draw — ${courseName}`,
    `${result.cards.length} ${result.cards.length === 1 ? 'card' : 'cards'} · ${totalTeams} ${totalTeams === 1 ? 'team' : 'teams'} (${totalPlayers} players)${buyInNote ? ` · ${buyInNote}` : ''}`,
  ];
  if (ctpHoleNumbers && ctpHoleNumbers.length > 0) {
    lines.push(`CTP Holes: ${ctpHoleNumbers.map((n) => `Hole ${n}`).join(', ')}`);
  }
  lines.push('');

  for (const card of result.cards) {
    const isLarger = card.teams.length >= 3;
    const gapNote =
      isLarger && result.cards.length > 1
        ? result.fullCourseFallback && card.startingHoleIndex === 0
          ? ' · Full-course default H1'
          : ` · ${card.gapBehind}-hole gap behind`
        : '';
    lines.push(
      `Hole ${card.startingHoleNumber} (${card.teams.length} ${card.teams.length === 1 ? 'team' : 'teams'}${gapNote}):`,
    );
    for (const team of card.teams) {
      const soloPart =
        team.members.length === 1 && team.soloRule
          ? ` [Solo: ${formatSoloRuleLabel(team.soloRule)}]`
          : '';
      lines.push(`  • ${formatTeamName(team.members)}${soloPart}`);
    }
    lines.push('');
  }

  return lines.join('\n').trimEnd();
}
