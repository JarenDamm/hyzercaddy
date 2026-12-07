import { formatAvgRelative } from './caddy';
import {
  formatRelativePar,
  roundScoreStats,
  roundThrowStats,
  totals,
  type Round,
} from './round';

export type HistoryFormatFilter = 'all' | 'singles' | 'doubles';

export type HistoryFilterOptions = {
  query: string;
  format: HistoryFormatFilter;
  courseId: string | null;
};

export type HistoryCourseOption = {
  id: string;
  name: string;
  count: number;
};

export type HistoryTrendPoint = {
  roundId: string;
  dateIso: string;
  courseName: string;
  strokes: number;
  relative: number;
};

export type HistoryTrendSummary = {
  roundsCount: number;
  averageRelative: number;
  bestRelative: number;
  bestStrokes: number;
  deltaFromAvg: number | null;
  recentPoints: HistoryTrendPoint[]; // chronological: oldest -> newest (up to 8)
};

export function listHistoryCourses(rounds: readonly Round[]): HistoryCourseOption[] {
  const map = new Map<string, HistoryCourseOption>();
  for (const r of rounds) {
    const existing = map.get(r.course.id);
    if (existing) {
      existing.count += 1;
    } else {
      map.set(r.course.id, { id: r.course.id, name: r.course.name, count: 1 });
    }
  }
  return Array.from(map.values()).sort(
    (a, b) => b.count - a.count || a.name.localeCompare(b.name),
  );
}

export function filterFinishedRounds(
  rounds: readonly Round[],
  options: HistoryFilterOptions,
): Round[] {
  const term = options.query.trim().toLowerCase();
  return rounds.filter((r) => {
    if (options.format !== 'all' && r.format !== options.format) {
      return false;
    }
    if (options.courseId && r.course.id !== options.courseId) {
      return false;
    }
    if (!term) return true;
    if (r.course.name.toLowerCase().includes(term)) return true;
    if (r.layout && r.layout.name.toLowerCase().includes(term)) return true;
    return r.players.some(
      (p) =>
        p.name.toLowerCase().includes(term) ||
        (p.members ?? []).some((m) => m.toLowerCase().includes(term)),
    );
  });
}

function pickTrackedPlayer(round: Round, normalizedName: string) {
  if (normalizedName) {
    const matched = round.players.find(
      (p) =>
        p.name.trim().toLowerCase() === normalizedName ||
        (p.members ?? []).some((m) => m.trim().toLowerCase() === normalizedName),
    );
    if (matched) return matched;
  }
  return round.players[0] ?? null;
}

export function computeHistoryTrend(
  rounds: readonly Round[],
  displayName: string,
): HistoryTrendSummary | null {
  const normalized = displayName.trim().toLowerCase();
  const points: (HistoryTrendPoint & { atMs: number })[] = [];

  for (const round of rounds) {
    const player = pickTrackedPlayer(round, normalized);
    if (!player) continue;
    const total = totals(round, player.id);
    if (total.played === 0) continue;
    const dateIso = round.finishedAt ?? round.createdAt;
    points.push({
      roundId: round.id,
      dateIso,
      courseName: round.course.name,
      strokes: total.strokes,
      relative: total.relative,
      atMs: Date.parse(dateIso) || 0,
    });
  }

  if (points.length === 0) return null;

  // Sort chronological (oldest -> newest)
  points.sort((a, b) => a.atMs - b.atMs);

  let relSum = 0;
  let bestRelative = Number.POSITIVE_INFINITY;
  let bestStrokes = Number.POSITIVE_INFINITY;
  for (const pt of points) {
    relSum += pt.relative;
    if (pt.relative < bestRelative || (pt.relative === bestRelative && pt.strokes < bestStrokes)) {
      bestRelative = pt.relative;
      bestStrokes = pt.strokes;
    }
  }

  const averageRelative = Math.round((relSum / points.length) * 10) / 10;
  let deltaFromAvg: number | null = null;
  if (points.length >= 2) {
    const latest = points[points.length - 1]!;
    const priorAvg = (relSum - latest.relative) / (points.length - 1);
    deltaFromAvg = Math.round((latest.relative - priorAvg) * 10) / 10;
  }

  return {
    roundsCount: points.length,
    averageRelative,
    bestRelative,
    bestStrokes,
    deltaFromAvg,
    recentPoints: points.slice(-8).map(({ roundId, dateIso, courseName, strokes, relative }) => ({
      roundId,
      dateIso,
      courseName,
      strokes,
      relative,
    })),
  };
}

function csvEscape(value: string): string {
  if (/[",\r\n]/.test(value)) {
    return `"${value.replace(/"/g, '""')}"`;
  }
  return value;
}

export function formatRoundsCsv(rounds: readonly Round[]): string {
  const header = [
    'Date',
    'Course',
    'Format',
    'Mode',
    'Player',
    'HolesPlayed',
    'Strokes',
    'RelativePar',
    'BirdiesOrBetter',
    'Pars',
    'BogeyOrWorse',
    'FairwayPct',
    'C1PuttPct',
    'C2PuttPct',
    'OBStrokes',
  ].join(',');

  const rows: string[] = [header];
  for (const round of rounds) {
    const dateStr = (round.finishedAt ?? round.createdAt).slice(0, 10);
    const modeLabel = round.layout ? round.layout.name : round.mode;
    for (const player of round.players) {
      const total = totals(round, player.id);
      const stats = roundScoreStats(round, player.id);
      const throwStats = roundThrowStats(round, player.id);
      rows.push(
        [
          dateStr,
          round.course.name,
          round.format,
          modeLabel,
          player.name,
          String(total.played),
          String(total.strokes),
          total.played > 0 ? formatRelativePar(total.relative) : '',
          String(stats.birdies + stats.eaglesOrBetter),
          String(stats.pars),
          String(stats.bogeys + stats.doubleBogeyPlus),
          throwStats.fairwayPct !== null ? `${throwStats.fairwayPct}%` : '',
          throwStats.c1Pct !== null ? `${throwStats.c1Pct}%` : '',
          throwStats.c2Pct !== null ? `${throwStats.c2Pct}%` : '',
          throwStats.holesWithStats > 0 ? String(throwStats.obTotal) : '',
        ]
          .map(csvEscape)
          .join(','),
      );
    }
  }
  return rows.join('\n');
}

export { formatAvgRelative };
