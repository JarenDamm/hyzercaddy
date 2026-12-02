import type { Course } from './course.ts';

export type LayoutHoleEntry = {
  id: string;
  holeId: string;
  teeId: string;
  basketId: string;
};

export type PredefinedLayout = {
  schemaVersion: 1;
  id: string;
  courseId: string;
  name: string;
  holes: LayoutHoleEntry[];
  createdAt: string;
  updatedAt: string;
};

export type BrokenLayoutEntry = {
  entryId: string;
  index: number;
  holeId: string;
  missingHole: boolean;
  missingTee: boolean;
  missingBasket: boolean;
};

export type LayoutInspection = {
  isEmpty: boolean;
  missingName: boolean;
  needsRepair: boolean;
  canStart: boolean;
  brokenEntries: BrokenLayoutEntry[];
};

export function createLayoutFromCourse(
  course: Course,
  name: string,
  preset: 'first' | 'last',
  newId: () => string,
  now = new Date(),
): PredefinedLayout {
  const timestamp = now.toISOString();
  const holes: LayoutHoleEntry[] = [];
  for (const hole of course.holes) {
    if (!hole.tees.length || !hole.baskets.length) continue;
    const tee = preset === 'first' ? hole.tees[0]! : hole.tees[hole.tees.length - 1]!;
    const basket = preset === 'first' ? hole.baskets[0]! : hole.baskets[hole.baskets.length - 1]!;
    holes.push({
      id: newId(),
      holeId: hole.id,
      teeId: tee.id,
      basketId: basket.id,
    });
  }
  return {
    schemaVersion: 1,
    id: newId(),
    courseId: course.id,
    name: name.trim(),
    holes,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
}

export function cloneLayout(layout: PredefinedLayout): PredefinedLayout {
  return {
    ...layout,
    holes: layout.holes.map((entry) => ({ ...entry })),
  };
}

export function inspectLayoutAgainstCourse(
  layout: PredefinedLayout,
  course: Course,
): LayoutInspection {
  const holeMap = new Map(course.holes.map((hole) => [hole.id, hole]));
  const brokenEntries: BrokenLayoutEntry[] = [];

  for (let i = 0; i < layout.holes.length; i++) {
    const entry = layout.holes[i]!;
    const hole = holeMap.get(entry.holeId);
    if (!hole) {
      brokenEntries.push({
        entryId: entry.id,
        index: i,
        holeId: entry.holeId,
        missingHole: true,
        missingTee: true,
        missingBasket: true,
      });
      continue;
    }
    const missingTee = !hole.tees.some((t) => t.id === entry.teeId);
    const missingBasket = !hole.baskets.some((b) => b.id === entry.basketId);
    if (missingTee || missingBasket) {
      brokenEntries.push({
        entryId: entry.id,
        index: i,
        holeId: entry.holeId,
        missingHole: false,
        missingTee,
        missingBasket,
      });
    }
  }

  const isEmpty = layout.holes.length === 0;
  const missingName = layout.name.trim().length === 0;
  const needsRepair = brokenEntries.length > 0;
  const canStart = !isEmpty && !missingName && !needsRepair && layout.courseId === course.id;

  return {
    isEmpty,
    missingName,
    needsRepair,
    canStart,
    brokenEntries,
  };
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function decodeLayout(json: string): PredefinedLayout {
  const raw: unknown = JSON.parse(json);
  if (
    !isObject(raw) ||
    raw.schemaVersion !== 1 ||
    typeof raw.id !== 'string' ||
    !raw.id ||
    typeof raw.courseId !== 'string' ||
    !raw.courseId ||
    typeof raw.name !== 'string' ||
    !Array.isArray(raw.holes) ||
    typeof raw.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(raw.createdAt)) ||
    typeof raw.updatedAt !== 'string' ||
    !Number.isFinite(Date.parse(raw.updatedAt))
  ) {
    throw new Error('The saved layout cannot be read by this version of HyzerCaddy.');
  }

  const entryIds = new Set<string>();
  for (const entry of raw.holes) {
    if (
      !isObject(entry) ||
      typeof entry.id !== 'string' ||
      !entry.id ||
      entryIds.has(entry.id) ||
      typeof entry.holeId !== 'string' ||
      !entry.holeId ||
      typeof entry.teeId !== 'string' ||
      !entry.teeId ||
      typeof entry.basketId !== 'string' ||
      !entry.basketId
    ) {
      throw new Error('The saved layout contains invalid hole references.');
    }
    entryIds.add(entry.id);
  }

  return raw as PredefinedLayout;
}
