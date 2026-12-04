import { comboKey } from './course.ts';
import { roundScoreStats, totals, type Round } from './round.ts';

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
