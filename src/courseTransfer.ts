import { deflateRaw, inflateRaw } from 'pako';
import {
  comboKey,
  decodeCourse,
  isHoleElevation,
  type Course,
  type CourseHole,
  type HoleElevation,
  type Position,
} from './course.ts';
import { decodeLayout, type PredefinedLayout } from './layout.ts';

export const COURSE_TRANSFER_PREFIX = 'HC1:';
// QR Level L supports up to 2,953 bytes; capping at 1,800 keeps modules large enough for fast phone scanning.
export const MAX_QR_PAYLOAD_LENGTH = 1800;

export type EncodedCourseTransfer = {
  code: string;
  length: number;
  fitsQr: boolean;
  layoutCount: number;
};

export type DecodedCourseTransferBundle = {
  course: Course;
  layouts: PredefinedLayout[];
};

type CompactParOverride = [number, number, number];
// [label, defaultPar, teeLabels, basketLabels, movable(0|1), parOverrides?, obNotes?, playProcedure?, legacyNotes?]
type CompactHole = [
  string,
  number,
  string[],
  string[],
  0 | 1,
  CompactParOverride[]?,
  string?,
  string?,
  string?,
];

// [holeIdx, teeIdx, basketIdx]
type CompactLayoutHole = [number, number, number];
// [layoutName, holeTuples]
type CompactLayout = [string, CompactLayoutHole[]];
// [defaultDistance|null, defaultElevation('f'|'u'|'d')|null, distanceOverrides?, elevationOverrides?]
type CompactHoleDistanceMeta = [
  number | null,
  'f' | 'u' | 'd' | null,
  [number, number, number][]?,
  [number, number, 'f' | 'u' | 'd'][]?,
];

type CompactCourse = {
  v: 1;
  n: string;
  i: number;
  c?: string;
  r?: string;
  k?: string;
  l?: string;
  u?: 'm';
  h: CompactHole[];
  dm?: (CompactHoleDistanceMeta | null)[];
  dc?: ([number, number][] | null)[];
  ly?: CompactLayout[];
};

function encodeElevationCode(el: HoleElevation | null | undefined): 'f' | 'u' | 'd' | null {
  return el === 'uphill' ? 'u' : el === 'downhill' ? 'd' : el === 'flat' ? 'f' : null;
}

function decodeElevationCode(code: unknown): HoleElevation | null {
  return code === 'u' ? 'uphill' : code === 'd' ? 'downhill' : code === 'f' ? 'flat' : null;
}

const B64_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const B64_LOOKUP = new Uint8Array(128).fill(255);
for (let i = 0; i < B64_ALPHABET.length; i++) {
  B64_LOOKUP[B64_ALPHABET.charCodeAt(i)] = i;
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let out = '';
  let i = 0;
  for (; i + 2 < bytes.length; i += 3) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8) | bytes[i + 2]!;
    out +=
      B64_ALPHABET[(n >> 18) & 63]! +
      B64_ALPHABET[(n >> 12) & 63]! +
      B64_ALPHABET[(n >> 6) & 63]! +
      B64_ALPHABET[n & 63]!;
  }
  const rem = bytes.length - i;
  if (rem === 1) {
    const n = bytes[i]! << 16;
    out += B64_ALPHABET[(n >> 18) & 63]! + B64_ALPHABET[(n >> 12) & 63]!;
  } else if (rem === 2) {
    const n = (bytes[i]! << 16) | (bytes[i + 1]! << 8);
    out +=
      B64_ALPHABET[(n >> 18) & 63]! +
      B64_ALPHABET[(n >> 12) & 63]! +
      B64_ALPHABET[(n >> 6) & 63]!;
  }
  return out;
}

function base64UrlToBytes(input: string): Uint8Array {
  const cleaned = input.replace(/=+$/g, '');
  const len = cleaned.length;
  if (len % 4 === 1) {
    throw new Error('Course share code is incomplete or corrupted.');
  }
  const outLen = Math.floor((len * 3) / 4);
  const out = new Uint8Array(outLen);
  let outIdx = 0;

  for (let i = 0; i < len; i += 4) {
    const c0 = cleaned.charCodeAt(i);
    const c1 = cleaned.charCodeAt(i + 1);
    const c2 = i + 2 < len ? cleaned.charCodeAt(i + 2) : -1;
    const c3 = i + 3 < len ? cleaned.charCodeAt(i + 3) : -1;

    const v0 = c0 < 128 ? B64_LOOKUP[c0]! : 255;
    const v1 = c1 < 128 ? B64_LOOKUP[c1]! : 255;
    const v2 = c2 === -1 ? 0 : c2 < 128 ? B64_LOOKUP[c2]! : 255;
    const v3 = c3 === -1 ? 0 : c3 < 128 ? B64_LOOKUP[c3]! : 255;
    if (v0 === 255 || v1 === 255 || v2 === 255 || v3 === 255) {
      throw new Error('Course share code contains invalid characters.');
    }

    const n = (v0 << 18) | (v1 << 12) | (v2 << 6) | v3;
    out[outIdx++] = (n >> 16) & 255;
    if (c2 !== -1) out[outIdx++] = (n >> 8) & 255;
    if (c3 !== -1) out[outIdx++] = n & 255;
  }
  return out;
}

function utf8Encode(text: string): Uint8Array {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text);
  }
  const encoded = unescape(encodeURIComponent(text));
  const bytes = new Uint8Array(encoded.length);
  for (let i = 0; i < encoded.length; i++) bytes[i] = encoded.charCodeAt(i);
  return bytes;
}

function utf8Decode(bytes: Uint8Array): string {
  if (typeof TextDecoder !== 'undefined') {
    return new TextDecoder().decode(bytes);
  }
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]!);
  return decodeURIComponent(escape(binary));
}

export function encodeCourseTransfer(
  course: Course,
  layouts: readonly PredefinedLayout[] = [],
): EncodedCourseTransfer {
  const holeIndexById = new Map<string, number>();
  const teeIndexByHole = new Map<string, Map<string, number>>();
  const basketIndexByHole = new Map<string, Map<string, number>>();

  const compactHoles: CompactHole[] = course.holes.map((hole, holeIdx) => {
    holeIndexById.set(hole.id, holeIdx);
    const teeIndex = new Map(hole.tees.map((t, idx) => [t.id, idx]));
    const basketIndex = new Map(hole.baskets.map((b, idx) => [b.id, idx]));
    teeIndexByHole.set(hole.id, teeIndex);
    basketIndexByHole.set(hole.id, basketIndex);

    const overrides: CompactParOverride[] = [];
    for (const [key, par] of Object.entries(hole.parOverrides)) {
      const [teeId, basketId] = key.split(':');
      const tIdx = teeId ? teeIndex.get(teeId) : undefined;
      const bIdx = basketId ? basketIndex.get(basketId) : undefined;
      if (tIdx !== undefined && bIdx !== undefined && Number.isSafeInteger(par) && par >= 1) {
        overrides.push([tIdx, bIdx, par]);
      }
    }

    const tuple: CompactHole = [
      hole.label,
      hole.defaultPar,
      hole.tees.map((t) => t.label),
      hole.baskets.map((b) => b.label),
      hole.movableBaskets ? 1 : 0,
    ];
    if (
      overrides.length > 0 ||
      hole.obNotes.length > 0 ||
      hole.playProcedure.length > 0 ||
      hole.notes.length > 0
    ) {
      tuple.push(overrides);
    }
    if (hole.obNotes.length > 0 || hole.playProcedure.length > 0 || hole.notes.length > 0) {
      tuple.push(hole.obNotes);
    }
    if (hole.playProcedure.length > 0 || hole.notes.length > 0) {
      tuple.push(hole.playProcedure);
    }
    if (hole.notes.length > 0) {
      tuple.push(hole.notes);
    }
    return tuple;
  });

  const compactLayouts: CompactLayout[] = [];
  for (const layout of layouts) {
    if (layout.courseId !== course.id) continue;
    const trimmedName = layout.name.trim();
    if (!trimmedName || layout.holes.length === 0) continue;
    const compactEntries: CompactLayoutHole[] = [];
    for (const entry of layout.holes) {
      const hIdx = holeIndexById.get(entry.holeId);
      const tIdx = teeIndexByHole.get(entry.holeId)?.get(entry.teeId);
      const bIdx = basketIndexByHole.get(entry.holeId)?.get(entry.basketId);
      if (hIdx !== undefined && tIdx !== undefined && bIdx !== undefined) {
        compactEntries.push([hIdx, tIdx, bIdx]);
      }
    }
    if (compactEntries.length > 0) {
      compactLayouts.push([trimmedName, compactEntries]);
    }
  }

  const compactDistanceMeta: (CompactHoleDistanceMeta | null)[] = [];
  let hasAnyDistanceMeta = false;
  for (const hole of course.holes) {
    const teeIndex = teeIndexByHole.get(hole.id) ?? new Map<string, number>();
    const basketIndex = basketIndexByHole.get(hole.id) ?? new Map<string, number>();
    const defDist =
      typeof hole.defaultDistance === 'number' &&
      Number.isSafeInteger(hole.defaultDistance) &&
      hole.defaultDistance >= 1
        ? hole.defaultDistance
        : null;
    const defElev = encodeElevationCode(hole.defaultElevation);
    const distOv: [number, number, number][] = [];
    for (const [key, dist] of Object.entries(hole.distanceOverrides ?? {})) {
      const [teeId, basketId] = key.split(':');
      const tIdx = teeId ? teeIndex.get(teeId) : undefined;
      const bIdx = basketId ? basketIndex.get(basketId) : undefined;
      if (tIdx !== undefined && bIdx !== undefined && Number.isSafeInteger(dist) && dist >= 1) {
        distOv.push([tIdx, bIdx, dist]);
      }
    }
    const elevOv: [number, number, 'f' | 'u' | 'd'][] = [];
    for (const [key, elev] of Object.entries(hole.elevationOverrides ?? {})) {
      const [teeId, basketId] = key.split(':');
      const tIdx = teeId ? teeIndex.get(teeId) : undefined;
      const bIdx = basketId ? basketIndex.get(basketId) : undefined;
      const code = encodeElevationCode(elev);
      if (tIdx !== undefined && bIdx !== undefined && code) {
        elevOv.push([tIdx, bIdx, code]);
      }
    }
    if (defDist !== null || defElev !== null || distOv.length > 0 || elevOv.length > 0) {
      hasAnyDistanceMeta = true;
      const entry: CompactHoleDistanceMeta = [defDist, defElev];
      if (distOv.length > 0 || elevOv.length > 0) entry.push(distOv);
      if (elevOv.length > 0) entry.push(elevOv);
      compactDistanceMeta.push(entry);
    } else {
      compactDistanceMeta.push(null);
    }
  }

  let hasAnyDisabledCombos = false;
  const compactDisabledCombos: ([number, number][] | null)[] = course.holes.map((hole) => {
    const teeIndex = new Map(hole.tees.map((t, idx) => [t.id, idx]));
    const basketIndex = new Map(hole.baskets.map((b, idx) => [b.id, idx]));
    const disabledPairs: [number, number][] = [];
    for (const key of hole.disabledCombinations ?? []) {
      const [teeId, basketId] = key.split(':');
      const tIdx = teeId ? teeIndex.get(teeId) : undefined;
      const bIdx = basketId ? basketIndex.get(basketId) : undefined;
      if (tIdx !== undefined && bIdx !== undefined) {
        disabledPairs.push([tIdx, bIdx]);
      }
    }
    if (disabledPairs.length > 0) {
      hasAnyDisabledCombos = true;
      return disabledPairs;
    }
    return null;
  });

  const payload: CompactCourse = {
    v: 1,
    n: course.name,
    i: course.intendedHoleCount,
    ...(course.city ? { c: course.city } : {}),
    ...(course.region ? { r: course.region } : {}),
    ...(course.country ? { k: course.country } : {}),
    ...(course.locationNote ? { l: course.locationNote } : {}),
    ...(course.distanceUnit === 'm' ? { u: 'm' as const } : {}),
    h: compactHoles,
    ...(hasAnyDistanceMeta ? { dm: compactDistanceMeta } : {}),
    ...(hasAnyDisabledCombos ? { dc: compactDisabledCombos } : {}),
    ...(compactLayouts.length > 0 ? { ly: compactLayouts } : {}),
  };

  const jsonBytes = utf8Encode(JSON.stringify(payload));
  const compressed = deflateRaw(jsonBytes, { level: 9 });
  const code = `${COURSE_TRANSFER_PREFIX}${bytesToBase64Url(compressed)}`;
  return {
    code,
    length: code.length,
    fitsQr: code.length <= MAX_QR_PAYLOAD_LENGTH,
    layoutCount: compactLayouts.length,
  };
}

function assignFreshCourseIds(course: Course, newId: () => string, now: Date): Course {
  const timestamp = now.toISOString();
  const holes: CourseHole[] = course.holes.map((hole, idx) => {
    const teeMap = new Map<string, string>();
    const basketMap = new Map<string, string>();
    const tees: Position[] = hole.tees.map((t) => {
      const id = newId();
      teeMap.set(t.id, id);
      return { id, label: t.label };
    });
    const baskets: Position[] = hole.baskets.map((b) => {
      const id = newId();
      basketMap.set(b.id, id);
      return { id, label: b.label };
    });
    const parOverrides: Record<string, number> = {};
    for (const [key, par] of Object.entries(hole.parOverrides)) {
      const [oldTee, oldBasket] = key.split(':');
      const nextTee = oldTee ? teeMap.get(oldTee) : undefined;
      const nextBasket = oldBasket ? basketMap.get(oldBasket) : undefined;
      if (nextTee && nextBasket) {
        parOverrides[comboKey(nextTee, nextBasket)] = par;
      }
    }
    const distanceOverrides: Record<string, number> = {};
    for (const [key, dist] of Object.entries(hole.distanceOverrides ?? {})) {
      const [oldTee, oldBasket] = key.split(':');
      const nextTee = oldTee ? teeMap.get(oldTee) : undefined;
      const nextBasket = oldBasket ? basketMap.get(oldBasket) : undefined;
      if (nextTee && nextBasket) {
        distanceOverrides[comboKey(nextTee, nextBasket)] = dist;
      }
    }
    const elevationOverrides: Record<string, HoleElevation> = {};
    for (const [key, elev] of Object.entries(hole.elevationOverrides ?? {})) {
      const [oldTee, oldBasket] = key.split(':');
      const nextTee = oldTee ? teeMap.get(oldTee) : undefined;
      const nextBasket = oldBasket ? basketMap.get(oldBasket) : undefined;
      if (nextTee && nextBasket && isHoleElevation(elev)) {
        elevationOverrides[comboKey(nextTee, nextBasket)] = elev;
      }
    }
    const disabledCombinations: string[] = [];
    for (const key of hole.disabledCombinations ?? []) {
      const [oldTee, oldBasket] = key.split(':');
      const nextTee = oldTee ? teeMap.get(oldTee) : undefined;
      const nextBasket = oldBasket ? basketMap.get(oldBasket) : undefined;
      if (nextTee && nextBasket) {
        disabledCombinations.push(comboKey(nextTee, nextBasket));
      }
    }
    return {
      ...hole,
      id: newId(),
      number: idx + 1,
      tees,
      baskets,
      parOverrides,
      ...(Object.keys(distanceOverrides).length > 0 ? { distanceOverrides } : {}),
      ...(Object.keys(elevationOverrides).length > 0 ? { elevationOverrides } : {}),
      ...(disabledCombinations.length > 0 ? { disabledCombinations } : {}),
    };
  });

  const imported: Course = {
    schemaVersion: 1,
    id: newId(),
    name: course.name,
    city: course.city,
    region: course.region,
    country: course.country,
    locationNote: course.locationNote,
    ...(course.distanceUnit ? { distanceUnit: course.distanceUnit } : {}),
    revision: 1,
    origin: 'local',
    intendedHoleCount: course.intendedHoleCount,
    holes,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  return decodeCourse(JSON.stringify(imported));
}

export function decodeCourseTransferBundle(
  rawInput: string,
  newId: () => string,
  now = new Date(),
): DecodedCourseTransferBundle {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    throw new Error('Paste a HyzerCaddy course code or scan a course QR code.');
  }

  // Allow direct raw Course JSON import as a fallback.
  if (trimmed.startsWith('{')) {
    const parsed = decodeCourse(trimmed);
    return { course: assignFreshCourseIds(parsed, newId, now), layouts: [] };
  }

  // Strip whitespace/linebreaks that messaging apps may insert when wrapping long codes.
  const compact = trimmed.replace(/\s+/g, '');
  if (!compact.startsWith(COURSE_TRANSFER_PREFIX)) {
    throw new Error('Not a valid HyzerCaddy course code (expected a code starting with HC1:).');
  }

  const encodedBody = compact.slice(COURSE_TRANSFER_PREFIX.length);
  if (!encodedBody) {
    throw new Error('Course share code is empty.');
  }

  let rawPayload: unknown;
  try {
    const compressed = base64UrlToBytes(encodedBody);
    const jsonBytes = inflateRaw(compressed);
    rawPayload = JSON.parse(utf8Decode(jsonBytes));
  } catch {
    throw new Error('Could not read that course code. Make sure the entire code was copied or scanned.');
  }

  if (
    typeof rawPayload !== 'object' ||
    rawPayload === null ||
    Array.isArray(rawPayload) ||
    (rawPayload as Record<string, unknown>).v !== 1 ||
    typeof (rawPayload as Record<string, unknown>).n !== 'string' ||
    !Number.isSafeInteger((rawPayload as Record<string, unknown>).i) ||
    !Array.isArray((rawPayload as Record<string, unknown>).h)
  ) {
    throw new Error('This course code format is not supported by this version of HyzerCaddy.');
  }

  const data = rawPayload as CompactCourse;
  const timestamp = now.toISOString();

  const holes: CourseHole[] = data.h.map((tuple, idx) => {
    if (!Array.isArray(tuple) || tuple.length < 5) {
      throw new Error('The course code contains invalid hole data.');
    }
    const [label, defaultPar, teeLabels, basketLabels, movable, rawOverrides, obNotes, playProcedure, notes] =
      tuple;
    if (
      typeof label !== 'string' ||
      !Number.isSafeInteger(defaultPar) ||
      defaultPar < 1 ||
      !Array.isArray(teeLabels) ||
      !Array.isArray(basketLabels)
    ) {
      throw new Error('The course code contains invalid hole details.');
    }

    const tees: Position[] = teeLabels.map((tLabel) => ({
      id: newId(),
      label: String(tLabel ?? ''),
    }));
    const baskets: Position[] = basketLabels.map((bLabel) => ({
      id: newId(),
      label: String(bLabel ?? ''),
    }));

    const parOverrides: Record<string, number> = {};
    if (Array.isArray(rawOverrides)) {
      for (const item of rawOverrides) {
        if (!Array.isArray(item) || item.length !== 3) continue;
        const [tIdx, bIdx, par] = item;
        const tee = typeof tIdx === 'number' ? tees[tIdx] : undefined;
        const basket = typeof bIdx === 'number' ? baskets[bIdx] : undefined;
        if (tee && basket && typeof par === 'number' && Number.isSafeInteger(par) && par >= 1) {
          parOverrides[comboKey(tee.id, basket.id)] = par;
        }
      }
    }

    const dm = Array.isArray(data.dm) ? data.dm[idx] : null;
    let defaultDistance: number | undefined;
    let defaultElevation: HoleElevation | undefined;
    const distanceOverrides: Record<string, number> = {};
    const elevationOverrides: Record<string, HoleElevation> = {};
    if (Array.isArray(dm)) {
      const [rawDist, rawElev, rawDistOv, rawElevOv] = dm;
      if (typeof rawDist === 'number' && Number.isSafeInteger(rawDist) && rawDist >= 1) {
        defaultDistance = rawDist;
      }
      const decodedElev = decodeElevationCode(rawElev);
      if (decodedElev) defaultElevation = decodedElev;
      if (Array.isArray(rawDistOv)) {
        for (const item of rawDistOv) {
          if (!Array.isArray(item) || item.length !== 3) continue;
          const [tIdx, bIdx, dist] = item;
          const tee = typeof tIdx === 'number' ? tees[tIdx] : undefined;
          const basket = typeof bIdx === 'number' ? baskets[bIdx] : undefined;
          if (tee && basket && typeof dist === 'number' && Number.isSafeInteger(dist) && dist >= 1) {
            distanceOverrides[comboKey(tee.id, basket.id)] = dist;
          }
        }
      }
      if (Array.isArray(rawElevOv)) {
        for (const item of rawElevOv) {
          if (!Array.isArray(item) || item.length !== 3) continue;
          const [tIdx, bIdx, code] = item;
          const tee = typeof tIdx === 'number' ? tees[tIdx] : undefined;
          const basket = typeof bIdx === 'number' ? baskets[bIdx] : undefined;
          const elev = decodeElevationCode(code);
          if (tee && basket && elev) {
            elevationOverrides[comboKey(tee.id, basket.id)] = elev;
          }
        }
      }
    }

    const rawDc = Array.isArray(data.dc) ? data.dc[idx] : null;
    const disabledCombinations: string[] = [];
    if (Array.isArray(rawDc)) {
      for (const pair of rawDc) {
        if (!Array.isArray(pair) || pair.length !== 2) continue;
        const [tIdx, bIdx] = pair;
        const tee = typeof tIdx === 'number' ? tees[tIdx] : undefined;
        const basket = typeof bIdx === 'number' ? baskets[bIdx] : undefined;
        if (tee && basket) {
          disabledCombinations.push(comboKey(tee.id, basket.id));
        }
      }
    }

    return {
      id: newId(),
      number: idx + 1,
      label,
      defaultPar,
      ...(defaultDistance !== undefined ? { defaultDistance } : {}),
      ...(defaultElevation !== undefined ? { defaultElevation } : {}),
      tees,
      baskets,
      movableBaskets: movable === 1,
      parOverrides,
      ...(Object.keys(distanceOverrides).length > 0 ? { distanceOverrides } : {}),
      ...(Object.keys(elevationOverrides).length > 0 ? { elevationOverrides } : {}),
      ...(disabledCombinations.length > 0 ? { disabledCombinations } : {}),
      obNotes: typeof obNotes === 'string' ? obNotes : '',
      playProcedure: typeof playProcedure === 'string' ? playProcedure : '',
      notes: typeof notes === 'string' ? notes : '',
    };
  });

  const rawCourse: Course = {
    schemaVersion: 1,
    id: newId(),
    name: data.n,
    city: typeof data.c === 'string' ? data.c : '',
    region: typeof data.r === 'string' ? data.r : '',
    country: typeof data.k === 'string' ? data.k : '',
    locationNote: typeof data.l === 'string' ? data.l : '',
    ...(data.u === 'm' ? { distanceUnit: 'm' as const } : {}),
    revision: 1,
    origin: 'local',
    intendedHoleCount: data.i,
    holes,
    createdAt: timestamp,
    updatedAt: timestamp,
  };

  const course = decodeCourse(JSON.stringify(rawCourse));

  const layouts: PredefinedLayout[] = [];
  if (Array.isArray(data.ly)) {
    for (const rawLayout of data.ly) {
      if (!Array.isArray(rawLayout) || rawLayout.length !== 2) continue;
      const [layoutName, rawEntries] = rawLayout;
      if (typeof layoutName !== 'string' || !layoutName.trim() || !Array.isArray(rawEntries)) {
        continue;
      }
      const remappedHoles: PredefinedLayout['holes'] = [];
      for (const entry of rawEntries) {
        if (!Array.isArray(entry) || entry.length !== 3) continue;
        const [hIdx, tIdx, bIdx] = entry;
        const hole = typeof hIdx === 'number' ? course.holes[hIdx] : undefined;
        const tee = hole && typeof tIdx === 'number' ? hole.tees[tIdx] : undefined;
        const basket = hole && typeof bIdx === 'number' ? hole.baskets[bIdx] : undefined;
        if (hole && tee && basket) {
          remappedHoles.push({
            id: newId(),
            holeId: hole.id,
            teeId: tee.id,
            basketId: basket.id,
          });
        }
      }
      if (remappedHoles.length > 0) {
        const candidate: PredefinedLayout = {
          schemaVersion: 1,
          id: newId(),
          courseId: course.id,
          name: layoutName.trim(),
          holes: remappedHoles,
          createdAt: timestamp,
          updatedAt: timestamp,
        };
        try {
          layouts.push(decodeLayout(JSON.stringify(candidate)));
        } catch {
          /* Skip malformed layout entry while still importing the valid course. */
        }
      }
    }
  }

  return { course, layouts };
}

export function decodeCourseTransfer(
  rawInput: string,
  newId: () => string,
  now = new Date(),
): Course {
  return decodeCourseTransferBundle(rawInput, newId, now).course;
}
