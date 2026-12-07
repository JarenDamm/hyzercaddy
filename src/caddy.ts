import { comboKey } from './course.ts';
import {
  roundScoreStats,
  summarizeHoleStatsList,
  totals,
  type HolePlayerStats,
  type Round,
  type RoundThrowStats,
} from './round.ts';

export type DiscCategory = 'putter' | 'midrange' | 'fairway' | 'distance';

export const DISC_CATEGORIES: { value: DiscCategory; label: string; short: string }[] = [
  { value: 'putter', label: 'Putter', short: 'Putter' },
  { value: 'midrange', label: 'Midrange', short: 'Mid' },
  { value: 'fairway', label: 'Fairway', short: 'Fairway' },
  { value: 'distance', label: 'Distance', short: 'Driver' },
];

export const DISC_COLORS: { name: string; hex: string }[] = [
  { name: 'Red', hex: '#EF4444' },
  { name: 'Orange', hex: '#F97316' },
  { name: 'Yellow', hex: '#F5C451' },
  { name: 'Lime', hex: '#84CC16' },
  { name: 'Emerald', hex: '#2BB673' },
  { name: 'Blue', hex: '#3B82F6' },
  { name: 'Purple', hex: '#A855F7' },
  { name: 'White', hex: '#E5ECE8' },
];

export type Disc = {
  id: string;
  name: string;
  brand: string;
  category: DiscCategory;
  speed: number | null;
  glide: number | null;
  turn: number | null;
  fade: number | null;
  color: string;
};

export type PlayerProfile = {
  displayName: string;
  bag: Disc[];
};

export type CaddyEntry = {
  discIds: string[];
  note: string;
  updatedAt: string;
};

// Nested map: courseId -> holeId -> targetKey ('default' or 'teeId:basketId') -> CaddyEntry
export type CaddyBook = Record<string, Record<string, Record<string, CaddyEntry>>>;

export type ResolvedCaddyEntry = {
  entry: CaddyEntry;
  source: 'combo' | 'hole';
  targetKey: string;
};

export type LifetimeStats = {
  roundsPlayed: number;
  birdies: number;
  eaglesOrBetter: number;
  aces: number;
  bestRelative: number | null;
};

export type HoleScoringStats = {
  plays: number;
  averageStrokes: number;
  averageRelative: number;
  bestStrokes: number;
  bestRelative: number;
  birdieOrBetterPct: number;
  parPct: number;
  bogeyOrWorsePct: number;
  recentScores: { strokes: number; par: number; relative: number }[];
  scope: 'combo' | 'hole';
  throwStats: RoundThrowStats | null;
};

export type CourseScoringSummary = {
  roundsPlayed: number;
  averageRelative: number;
  bestRelative: number;
  bestStrokes: number;
  easiestHole: { holeNumber: number; avgRelative: number; plays: number } | null;
  hardestHole: { holeNumber: number; avgRelative: number; plays: number } | null;
  throwStats: RoundThrowStats | null;
};

export function createEmptyProfile(): PlayerProfile {
  return { displayName: '', bag: [] };
}

export function parseFlightNumber(raw: string): number | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < -10 || n > 20) return null;
  return Math.round(n * 10) / 10;
}

export function formatFlightNumbers(
  disc: Pick<Disc, 'speed' | 'glide' | 'turn' | 'fade'>,
): string {
  if (
    disc.speed === null &&
    disc.glide === null &&
    disc.turn === null &&
    disc.fade === null
  ) {
    return '';
  }
  const fmt = (v: number | null) => (v === null ? '–' : String(v));
  return `${fmt(disc.speed)} | ${fmt(disc.glide)} | ${fmt(disc.turn)} | ${fmt(disc.fade)}`;
}

export function caddyTargetKey(teeId: string | null, basketId: string | null): string {
  return teeId && basketId ? comboKey(teeId, basketId) : 'default';
}

export function getExactCaddyEntry(
  book: CaddyBook,
  courseId: string,
  holeId: string,
  targetKey: string,
): CaddyEntry | null {
  return book[courseId]?.[holeId]?.[targetKey] ?? null;
}

export function resolveCaddyEntry(
  book: CaddyBook,
  courseId: string,
  holeId: string,
  teeId: string | null,
  basketId: string | null,
): ResolvedCaddyEntry | null {
  const holeEntries = book[courseId]?.[holeId];
  if (!holeEntries) return null;
  if (teeId && basketId) {
    const exactKey = comboKey(teeId, basketId);
    const exact = holeEntries[exactKey];
    if (exact && (exact.discIds.length > 0 || exact.note.trim().length > 0)) {
      return { entry: exact, source: 'combo', targetKey: exactKey };
    }
  }
  const fallback = holeEntries.default;
  if (fallback && (fallback.discIds.length > 0 || fallback.note.trim().length > 0)) {
    return { entry: fallback, source: 'hole', targetKey: 'default' };
  }
  return null;
}

export function upsertCaddyEntry(
  book: CaddyBook,
  courseId: string,
  holeId: string,
  targetKey: string,
  discIds: readonly string[],
  note: string,
  now = new Date(),
): CaddyBook {
  const uniqueDiscIds = Array.from(new Set(discIds.filter(Boolean)));
  const cleanedNote = note.trim();

  const existingCourse = book[courseId] ?? {};
  const existingHole = existingCourse[holeId] ?? {};
  const nextHole: Record<string, CaddyEntry> = { ...existingHole };

  if (uniqueDiscIds.length === 0 && cleanedNote.length === 0) {
    delete nextHole[targetKey];
  } else {
    nextHole[targetKey] = {
      discIds: uniqueDiscIds,
      note: cleanedNote,
      updatedAt: now.toISOString(),
    };
  }

  const nextCourse: Record<string, Record<string, CaddyEntry>> = { ...existingCourse };
  if (Object.keys(nextHole).length === 0) {
    delete nextCourse[holeId];
  } else {
    nextCourse[holeId] = nextHole;
  }

  const nextBook: CaddyBook = { ...book };
  if (Object.keys(nextCourse).length === 0) {
    delete nextBook[courseId];
  } else {
    nextBook[courseId] = nextCourse;
  }
  return nextBook;
}

export function removeDiscFromCaddyBook(book: CaddyBook, discId: string): CaddyBook {
  const nextBook: CaddyBook = {};
  for (const [courseId, holes] of Object.entries(book)) {
    const nextCourse: Record<string, Record<string, CaddyEntry>> = {};
    for (const [holeId, targets] of Object.entries(holes)) {
      const nextHole: Record<string, CaddyEntry> = {};
      for (const [targetKey, entry] of Object.entries(targets)) {
        const filteredIds = entry.discIds.filter((id) => id !== discId);
        if (filteredIds.length > 0 || entry.note.trim().length > 0) {
          nextHole[targetKey] = { ...entry, discIds: filteredIds };
        }
      }
      if (Object.keys(nextHole).length > 0) {
        nextCourse[holeId] = nextHole;
      }
    }
    if (Object.keys(nextCourse).length > 0) {
      nextBook[courseId] = nextCourse;
    }
  }
  return nextBook;
}

export function countCaddyHolesForCourse(book: CaddyBook, courseId: string): number {
  const courseEntries = book[courseId];
  if (!courseEntries) return 0;
  let count = 0;
  for (const targets of Object.values(courseEntries)) {
    const hasAny = Object.values(targets).some(
      (entry) => entry.discIds.length > 0 || entry.note.trim().length > 0,
    );
    if (hasAny) count++;
  }
  return count;
}

export function computePlayerLifetimeStats(
  finishedRounds: readonly Round[],
  displayName: string,
): LifetimeStats {
  const normalized = displayName.trim().toLowerCase();
  const result: LifetimeStats = {
    roundsPlayed: 0,
    birdies: 0,
    eaglesOrBetter: 0,
    aces: 0,
    bestRelative: null,
  };

  for (const round of finishedRounds) {
    const matchedPlayer = normalized
      ? round.players.find(
          (p) =>
            p.name.trim().toLowerCase() === normalized ||
            (p.members ?? []).some((m) => m.trim().toLowerCase() === normalized),
        )
      : round.players[0];

    if (!matchedPlayer) continue;
    const total = totals(round, matchedPlayer.id);
    if (total.played === 0) continue;

    result.roundsPlayed++;
    const stats = roundScoreStats(round, matchedPlayer.id);
    result.birdies += stats.birdies;
    result.eaglesOrBetter += stats.eaglesOrBetter;
    result.aces += stats.aces;
    if (result.bestRelative === null || total.relative < result.bestRelative) {
      result.bestRelative = total.relative;
    }
  }

  return result;
}

function findMatchedSinglesPlayer(round: Round, normalizedName: string) {
  if (round.status !== 'finished' || round.format === 'doubles') return null;
  return normalizedName
    ? round.players.find((p) => p.name.trim().toLowerCase() === normalizedName) ?? null
    : round.players[0] ?? null;
}

function summarizeHoleEntries(
  entries: {
    strokes: number;
    par: number;
    relative: number;
    atMs: number;
    stats?: HolePlayerStats | null;
  }[],
  scope: 'combo' | 'hole',
): HoleScoringStats | null {
  if (entries.length === 0) return null;
  const sorted = [...entries].sort((a, b) => b.atMs - a.atMs);
  let totalStrokes = 0;
  let totalRel = 0;
  let bestStrokes = Number.POSITIVE_INFINITY;
  let bestRelative = Number.POSITIVE_INFINITY;
  let birdiesPlus = 0;
  let pars = 0;
  let bogeysPlus = 0;

  for (const e of sorted) {
    totalStrokes += e.strokes;
    totalRel += e.relative;
    if (e.strokes < bestStrokes) bestStrokes = e.strokes;
    if (e.relative < bestRelative) bestRelative = e.relative;
    if (e.relative <= -1) birdiesPlus++;
    else if (e.relative === 0) pars++;
    else bogeysPlus++;
  }

  const plays = sorted.length;
  const rawThrowStats = summarizeHoleStatsList(sorted.map((e) => e.stats));
  return {
    plays,
    averageStrokes: Math.round((totalStrokes / plays) * 10) / 10,
    averageRelative: Math.round((totalRel / plays) * 100) / 100,
    bestStrokes,
    bestRelative,
    birdieOrBetterPct: Math.round((birdiesPlus / plays) * 100),
    parPct: Math.round((pars / plays) * 100),
    bogeyOrWorsePct: Math.round((bogeysPlus / plays) * 100),
    recentScores: sorted.slice(0, 5).map(({ strokes, par, relative }) => ({
      strokes,
      par,
      relative,
    })),
    scope,
    throwStats: rawThrowStats.holesWithStats > 0 ? rawThrowStats : null,
  };
}

export function computeHoleScoringStats(
  finishedRounds: readonly Round[],
  displayName: string,
  options: {
    courseId: string;
    holeId: string;
    holeNumber: number;
    teeId?: string | null;
    basketId?: string | null;
  },
): HoleScoringStats | null {
  const normalized = displayName.trim().toLowerCase();
  const comboEntries: {
    strokes: number;
    par: number;
    relative: number;
    atMs: number;
    stats?: HolePlayerStats | null;
  }[] = [];
  const holeEntries: {
    strokes: number;
    par: number;
    relative: number;
    atMs: number;
    stats?: HolePlayerStats | null;
  }[] = [];
  const checkCombo = Boolean(options.teeId && options.basketId);

  for (const round of finishedRounds) {
    if (round.course.id !== options.courseId) continue;
    const player = findMatchedSinglesPlayer(round, normalized);
    if (!player) continue;

    const atMs = Date.parse(round.finishedAt ?? round.createdAt) || 0;
    for (const h of round.holes) {
      const sameHole =
        h.courseHoleId === options.holeId ||
        h.id === options.holeId ||
        h.number === options.holeNumber;
      if (!sameHole) continue;
      const score = h.scores[player.id];
      if (typeof score !== 'number') continue;

      const entry = {
        strokes: score,
        par: h.par,
        relative: score - h.par,
        atMs,
        stats: h.stats?.[player.id] ?? null,
      };
      holeEntries.push(entry);
      if (checkCombo && h.tee?.id === options.teeId && h.basket?.id === options.basketId) {
        comboEntries.push(entry);
      }
    }
  }

  if (checkCombo && comboEntries.length > 0) {
    return summarizeHoleEntries(comboEntries, 'combo');
  }
  return summarizeHoleEntries(holeEntries, 'hole');
}

export function computeCourseScoringSummary(
  finishedRounds: readonly Round[],
  displayName: string,
  courseId: string,
): CourseScoringSummary | null {
  const normalized = displayName.trim().toLowerCase();
  let roundsPlayed = 0;
  let totalRel = 0;
  let bestRelative = Number.POSITIVE_INFINITY;
  let bestStrokes = Number.POSITIVE_INFINITY;
  const holeAcc = new Map<number, { relSum: number; plays: number }>();
  const courseStatsList: (HolePlayerStats | null | undefined)[] = [];

  for (const round of finishedRounds) {
    if (round.course.id !== courseId) continue;
    const player = findMatchedSinglesPlayer(round, normalized);
    if (!player) continue;
    const total = totals(round, player.id);
    if (total.played === 0) continue;

    roundsPlayed++;
    totalRel += total.relative;
    if (total.relative < bestRelative || (total.relative === bestRelative && total.strokes < bestStrokes)) {
      bestRelative = total.relative;
      bestStrokes = total.strokes;
    }

    for (const h of round.holes) {
      const score = h.scores[player.id];
      if (typeof score !== 'number') continue;
      const prev = holeAcc.get(h.number) ?? { relSum: 0, plays: 0 };
      holeAcc.set(h.number, { relSum: prev.relSum + (score - h.par), plays: prev.plays + 1 });
      if (h.stats?.[player.id]) {
        courseStatsList.push(h.stats[player.id]);
      }
    }
  }

  if (roundsPlayed === 0) return null;

  let easiestHole: { holeNumber: number; avgRelative: number; plays: number } | null = null;
  let hardestHole: { holeNumber: number; avgRelative: number; plays: number } | null = null;

  for (const [holeNumber, acc] of holeAcc.entries()) {
    const avgRelative = Math.round((acc.relSum / acc.plays) * 100) / 100;
    if (
      !easiestHole ||
      avgRelative < easiestHole.avgRelative ||
      (avgRelative === easiestHole.avgRelative && holeNumber < easiestHole.holeNumber)
    ) {
      easiestHole = { holeNumber, avgRelative, plays: acc.plays };
    }
    if (
      !hardestHole ||
      avgRelative > hardestHole.avgRelative ||
      (avgRelative === hardestHole.avgRelative && holeNumber < hardestHole.holeNumber)
    ) {
      hardestHole = { holeNumber, avgRelative, plays: acc.plays };
    }
  }

  const rawThrowStats = summarizeHoleStatsList(courseStatsList);
  return {
    roundsPlayed,
    averageRelative: Math.round((totalRel / roundsPlayed) * 10) / 10,
    bestRelative,
    bestStrokes,
    easiestHole,
    hardestHole,
    throwStats: rawThrowStats.holesWithStats > 0 ? rawThrowStats : null,
  };
}

export function formatAvgRelative(avgRel: number): string {
  const rounded = Math.round(avgRel * 10) / 10;
  if (Math.abs(rounded) < 0.05) return 'E';
  return rounded > 0 ? `+${rounded.toFixed(1)}` : rounded.toFixed(1);
}

function isDiscCategory(value: unknown): value is DiscCategory {
  return value === 'putter' || value === 'midrange' || value === 'fairway' || value === 'distance';
}

export function parsePlayerProfile(raw: string | null): PlayerProfile {
  if (!raw) return createEmptyProfile();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return createEmptyProfile();
    }
    const obj = parsed as Record<string, unknown>;
    const displayName = typeof obj.displayName === 'string' ? obj.displayName : '';
    const bag: Disc[] = Array.isArray(obj.bag)
      ? obj.bag
          .filter(
            (d): d is Record<string, unknown> =>
              typeof d === 'object' &&
              d !== null &&
              typeof (d as Record<string, unknown>).id === 'string' &&
              typeof (d as Record<string, unknown>).name === 'string' &&
              ((d as Record<string, unknown>).name as string).trim().length > 0,
          )
          .map((d) => ({
            id: d.id as string,
            name: (d.name as string).trim(),
            brand: typeof d.brand === 'string' ? d.brand.trim() : '',
            category: isDiscCategory(d.category) ? d.category : 'midrange',
            speed: typeof d.speed === 'number' && Number.isFinite(d.speed) ? d.speed : null,
            glide: typeof d.glide === 'number' && Number.isFinite(d.glide) ? d.glide : null,
            turn: typeof d.turn === 'number' && Number.isFinite(d.turn) ? d.turn : null,
            fade: typeof d.fade === 'number' && Number.isFinite(d.fade) ? d.fade : null,
            color: typeof d.color === 'string' && d.color ? d.color : DISC_COLORS[4]!.hex,
          }))
      : [];
    return { displayName, bag };
  } catch {
    return createEmptyProfile();
  }
}

export function parseCaddyBook(raw: string | null): CaddyBook {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const book: CaddyBook = {};
    for (const [courseId, rawHoles] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof rawHoles !== 'object' || rawHoles === null || Array.isArray(rawHoles)) continue;
      const courseMap: Record<string, Record<string, CaddyEntry>> = {};
      for (const [holeId, rawTargets] of Object.entries(rawHoles as Record<string, unknown>)) {
        if (typeof rawTargets !== 'object' || rawTargets === null || Array.isArray(rawTargets)) {
          continue;
        }
        const holeMap: Record<string, CaddyEntry> = {};
        for (const [targetKey, rawEntry] of Object.entries(rawTargets as Record<string, unknown>)) {
          if (typeof rawEntry !== 'object' || rawEntry === null || Array.isArray(rawEntry)) {
            continue;
          }
          const e = rawEntry as Record<string, unknown>;
          const discIds = Array.isArray(e.discIds)
            ? e.discIds.filter((id): id is string => typeof id === 'string' && id.length > 0)
            : [];
          const note = typeof e.note === 'string' ? e.note : '';
          const updatedAt = typeof e.updatedAt === 'string' ? e.updatedAt : '';
          if (discIds.length > 0 || note.trim().length > 0) {
            holeMap[targetKey] = { discIds, note, updatedAt };
          }
        }
        if (Object.keys(holeMap).length > 0) {
          courseMap[holeId] = holeMap;
        }
      }
      if (Object.keys(courseMap).length > 0) {
        book[courseId] = courseMap;
      }
    }
    return book;
  } catch {
    return {};
  }
}
