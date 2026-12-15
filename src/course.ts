export type Position = {
  id: string;
  label: string;
};

export type DistanceUnit = 'ft' | 'm';
export type HoleElevation = 'flat' | 'uphill' | 'downhill';

export type CourseHole = {
  id: string;
  number: number;
  label: string;
  defaultPar: number;
  defaultDistance?: number | null;
  defaultElevation?: HoleElevation | null;
  tees: Position[];
  baskets: Position[];
  movableBaskets: boolean;
  parOverrides: Record<string, number>;
  distanceOverrides?: Record<string, number>;
  elevationOverrides?: Record<string, HoleElevation>;
  disabledCombinations?: string[];
  obNotes: string;
  playProcedure: string;
  notes: string;
};

export type Course = {
  schemaVersion: 1;
  id: string;
  name: string;
  city: string;
  region: string;
  country: string;
  locationNote: string;
  distanceUnit?: DistanceUnit;
  revision: number;
  sample?: true;
  origin?: 'local' | 'shared';
  creatorId?: string | null;
  downloadedAt?: string | null;
  intendedHoleCount: number;
  holes: CourseHole[];
  createdAt: string;
  updatedAt: string;
};

export type CourseReadiness = {
  readyCount: number;
  intendedCount: number;
  isComplete: boolean;
  incompleteHoleNumbers: number[];
  missingName: boolean;
};

export function comboKey(teeId: string, basketId: string): string {
  return `${teeId}:${basketId}`;
}

export function isCombinationPlayable(
  hole: Pick<CourseHole, 'disabledCombinations'>,
  teeId: string,
  basketId: string,
): boolean {
  if (!hole.disabledCombinations || hole.disabledCombinations.length === 0) return true;
  return !hole.disabledCombinations.includes(comboKey(teeId, basketId));
}

export function playableCombinationsForHole(
  hole: Pick<CourseHole, 'tees' | 'baskets' | 'disabledCombinations'>,
  allowedBasketIds?: readonly string[],
): { tee: Position; basket: Position }[] {
  const allowedSet = allowedBasketIds ? new Set(allowedBasketIds) : null;
  const baskets = allowedSet
    ? hole.baskets.filter((b) => allowedSet.has(b.id))
    : hole.baskets;
  const result: { tee: Position; basket: Position }[] = [];
  for (const tee of hole.tees) {
    for (const basket of baskets) {
      if (isCombinationPlayable(hole, tee.id, basket.id)) {
        result.push({ tee, basket });
      }
    }
  }
  return result;
}

const RANDOM_LAYOUT_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export type RolledHoleSelection = {
  holeId: string;
  holeNumber: number;
  holeLabel: string;
  tee: Position;
  basket: Position;
  par: number;
};

export function normalizeRandomLayoutCode(raw: string): string {
  return raw
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
}

export function parseRandomLayoutCode(raw: string): { code: string; locked: boolean } {
  const trimmed = raw.trim().toUpperCase();
  const hasLockSuffix = /-L$/i.test(trimmed);
  const base = hasLockSuffix ? trimmed.slice(0, -2) : trimmed;
  return {
    code: normalizeRandomLayoutCode(base),
    locked: hasLockSuffix,
  };
}

export function formatRandomLayoutCode(code: string, locked: boolean): string {
  const clean = normalizeRandomLayoutCode(code);
  if (!clean) return '';
  return locked ? `${clean}-L` : clean;
}

export function generateRandomLayoutCode(rng: () => number = Math.random): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    const raw = rng();
    const clamped = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999999) : 0;
    out += RANDOM_LAYOUT_CODE_ALPHABET[Math.floor(clamped * RANDOM_LAYOUT_CODE_ALPHABET.length)]!;
  }
  return out;
}

export function createSeededRng(seed: string): () => number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  let state = (h || 0x9e3779b9) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Deterministically rolls one playable (tee, basket) combo per hole from a short layout code.
// Uses hole index & playable combo order (never internal UUIDs), so separate cards on QR-shared
// or cloud-downloaded copies of the same course always get the exact same random layout offline.
// A trailing "-L" suffix (e.g. K7M3P9-L) rolls the exact same holes and flags the layout locked.
export function rollCourseLayoutFromCode(
  course: Course,
  rawCode: string,
): { code: string; locked: boolean; selections: RolledHoleSelection[] } {
  const { code, locked } = parseRandomLayoutCode(rawCode);
  if (code.length < 3) {
    throw new Error('Enter a layout code with at least 3 letters or numbers.');
  }
  const seededRng = createSeededRng(`hyzercaddy-layout-v1:${code}`);
  const selections: RolledHoleSelection[] = [];
  for (const hole of course.holes) {
    const playable = playableCombinationsForHole(hole);
    if (playable.length === 0) {
      throw new Error(`Hole ${hole.number} has no playable tee and basket combinations.`);
    }
    const idx = Math.floor(seededRng() * playable.length);
    const picked = playable[idx]!;
    selections.push({
      holeId: hole.id,
      holeNumber: hole.number,
      holeLabel: hole.label.trim() || `Hole ${hole.number}`,
      tee: { ...picked.tee },
      basket: { ...picked.basket },
      par: resolveCombinationPar(hole, picked.tee.id, picked.basket.id),
    });
  }
  return { code, locked, selections };
}

export function resolveCombinationPar(hole: Pick<CourseHole, 'defaultPar' | 'parOverrides'>, teeId: string, basketId: string): number {
  const override = hole.parOverrides[comboKey(teeId, basketId)];
  return typeof override === 'number' && Number.isSafeInteger(override) && override >= 1
    ? override
    : hole.defaultPar;
}

export function isHoleElevation(value: unknown): value is HoleElevation {
  return value === 'flat' || value === 'uphill' || value === 'downhill';
}

export function resolveCombinationDistance(
  hole: Pick<CourseHole, 'defaultDistance' | 'distanceOverrides'>,
  teeId: string | null,
  basketId: string | null,
): number | null {
  if (teeId && basketId && hole.distanceOverrides) {
    const override = hole.distanceOverrides[comboKey(teeId, basketId)];
    if (typeof override === 'number' && Number.isSafeInteger(override) && override >= 1) {
      return override;
    }
  }
  return typeof hole.defaultDistance === 'number' &&
    Number.isSafeInteger(hole.defaultDistance) &&
    hole.defaultDistance >= 1
    ? hole.defaultDistance
    : null;
}

export function resolveCombinationElevation(
  hole: Pick<CourseHole, 'defaultElevation' | 'elevationOverrides'>,
  teeId: string | null,
  basketId: string | null,
): HoleElevation | null {
  if (teeId && basketId && hole.elevationOverrides) {
    const override = hole.elevationOverrides[comboKey(teeId, basketId)];
    if (isHoleElevation(override)) return override;
  }
  return isHoleElevation(hole.defaultElevation) ? hole.defaultElevation : null;
}

export function formatElevationLabel(elevation: HoleElevation): string {
  return elevation === 'uphill' ? '↗ Uphill' : elevation === 'downhill' ? '↘ Downhill' : '→ Flat';
}

export function formatDistanceAndElevation(
  distance: number | null,
  elevation: HoleElevation | null,
  unit: DistanceUnit = 'ft',
): string {
  const parts: string[] = [];
  if (distance !== null && Number.isSafeInteger(distance) && distance > 0) {
    parts.push(`${distance} ${unit}`);
  }
  if (elevation) {
    parts.push(formatElevationLabel(elevation));
  }
  return parts.join(' · ');
}

export function isHoleReady(hole: CourseHole): boolean {
  return (
    Number.isSafeInteger(hole.defaultPar) &&
    hole.defaultPar >= 1 &&
    hole.tees.length >= 1 &&
    hole.tees.every((tee) => tee.label.trim().length > 0) &&
    hole.baskets.length >= 1 &&
    hole.baskets.every((basket) => basket.label.trim().length > 0) &&
    playableCombinationsForHole(hole).length >= 1
  );
}

export function hasHoleContent(hole: CourseHole): boolean {
  return (
    hole.label.trim().length > 0 ||
    hole.obNotes.trim().length > 0 ||
    hole.playProcedure.trim().length > 0 ||
    hole.notes.trim().length > 0 ||
    hole.tees.some((tee) => tee.label.trim().length > 0) ||
    hole.baskets.some((basket) => basket.label.trim().length > 0) ||
    Object.keys(hole.parOverrides).length > 0 ||
    (hole.defaultDistance !== undefined && hole.defaultDistance !== null) ||
    (hole.defaultElevation !== undefined && hole.defaultElevation !== null) ||
    Object.keys(hole.distanceOverrides ?? {}).length > 0 ||
    Object.keys(hole.elevationOverrides ?? {}).length > 0 ||
    (hole.disabledCombinations?.length ?? 0) > 0 ||
    hole.defaultPar !== 3 ||
    hole.movableBaskets
  );
}

export function courseReadiness(course: Course): CourseReadiness {
  const incompleteHoleNumbers: number[] = [];
  let readyCount = 0;
  for (let i = 0; i < course.intendedHoleCount; i++) {
    const hole = course.holes[i];
    if (hole && isHoleReady(hole)) {
      readyCount++;
    } else {
      incompleteHoleNumbers.push(i + 1);
    }
  }
  const missingName = course.name.trim().length === 0;
  const isComplete =
    !missingName &&
    course.intendedHoleCount >= 1 &&
    course.holes.length === course.intendedHoleCount &&
    readyCount === course.intendedHoleCount;
  return {
    readyCount,
    intendedCount: course.intendedHoleCount,
    isComplete,
    incompleteHoleNumbers,
    missingName,
  };
}

// Calculates exact number of unique full-course random layouts (product of playable combos per hole)
// using BigInt so 18+ hole courses with many tees/baskets never overflow Number.MAX_SAFE_INTEGER.
export function countCourseRandomLayouts(
  holes: readonly {
    tees: readonly unknown[];
    baskets: readonly unknown[];
    disabledCombinations?: readonly string[];
  }[],
): bigint {
  if (holes.length === 0) return 0n;
  let total = 1n;
  for (const hole of holes) {
    const combos =
      hole.disabledCombinations && hole.disabledCombinations.length > 0
        ? BigInt(
            playableCombinationsForHole(
              hole as Pick<CourseHole, 'tees' | 'baskets' | 'disabledCombinations'>,
            ).length,
          )
        : BigInt(hole.tees.length) * BigInt(hole.baskets.length);
    if (combos === 0n) return 0n;
    total *= combos;
  }
  return total;
}

const SUPERSCRIPTS: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
};

function toSuperscript(n: number): string {
  return String(n)
    .split('')
    .map((ch) => SUPERSCRIPTS[ch] ?? ch)
    .join('');
}

export function formatCombinationCount(count: bigint): string {
  if (count <= 0n) return '0';
  if (count < 1_000_000n) {
    return count.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  }

  const units: { threshold: bigint; suffix: string }[] = [
    { threshold: 1_000_000_000_000_000_000n, suffix: 'Qi' },
    { threshold: 1_000_000_000_000_000n, suffix: 'Q' },
    { threshold: 1_000_000_000_000n, suffix: 'T' },
    { threshold: 1_000_000_000n, suffix: 'B' },
    { threshold: 1_000_000n, suffix: 'M' },
  ];

  const str = count.toString();
  if (str.length > 21) {
    const exponent = str.length - 1;
    const lead = `${str[0]}.${str[1]}`;
    return `${lead} × 10${toSuperscript(exponent)}`;
  }

  for (const unit of units) {
    if (count >= unit.threshold) {
      const scaled = Number((count * 10n) / unit.threshold) / 10;
      const formatted = Number.isInteger(scaled) ? String(scaled) : scaled.toFixed(1);
      return `${formatted}${unit.suffix}`;
    }
  }
  return str;
}

export function createBlankHole(number: number, newId: () => string): CourseHole {
  return {
    id: newId(),
    number,
    label: '',
    defaultPar: 3,
    tees: [],
    baskets: [],
    movableBaskets: false,
    parOverrides: {},
    obNotes: '',
    playProcedure: '',
    notes: '',
  };
}

export function createCourseDraft(
  name: string,
  intendedHoleCount: number,
  newId: () => string,
  now = new Date(),
): Course {
  if (!Number.isSafeInteger(intendedHoleCount) || intendedHoleCount < 1 || intendedHoleCount > 99) {
    throw new Error('Hole count must be a whole number between 1 and 99.');
  }
  const timestamp = now.toISOString();
  const holes: CourseHole[] = [];
  for (let i = 1; i <= intendedHoleCount; i++) {
    holes.push(createBlankHole(i, newId));
  }
  return {
    schemaVersion: 1,
    id: newId(),
    name: name.trim(),
    city: '',
    region: '',
    country: '',
    locationNote: '',
    revision: 1,
    intendedHoleCount,
    holes,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function countRemovedConfiguredHoles(course: Course, nextCount: number): number {
  if (nextCount >= course.holes.length) return 0;
  return course.holes.slice(nextCount).filter(hasHoleContent).length;
}

export function resizeCourseHoles(
  course: Course,
  nextCount: number,
  newId: () => string,
  now = new Date(),
): Course {
  if (!Number.isSafeInteger(nextCount) || nextCount < 1 || nextCount > 99) {
    throw new Error('Hole count must be a whole number between 1 and 99.');
  }
  const existing = course.holes.slice(0, nextCount).map((hole, idx) => ({
    ...hole,
    number: idx + 1,
  }));
  while (existing.length < nextCount) {
    existing.push(createBlankHole(existing.length + 1, newId));
  }
  return {
    ...course,
    intendedHoleCount: nextCount,
    holes: existing,
    updatedAt: now.toISOString(),
  };
}

export function pruneInvalidParOverrides(hole: CourseHole): CourseHole {
  const teeIds = new Set(hole.tees.map((t) => t.id));
  const basketIds = new Set(hole.baskets.map((b) => b.id));
  const cleaned: Record<string, number> = {};
  for (const [key, par] of Object.entries(hole.parOverrides)) {
    const [teeId, basketId] = key.split(':');
    if (teeId && basketId && teeIds.has(teeId) && basketIds.has(basketId) && Number.isSafeInteger(par) && par >= 1) {
      cleaned[key] = par;
    }
  }
  const cleanedDistances: Record<string, number> = {};
  for (const [key, dist] of Object.entries(hole.distanceOverrides ?? {})) {
    const [teeId, basketId] = key.split(':');
    if (
      teeId &&
      basketId &&
      teeIds.has(teeId) &&
      basketIds.has(basketId) &&
      Number.isSafeInteger(dist) &&
      dist >= 1 &&
      dist <= 9999
    ) {
      cleanedDistances[key] = dist;
    }
  }
  const cleanedElevations: Record<string, HoleElevation> = {};
  for (const [key, elev] of Object.entries(hole.elevationOverrides ?? {})) {
    const [teeId, basketId] = key.split(':');
    if (teeId && basketId && teeIds.has(teeId) && basketIds.has(basketId) && isHoleElevation(elev)) {
      cleanedElevations[key] = elev;
    }
  }
  const cleanedDisabled = Array.from(
    new Set(
      (hole.disabledCombinations ?? []).filter((key) => {
        const [teeId, basketId] = key.split(':');
        return Boolean(teeId && basketId && teeIds.has(teeId) && basketIds.has(basketId));
      }),
    ),
  );
  const next: CourseHole = { ...hole, parOverrides: cleaned };
  if (Object.keys(cleanedDistances).length > 0) next.distanceOverrides = cleanedDistances;
  else delete next.distanceOverrides;
  if (Object.keys(cleanedElevations).length > 0) next.elevationOverrides = cleanedElevations;
  else delete next.elevationOverrides;
  if (cleanedDisabled.length > 0) next.disabledCombinations = cleanedDisabled;
  else delete next.disabledCombinations;
  return next;
}

export function cloneCourse(course: Course): Course {
  return {
    ...course,
    holes: course.holes.map((hole) => ({
      ...hole,
      tees: hole.tees.map((t) => ({ ...t })),
      baskets: hole.baskets.map((b) => ({ ...b })),
      parOverrides: { ...hole.parOverrides },
      ...(hole.distanceOverrides ? { distanceOverrides: { ...hole.distanceOverrides } } : {}),
      ...(hole.elevationOverrides ? { elevationOverrides: { ...hole.elevationOverrides } } : {}),
      ...(hole.disabledCombinations && hole.disabledCombinations.length > 0
        ? { disabledCombinations: [...hole.disabledCombinations] }
        : {}),
    })),
  };
}

// Bundled fictional sample course with multiple tees, basket positions, par override, and notes
// so players can immediately try both fixed layouts and per-hole randomization offline.
export const sampleCourse: Course = {
  schemaVersion: 1,
  id: 'e4ee87c5-7581-455e-a728-17b2a0a8f64a',
  name: 'Practice Pines',
  city: 'Sample Park',
  region: '',
  country: '',
  locationNote: 'Bundled 3-hole practice course with multiple tees and baskets.',
  revision: 1,
  sample: true,
  intendedHoleCount: 3,
  createdAt: '2026-09-16T00:00:00.000Z',
  updatedAt: '2026-09-16T00:00:00.000Z',
  holes: [
    {
      id: 'ac2c6e03-d874-4244-8efb-4a80b4b495b1',
      number: 1,
      label: 'Pine tunnel',
      defaultPar: 3,
      defaultDistance: 275,
      defaultElevation: 'flat',
      tees: [
        { id: 'fb418395-da76-48ac-aadc-3f0940058421', label: 'Short' },
        { id: 'fb418395-da76-48ac-aadc-3f0940058431', label: 'Long' },
      ],
      baskets: [
        { id: 'dc3cd704-bd6e-4721-a58d-780c32162701', label: 'Short' },
        { id: 'dc3cd704-bd6e-4721-a58d-780c32162711', label: 'Long' },
      ],
      movableBaskets: false,
      parOverrides: {
        'fb418395-da76-48ac-aadc-3f0940058431:dc3cd704-bd6e-4721-a58d-780c32162711': 4,
      },
      distanceOverrides: {
        'fb418395-da76-48ac-aadc-3f0940058431:dc3cd704-bd6e-4721-a58d-780c32162711': 415,
      },
      elevationOverrides: {
        'fb418395-da76-48ac-aadc-3f0940058431:dc3cd704-bd6e-4721-a58d-780c32162711': 'uphill',
      },
      obNotes: '',
      playProcedure: 'Mando left of the marked pine off the tee. Missed mando proceeds to drop zone with penalty.',
      notes: '',
    },
    {
      id: 'ac2c6e03-d874-4244-8efb-4a80b4b495b2',
      number: 2,
      label: 'Meadow bend',
      defaultPar: 4,
      tees: [
        { id: 'fb418395-da76-48ac-aadc-3f0940058422', label: 'Long' },
        { id: 'fb418395-da76-48ac-aadc-3f0940058432', label: 'Short' },
      ],
      baskets: [
        { id: 'dc3cd704-bd6e-4721-a58d-780c32162702', label: 'Middle' },
        { id: 'dc3cd704-bd6e-4721-a58d-780c32162712', label: 'Short' },
        { id: 'dc3cd704-bd6e-4721-a58d-780c32162722', label: 'Long' },
      ],
      movableBaskets: true,
      parOverrides: {
        'fb418395-da76-48ac-aadc-3f0940058432:dc3cd704-bd6e-4721-a58d-780c32162712': 3,
      },
      obNotes: 'Paved path and beyond right of the fairway is OB.',
      playProcedure: 'Standard OB rules from last point in bounds. Watch for walkers on the path.',
      notes: '',
    },
    {
      id: 'ac2c6e03-d874-4244-8efb-4a80b4b495b3',
      number: 3,
      label: 'Home basket',
      defaultPar: 3,
      tees: [
        { id: 'fb418395-da76-48ac-aadc-3f0940058423', label: 'Short' },
        { id: 'fb418395-da76-48ac-aadc-3f0940058433', label: 'Long' },
      ],
      baskets: [
        { id: 'dc3cd704-bd6e-4721-a58d-780c32162703', label: 'Long' },
        { id: 'dc3cd704-bd6e-4721-a58d-780c32162713', label: 'Short' },
      ],
      movableBaskets: false,
      parOverrides: {},
      obNotes: '',
      playProcedure: '',
      notes: '',
    },
  ],
};

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidPosition(value: unknown): value is Position {
  return isObject(value) && typeof value.id === 'string' && value.id.length > 0 && typeof value.label === 'string';
}

export function decodeCourse(json: string): Course {
  const raw: unknown = JSON.parse(json);
  if (
    !isObject(raw) ||
    raw.schemaVersion !== 1 ||
    typeof raw.id !== 'string' ||
    !raw.id ||
    typeof raw.name !== 'string' ||
    typeof raw.city !== 'string' ||
    typeof raw.region !== 'string' ||
    typeof raw.country !== 'string' ||
    typeof raw.locationNote !== 'string' ||
    !Number.isSafeInteger(raw.revision) ||
    (raw.revision as number) < 1 ||
    (raw.sample !== undefined && raw.sample !== true) ||
    (raw.origin !== undefined && raw.origin !== 'local' && raw.origin !== 'shared') ||
    (raw.creatorId !== undefined && raw.creatorId !== null && typeof raw.creatorId !== 'string') ||
    (raw.downloadedAt !== undefined &&
      raw.downloadedAt !== null &&
      (typeof raw.downloadedAt !== 'string' || !Number.isFinite(Date.parse(raw.downloadedAt)))) ||
    !Number.isSafeInteger(raw.intendedHoleCount) ||
    (raw.intendedHoleCount as number) < 1 ||
    !Array.isArray(raw.holes) ||
    typeof raw.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(raw.createdAt)) ||
    typeof raw.updatedAt !== 'string' ||
    !Number.isFinite(Date.parse(raw.updatedAt))
  ) {
    throw new Error('The saved course cannot be read by this version of HyzerCaddy.');
  }

  const holeIds = new Set<string>();
  for (const hole of raw.holes) {
    if (
      !isObject(hole) ||
      typeof hole.id !== 'string' ||
      !hole.id ||
      holeIds.has(hole.id) ||
      !Number.isSafeInteger(hole.number) ||
      (hole.number as number) < 1 ||
      typeof hole.label !== 'string' ||
      !Number.isSafeInteger(hole.defaultPar) ||
      (hole.defaultPar as number) < 1 ||
      !Array.isArray(hole.tees) ||
      !hole.tees.every(isValidPosition) ||
      !Array.isArray(hole.baskets) ||
      !hole.baskets.every(isValidPosition) ||
      typeof hole.movableBaskets !== 'boolean' ||
      !isObject(hole.parOverrides) ||
      (hole.obNotes !== undefined && typeof hole.obNotes !== 'string') ||
      (hole.playProcedure !== undefined && typeof hole.playProcedure !== 'string') ||
      typeof hole.notes !== 'string'
    ) {
      throw new Error('The saved course contains invalid hole data.');
    }
    holeIds.add(hole.id);
    const teeIds = new Set((hole.tees as Position[]).map((t) => t.id));
    const basketIds = new Set((hole.baskets as Position[]).map((b) => b.id));
    if (teeIds.size !== hole.tees.length || basketIds.size !== hole.baskets.length) {
      throw new Error('The saved course contains duplicate tee or basket IDs.');
    }
    for (const par of Object.values(hole.parOverrides)) {
      if (!Number.isSafeInteger(par) || (par as number) < 1) {
        throw new Error('The saved course contains an invalid par override.');
      }
    }
  }

  return {
    ...(raw as Course),
    ...(raw.distanceUnit === 'm' || raw.distanceUnit === 'ft'
      ? { distanceUnit: raw.distanceUnit }
      : {}),
    holes: (raw.holes as CourseHole[]).map((hole) => {
      const cleanDistOverrides: Record<string, number> = {};
      if (isObject(hole.distanceOverrides)) {
        for (const [k, v] of Object.entries(hole.distanceOverrides)) {
          if (typeof v === 'number' && Number.isSafeInteger(v) && v >= 1 && v <= 9999) {
            cleanDistOverrides[k] = v;
          }
        }
      }
      const cleanElevOverrides: Record<string, HoleElevation> = {};
      if (isObject(hole.elevationOverrides)) {
        for (const [k, v] of Object.entries(hole.elevationOverrides)) {
          if (isHoleElevation(v)) cleanElevOverrides[k] = v;
        }
      }
      const normalized: CourseHole = {
        ...hole,
        obNotes: hole.obNotes ?? '',
        playProcedure: hole.playProcedure ?? '',
      };
      if (
        typeof hole.defaultDistance === 'number' &&
        Number.isSafeInteger(hole.defaultDistance) &&
        hole.defaultDistance >= 1 &&
        hole.defaultDistance <= 9999
      ) {
        normalized.defaultDistance = hole.defaultDistance;
      } else {
        delete normalized.defaultDistance;
      }
      if (isHoleElevation(hole.defaultElevation)) {
        normalized.defaultElevation = hole.defaultElevation;
      } else {
        delete normalized.defaultElevation;
      }
      if (Object.keys(cleanDistOverrides).length > 0) {
        normalized.distanceOverrides = cleanDistOverrides;
      } else {
        delete normalized.distanceOverrides;
      }
      if (Object.keys(cleanElevOverrides).length > 0) {
        normalized.elevationOverrides = cleanElevOverrides;
      } else {
        delete normalized.elevationOverrides;
      }
      const teeIdSet = new Set(hole.tees.map((t) => t.id));
      const basketIdSet = new Set(hole.baskets.map((b) => b.id));
      const cleanDisabled = Array.isArray(hole.disabledCombinations)
        ? Array.from(
            new Set(
              hole.disabledCombinations.filter((k): k is string => {
                if (typeof k !== 'string') return false;
                const [tId, bId] = k.split(':');
                return Boolean(tId && bId && teeIdSet.has(tId) && basketIdSet.has(bId));
              }),
            ),
          )
        : [];
      if (cleanDisabled.length > 0) {
        normalized.disabledCombinations = cleanDisabled;
      } else {
        delete normalized.disabledCombinations;
      }
      return normalized;
    }),
  };
}
