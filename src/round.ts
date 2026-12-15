import {
  courseReadiness,
  isCombinationPlayable,
  isHoleElevation,
  normalizeRandomLayoutCode,
  parseRandomLayoutCode,
  playableCombinationsForHole,
  resolveCombinationPar,
  rollCourseLayoutFromCode,
  sampleCourse,
  type Course,
  type DistanceUnit,
  type HoleElevation,
  type Position,
} from './course.ts';
import { inspectLayoutAgainstCourse, type PredefinedLayout } from './layout.ts';

export type { Position };
export { sampleCourse };

export type Score = number | 'skipped' | null;
export type SoloRule = 'mulligan' | 'two-throws';
export type RoundFormat = 'singles' | 'doubles';
export type Player = {
  id: string;
  name: string;
  members?: string[];
  soloRule?: SoloRule;
};
export type DoublesTeamInput = {
  members: string[];
  name?: string;
  soloRule?: SoloRule;
};
export type RoundMode = 'fixed' | 'random';
export type RoundStatus = 'active' | 'finished';

export type FairwayResult = 'hit' | 'miss';
export type PuttResult = 'made' | 'miss';

export type HolePlayerStats = {
  fairway?: FairwayResult | null;
  c1Putt?: PuttResult | null;
  c2Putt?: PuttResult | null;
  obCount?: number;
};

export type RoundThrowStats = {
  fairwayHits: number;
  fairwayAttempts: number;
  fairwayPct: number | null;
  c1Makes: number;
  c1Attempts: number;
  c1Pct: number | null;
  c2Makes: number;
  c2Attempts: number;
  c2Pct: number | null;
  obTotal: number;
  obHoles: number;
  holesWithStats: number;
};

export type RoundHole = {
  id: string;
  courseHoleId?: string;
  number: number;
  label: string;
  obNotes: string;
  playProcedure: string;
  notes: string;
  defaultPar: number;
  parOverrides: Record<string, number>;
  defaultDistance?: number | null;
  defaultElevation?: HoleElevation | null;
  distanceOverrides?: Record<string, number>;
  elevationOverrides?: Record<string, HoleElevation>;
  disabledCombinations?: string[];
  tees: Position[];
  baskets: Position[];
  movableBaskets: boolean;
  availableBasketIds: string[];
  tee: Position | null;
  basket: Position | null;
  plannedBasket: Position | null;
  substituted: boolean;
  manualOverride: boolean;
  par: number;
  parAdjusted: boolean;
  groupSkipped: boolean;
  scores: Record<string, Score>;
  stats?: Record<string, HolePlayerStats>;
};

export type CtpReport = {
  id: string;
  holeIndex: number;
  holeNumber: number;
  playerName: string;
  recordedAt: string;
};

export type RoundLiveLeagueLink = {
  eventId: string;
  eventCode: string;
  format: 'doubles' | 'bag-tags';
  title: string;
  cardId: string;
  cardIndex: number;
  startingHoleNumber: number;
  scorekeeperCode: string;
  clientVersion: number;
};

export type RoundSideGame =
  | { type: 'skins'; skinValue: number }
  | { type: 'match-play' };

export type Round = {
  schemaVersion: 2;
  id: string;
  status: RoundStatus;
  mode: RoundMode;
  format: RoundFormat;
  createdAt: string;
  finishedAt: string | null;
  course: { id: string; name: string; revision: number; sample?: true };
  layout: { id: string; name: string } | null;
  players: Player[];
  holes: RoundHole[];
  startingHole: number;
  currentHole: number;
  ctpHoleIndices: number[];
  ctpReports: CtpReport[];
  liveLeague?: RoundLiveLeagueLink | null;
  sideGame?: RoundSideGame | null;
  bonusAceHoleIndex?: number | null;
  trackStats?: boolean;
  distanceUnit?: DistanceUnit;
  randomLayoutCode?: string;
  layoutLocked?: boolean;
};

export type PreRolledHoleInput = {
  holeId: string;
  teeId: string;
  basketId: string;
};

export type CreateRoundOptions = {
  course: Course;
  names: string[];
  mode: RoundMode;
  format?: RoundFormat;
  teams?: DoublesTeamInput[];
  startingHole?: number;
  ctpHoleIndices?: number[];
  liveLeague?: RoundLiveLeagueLink | null;
  sideGame?: RoundSideGame | null;
  bonusAceHoleIndex?: number | null;
  trackStats?: boolean;
  randomLayoutCode?: string;
  preRolledSelections?: PreRolledHoleInput[];
  layoutLocked?: boolean;
  newId: () => string;
  now?: Date;
};

export type CreateRoundFromLayoutOptions = {
  course: Course;
  layout: PredefinedLayout;
  names: string[];
  format?: RoundFormat;
  teams?: DoublesTeamInput[];
  startingHole?: number;
  ctpHoleIndices?: number[];
  liveLeague?: RoundLiveLeagueLink | null;
  sideGame?: RoundSideGame | null;
  bonusAceHoleIndex?: number | null;
  trackStats?: boolean;
  newId: () => string;
  now?: Date;
};

export type RoundScoreStats = {
  aces: number;
  eaglesOrBetter: number;
  birdies: number;
  pars: number;
  bogeys: number;
  doubleBogeyPlus: number;
  played: number;
};

export type TeeOrderResult = {
  orderedPlayerIds: string[];
  boxPlayerId: string | null;
  hasScoreBasedOrder: boolean;
};

export function formatTeamName(members: string[]): string {
  return members.map((m) => m.trim()).filter(Boolean).join(' & ');
}

export function formatSoloRuleLabel(rule: SoloRule): string {
  return rule === 'two-throws' ? '2 throws / lie' : '1 mulligan / hole';
}

function shufflePool<T>(items: readonly T[], rng: () => number): T[] {
  const pool = [...items];
  for (let i = pool.length - 1; i > 0; i--) {
    const raw = rng();
    const clamped = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999999) : 0;
    const j = Math.floor(clamped * (i + 1));
    const tmp = pool[i]!;
    pool[i] = pool[j]!;
    pool[j] = tmp;
  }
  return pool;
}

// Randomly pairs a roster into 2-player doubles teams via Fisher-Yates shuffle.
// For odd attendance, the solo player is selected randomly as part of the draw.
export function drawDoublesTeams(
  roster: string[],
  rng: () => number = Math.random,
): DoublesTeamInput[] {
  const cleaned = roster.map((name) => name.trim()).filter(Boolean);
  if (cleaned.length < 2) {
    throw new Error('Enter at least 2 players to form doubles teams.');
  }
  const pool = shufflePool(cleaned, rng);

  const teams: DoublesTeamInput[] = [];
  for (let i = 0; i < pool.length; i += 2) {
    const first = pool[i]!;
    const second = pool[i + 1];
    if (second) {
      teams.push({ members: [first, second] });
    } else {
      teams.push({ members: [first], soloRule: 'mulligan' });
    }
  }
  return teams;
}

// A/B skill-pool doubles draw: randomly pairs A-pool players with B-pool players, then randomly
// pairs any overflow from the larger pool. For odd total attendance, the solo player is still
// chosen randomly across ALL attendees before pairing (never organizer-picked).
export function drawPooledDoublesTeams(
  poolA: string[],
  poolB: string[],
  rng: () => number = Math.random,
): DoublesTeamInput[] {
  const cleanA = poolA.map((name) => name.trim()).filter(Boolean);
  const cleanB = poolB.map((name) => name.trim()).filter(Boolean);
  const total = cleanA.length + cleanB.length;
  if (total < 2) {
    throw new Error('Enter at least 2 players to form doubles teams.');
  }

  let soloName: string | null = null;
  let remainingA = [...cleanA];
  let remainingB = [...cleanB];

  if (total % 2 === 1) {
    const raw = rng();
    const clamped = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999999) : 0;
    const soloIdx = Math.floor(clamped * total);
    if (soloIdx < remainingA.length) {
      soloName = remainingA[soloIdx]!;
      remainingA = remainingA.filter((_, i) => i !== soloIdx);
    } else {
      const bIdx = soloIdx - remainingA.length;
      soloName = remainingB[bIdx]!;
      remainingB = remainingB.filter((_, i) => i !== bIdx);
    }
  }

  const shuffledA = shufflePool(remainingA, rng);
  const shuffledB = shufflePool(remainingB, rng);
  const teams: DoublesTeamInput[] = [];

  const crossPairs = Math.min(shuffledA.length, shuffledB.length);
  for (let i = 0; i < crossPairs; i++) {
    teams.push({ members: [shuffledA[i]!, shuffledB[i]!] });
  }

  const leftovers = [...shuffledA.slice(crossPairs), ...shuffledB.slice(crossPairs)];
  for (let i = 0; i < leftovers.length; i += 2) {
    const first = leftovers[i]!;
    const second = leftovers[i + 1];
    if (second) {
      teams.push({ members: [first, second] });
    } else if (!soloName) {
      soloName = first;
    }
  }

  if (soloName) {
    teams.push({ members: [soloName], soloRule: 'mulligan' });
  }
  return shufflePool(teams, rng);
}

function buildRoundPlayers(
  names: string[],
  format: RoundFormat,
  teams: DoublesTeamInput[] | undefined,
  newId: () => string,
): Player[] {
  if (format === 'doubles') {
    if (!teams || teams.length === 0) {
      throw new Error('Create or randomize at least one doubles team before starting.');
    }
    return teams.map((team) => {
      const members = team.members.map((m) => m.trim()).filter(Boolean);
      if (members.length < 1 || members.length > 2) {
        throw new Error('Each doubles team must have 1 or 2 players.');
      }
      const label = team.name?.trim() || formatTeamName(members);
      return {
        id: newId(),
        name: label,
        members,
        ...(members.length === 1 ? { soloRule: team.soloRule ?? 'mulligan' } : {}),
      };
    });
  }

  if (!names.length || names.some((name) => !name.trim())) {
    throw new Error('Enter a name for every player.');
  }
  return names.map((name) => ({ id: newId(), name: name.trim() }));
}

export function extractRosterNames(round: Round): string[] {
  const names: string[] = [];
  for (const player of round.players) {
    if (player.members && player.members.length > 0) {
      names.push(...player.members);
    } else {
      names.push(player.name);
    }
  }
  return names;
}

function resolveStartingHole(startingHole: number | undefined, holeCount: number): number {
  const index = startingHole ?? 0;
  if (!Number.isInteger(index) || index < 0 || index >= holeCount) {
    throw new Error('Starting hole must be a valid hole on this course.');
  }
  return index;
}

function sanitizeCtpHoleIndices(indices: readonly number[] | undefined, holeCount: number): number[] {
  if (!indices || indices.length === 0) return [];
  const seen = new Set<number>();
  const valid: number[] = [];
  for (const idx of indices) {
    if (Number.isInteger(idx) && idx >= 0 && idx < holeCount && !seen.has(idx)) {
      seen.add(idx);
      valid.push(idx);
    }
  }
  return valid.sort((a, b) => a - b);
}

export function createRoundFromCourse({
  course,
  names,
  mode,
  format = 'singles',
  teams,
  startingHole = 0,
  ctpHoleIndices,
  liveLeague,
  sideGame,
  bonusAceHoleIndex,
  trackStats,
  randomLayoutCode,
  preRolledSelections,
  layoutLocked,
  newId,
  now = new Date(),
}: CreateRoundOptions): Round {
  const readiness = courseReadiness(course);
  if (!readiness.isComplete) {
    throw new Error('This course must have all holes configured before starting a round.');
  }
  const players = buildRoundPlayers(names, format, teams, newId);
  const startIdx = resolveStartingHole(startingHole, course.holes.length);
  const validCtpHoles = sanitizeCtpHoleIndices(ctpHoleIndices, course.holes.length);

  const parsedRandomCode = randomLayoutCode ? parseRandomLayoutCode(randomLayoutCode) : null;
  const normalizedRandomCode = parsedRandomCode?.code || undefined;
  const effectiveLayoutLocked = Boolean(layoutLocked || parsedRandomCode?.locked);
  const resolvedPreRolls =
    mode === 'random'
      ? preRolledSelections && preRolledSelections.length > 0
        ? new Map(preRolledSelections.map((s) => [s.holeId, s]))
        : normalizedRandomCode
          ? new Map(
              rollCourseLayoutFromCode(course, normalizedRandomCode).selections.map((s) => [
                s.holeId,
                { holeId: s.holeId, teeId: s.tee.id, basketId: s.basket.id },
              ]),
            )
          : null
      : null;

  const holes: RoundHole[] = course.holes.map((hole) => {
    const tees = hole.tees.map((t) => ({ ...t }));
    const baskets = hole.baskets.map((b) => ({ ...b }));
    const availableBasketIds = baskets.map((b) => b.id);
    const firstPlayable = playableCombinationsForHole(hole)[0] ?? {
      tee: tees[0]!,
      basket: baskets[0]!,
    };
    let initialTee: Position | null = null;
    let initialBasket: Position | null = null;
    if (mode === 'fixed') {
      initialTee = { ...firstPlayable.tee };
      initialBasket = { ...firstPlayable.basket };
    } else if (resolvedPreRolls) {
      const pre = resolvedPreRolls.get(hole.id);
      const matchedTee = pre ? tees.find((t) => t.id === pre.teeId) : undefined;
      const matchedBasket = pre ? baskets.find((b) => b.id === pre.basketId) : undefined;
      if (
        matchedTee &&
        matchedBasket &&
        isCombinationPlayable(hole, matchedTee.id, matchedBasket.id)
      ) {
        initialTee = { ...matchedTee };
        initialBasket = { ...matchedBasket };
      } else {
        initialTee = { ...firstPlayable.tee };
        initialBasket = { ...firstPlayable.basket };
      }
    }
    const initialPar =
      initialTee && initialBasket
        ? resolveCombinationPar(hole, initialTee.id, initialBasket.id)
        : hole.defaultPar;

    return {
      id: hole.id,
      number: hole.number,
      label: hole.label.trim() || `Hole ${hole.number}`,
      obNotes: hole.obNotes,
      playProcedure: hole.playProcedure,
      notes: hole.notes,
      defaultPar: hole.defaultPar,
      parOverrides: { ...hole.parOverrides },
      ...(hole.defaultDistance ? { defaultDistance: hole.defaultDistance } : {}),
      ...(hole.defaultElevation ? { defaultElevation: hole.defaultElevation } : {}),
      ...(hole.distanceOverrides ? { distanceOverrides: { ...hole.distanceOverrides } } : {}),
      ...(hole.elevationOverrides ? { elevationOverrides: { ...hole.elevationOverrides } } : {}),
      ...(hole.disabledCombinations && hole.disabledCombinations.length > 0
        ? { disabledCombinations: [...hole.disabledCombinations] }
        : {}),
      tees,
      baskets,
      movableBaskets: hole.movableBaskets,
      availableBasketIds,
      tee: initialTee,
      basket: initialBasket,
      plannedBasket: mode === 'fixed' && initialBasket ? { ...initialBasket } : null,
      substituted: false,
      manualOverride: false,
      par: initialPar,
      parAdjusted: false,
      groupSkipped: false,
      scores: Object.fromEntries(players.map((player) => [player.id, null])),
    };
  });

  return {
    schemaVersion: 2,
    id: newId(),
    status: 'active',
    mode,
    format,
    createdAt: now.toISOString(),
    finishedAt: null,
    course: {
      id: course.id,
      name: course.name,
      revision: course.revision,
      ...(course.sample ? { sample: true as const } : {}),
    },
    layout: null,
    players,
    holes,
    startingHole: startIdx,
    currentHole: startIdx,
    ctpHoleIndices: validCtpHoles,
    ctpReports: [],
    ...(liveLeague ? { liveLeague: { ...liveLeague } } : {}),
    ...(sideGame ? { sideGame: { ...sideGame } } : {}),
    ...(typeof bonusAceHoleIndex === 'number' &&
    Number.isInteger(bonusAceHoleIndex) &&
    bonusAceHoleIndex >= 0 &&
    bonusAceHoleIndex < holes.length
      ? { bonusAceHoleIndex }
      : {}),
    ...(trackStats ? { trackStats: true } : {}),
    ...(course.distanceUnit ? { distanceUnit: course.distanceUnit } : {}),
    ...(normalizedRandomCode ? { randomLayoutCode: normalizedRandomCode } : {}),
    ...(effectiveLayoutLocked ? { layoutLocked: true } : {}),
  };
}

export function createRoundFromLayout({
  course,
  layout,
  names,
  format = 'singles',
  teams,
  startingHole = 0,
  ctpHoleIndices,
  liveLeague,
  sideGame,
  bonusAceHoleIndex,
  trackStats,
  newId,
  now = new Date(),
}: CreateRoundFromLayoutOptions): Round {
  if (layout.courseId !== course.id) {
    throw new Error('This layout belongs to a different course.');
  }
  const inspection = inspectLayoutAgainstCourse(layout, course);
  if (inspection.isEmpty) {
    throw new Error('Add at least one hole to this layout before starting a round.');
  }
  if (inspection.needsRepair) {
    throw new Error('This layout needs repair before starting a round.');
  }
  if (inspection.missingName) {
    throw new Error('Enter a name for this layout before starting a round.');
  }
  const players = buildRoundPlayers(names, format, teams, newId);
  const startIdx = resolveStartingHole(startingHole, layout.holes.length);
  const validCtpHoles = sanitizeCtpHoleIndices(ctpHoleIndices, layout.holes.length);
  const holeMap = new Map(course.holes.map((hole) => [hole.id, hole]));
  const holes: RoundHole[] = layout.holes.map((entry, idx) => {
    const courseHole = holeMap.get(entry.holeId)!;
    const tees = courseHole.tees.map((t) => ({ ...t }));
    const baskets = courseHole.baskets.map((b) => ({ ...b }));
    const selectedTee = tees.find((t) => t.id === entry.teeId)!;
    const selectedBasket = baskets.find((b) => b.id === entry.basketId)!;
    const initialPar = resolveCombinationPar(courseHole, selectedTee.id, selectedBasket.id);

    return {
      id: entry.id,
      courseHoleId: courseHole.id,
      number: idx + 1,
      label: courseHole.label.trim() || `Hole ${courseHole.number}`,
      obNotes: courseHole.obNotes,
      playProcedure: courseHole.playProcedure,
      notes: courseHole.notes,
      defaultPar: courseHole.defaultPar,
      parOverrides: { ...courseHole.parOverrides },
      ...(courseHole.defaultDistance ? { defaultDistance: courseHole.defaultDistance } : {}),
      ...(courseHole.defaultElevation ? { defaultElevation: courseHole.defaultElevation } : {}),
      ...(courseHole.distanceOverrides
        ? { distanceOverrides: { ...courseHole.distanceOverrides } }
        : {}),
      ...(courseHole.elevationOverrides
        ? { elevationOverrides: { ...courseHole.elevationOverrides } }
        : {}),
      ...(courseHole.disabledCombinations && courseHole.disabledCombinations.length > 0
        ? { disabledCombinations: [...courseHole.disabledCombinations] }
        : {}),
      tees,
      baskets,
      movableBaskets: courseHole.movableBaskets,
      availableBasketIds: baskets.map((b) => b.id),
      tee: { ...selectedTee },
      basket: { ...selectedBasket },
      plannedBasket: { ...selectedBasket },
      substituted: false,
      manualOverride: false,
      par: initialPar,
      parAdjusted: false,
      groupSkipped: false,
      scores: Object.fromEntries(players.map((player) => [player.id, null])),
    };
  });

  return {
    schemaVersion: 2,
    id: newId(),
    status: 'active',
    mode: 'fixed',
    format,
    createdAt: now.toISOString(),
    finishedAt: null,
    course: {
      id: course.id,
      name: course.name,
      revision: course.revision,
      ...(course.sample ? { sample: true as const } : {}),
    },
    layout: { id: layout.id, name: layout.name.trim() },
    players,
    holes,
    startingHole: startIdx,
    currentHole: startIdx,
    ctpHoleIndices: validCtpHoles,
    ctpReports: [],
    ...(liveLeague ? { liveLeague: { ...liveLeague } } : {}),
    ...(sideGame ? { sideGame: { ...sideGame } } : {}),
    ...(typeof bonusAceHoleIndex === 'number' &&
    Number.isInteger(bonusAceHoleIndex) &&
    bonusAceHoleIndex >= 0 &&
    bonusAceHoleIndex < holes.length
      ? { bonusAceHoleIndex }
      : {}),
    ...(trackStats ? { trackStats: true } : {}),
    ...(course.distanceUnit ? { distanceUnit: course.distanceUnit } : {}),
  };
}

// Preserves the original helper signature for quick fixed sample rounds and existing tests.
export function createRound(names: string[], newId: () => string, now = new Date()): Round {
  return createRoundFromCourse({
    course: sampleCourse,
    names,
    mode: 'fixed',
    newId,
    now,
  });
}

export function hasRecordedScores(hole: RoundHole): boolean {
  return Object.values(hole.scores).some((score) => typeof score === 'number');
}

export function parseStrokes(input: string): number {
  const value = input.trim();
  const strokes = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(strokes) || strokes < 1) {
    throw new Error('Enter a positive whole number of strokes, including penalties.');
  }
  return strokes;
}

export function setHoleAvailableBaskets(
  round: Round,
  holeIndex: number,
  availableBasketIds: string[],
): Round {
  const hole = round.holes[holeIndex];
  if (!hole) throw new Error('Unknown hole.');
  if (hasRecordedScores(hole)) {
    throw new Error('Clear recorded scores on this hole before changing basket availability.');
  }
  const validIds = new Set(hole.baskets.map((b) => b.id));
  const uniqueIds = Array.from(new Set(availableBasketIds.filter((id) => validIds.has(id))));
  const selectedStillAvailable = hole.basket ? uniqueIds.includes(hole.basket.id) : false;

  return {
    ...round,
    holes: round.holes.map((item, idx) =>
      idx === holeIndex
        ? {
            ...item,
            availableBasketIds: uniqueIds,
            // If the previously drawn basket was marked empty (before any scores), clear selection so scorekeeper draws/skips explicitly.
            tee: selectedStillAvailable ? item.tee : null,
            basket: selectedStillAvailable ? item.basket : null,
            groupSkipped: uniqueIds.length === 0 ? item.groupSkipped : false,
          }
        : item,
    ),
  };
}

// Uniformly draws one (tee, available basket) combination with equal odds, independent of prior holes.
// Rejects drawing/rerolling if any player already has a recorded numeric score on the hole.
export function drawHoleSelection(
  round: Round,
  holeIndex: number,
  rng: () => number = Math.random,
): Round {
  const hole = round.holes[holeIndex];
  if (!hole) throw new Error('Unknown hole.');
  if (round.status !== 'active') throw new Error('Finished rounds cannot be modified.');
  if (round.layoutLocked) {
    throw new Error('This round layout is locked so all cards play the same holes.');
  }
  if (hasRecordedScores(hole)) {
    throw new Error('Clear recorded scores on this hole before rerolling.');
  }
  const availableBaskets = hole.baskets.filter((b) => hole.availableBasketIds.includes(b.id));
  if (hole.tees.length === 0 || availableBaskets.length === 0) {
    throw new Error('No installed basket is available on this hole. Mark it skipped for the group.');
  }

  const combinations = playableCombinationsForHole(hole, hole.availableBasketIds);
  if (combinations.length === 0) {
    throw new Error(
      'No playable tee and basket combinations remain on this hole. Adjust available baskets or mark it skipped for the group.',
    );
  }

  const raw = rng();
  const clamped = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999999) : 0;
  const choice = combinations[Math.floor(clamped * combinations.length)]!;
  const resolvedPar = resolveCombinationPar(hole, choice.tee.id, choice.basket.id);

  // If the hole was previously group-skipped and is now drawn, reset player skips back to unplayed.
  const nextScores = hole.groupSkipped
    ? Object.fromEntries(round.players.map((p) => [p.id, null as Score]))
    : hole.scores;

  return {
    ...round,
    holes: round.holes.map((item, idx) =>
      idx === holeIndex
        ? {
            ...item,
            tee: { ...choice.tee },
            basket: { ...choice.basket },
            manualOverride: false,
            par: resolvedPar,
            parAdjusted: false,
            groupSkipped: false,
            scores: nextScores,
          }
        : item,
    ),
  };
}

export function skipHoleForGroup(round: Round, holeIndex: number): Round {
  const hole = round.holes[holeIndex];
  if (!hole) throw new Error('Unknown hole.');
  if (round.status !== 'active') throw new Error('Finished rounds cannot be modified.');
  if (hasRecordedScores(hole)) {
    throw new Error('Clear recorded scores on this hole before skipping it for the group.');
  }
  return {
    ...round,
    holes: round.holes.map((item, idx) =>
      idx === holeIndex
        ? {
            ...item,
            tee: null,
            basket: null,
            manualOverride: false,
            groupSkipped: true,
            scores: Object.fromEntries(round.players.map((p) => [p.id, 'skipped' as Score])),
          }
        : item,
    ),
  };
}

export function unskipHoleForGroup(round: Round, holeIndex: number): Round {
  const hole = round.holes[holeIndex];
  if (!hole) throw new Error('Unknown hole.');
  if (round.status !== 'active') throw new Error('Finished rounds cannot be modified.');
  return {
    ...round,
    holes: round.holes.map((item, idx) =>
      idx === holeIndex
        ? {
            ...item,
            groupSkipped: false,
            scores: Object.fromEntries(round.players.map((p) => [p.id, null as Score])),
          }
        : item,
    ),
  };
}

export function setHoleManualSelection(
  round: Round,
  holeIndex: number,
  teeId: string,
  basketId: string,
  adjustedPar?: number,
): Round {
  const hole = round.holes[holeIndex];
  if (!hole) throw new Error('Unknown hole.');
  if (round.status !== 'active') throw new Error('Finished rounds cannot be modified.');
  if (round.layoutLocked) {
    throw new Error('This round layout is locked so all cards play the same holes.');
  }
  if (hasRecordedScores(hole)) {
    throw new Error('Clear recorded scores on this hole before changing the tee or basket.');
  }
  const tee = hole.tees.find((t) => t.id === teeId);
  const basket = hole.baskets.find((b) => b.id === basketId);
  if (!tee || !basket) {
    throw new Error('The selected tee or basket is not part of this hole.');
  }
  if (!isCombinationPlayable(hole, tee.id, basket.id)) {
    throw new Error('That tee and basket combination is marked unplayable on this hole.');
  }
  if (
    adjustedPar !== undefined &&
    (!Number.isSafeInteger(adjustedPar) || adjustedPar < 1 || adjustedPar > 20)
  ) {
    throw new Error('Par must be a positive whole number.');
  }

  const comboPar = resolveCombinationPar(hole, tee.id, basket.id);
  const nextPar = adjustedPar ?? comboPar;
  const nextAvailable = hole.availableBasketIds.includes(basket.id)
    ? hole.availableBasketIds
    : [...hole.availableBasketIds, basket.id];

  return {
    ...round,
    holes: round.holes.map((item, idx) =>
      idx === holeIndex
        ? {
            ...item,
            tee: { ...tee },
            basket: { ...basket },
            availableBasketIds: nextAvailable,
            manualOverride: true,
            par: nextPar,
            parAdjusted: nextPar !== comboPar,
            groupSkipped: false,
            scores: item.groupSkipped
              ? Object.fromEntries(round.players.map((p) => [p.id, null as Score]))
              : item.scores,
          }
        : item,
    ),
  };
}

export function setHolePar(round: Round, holeIndex: number, par: number): Round {
  const hole = round.holes[holeIndex];
  if (!hole) throw new Error('Unknown hole.');
  if (round.status !== 'active') throw new Error('Finished rounds cannot be modified.');
  if (!Number.isSafeInteger(par) || par < 1 || par > 20) {
    throw new Error('Par must be a positive whole number.');
  }
  return {
    ...round,
    holes: round.holes.map((item, idx) =>
      idx === holeIndex ? { ...item, par, parAdjusted: true } : item,
    ),
  };
}

// Substitutes an occupied basket position when a predefined/fixed layout's target is empty.
// Offers the existing actual par for optional adjustment rather than silently recomputing it.
export function substituteHoleBasket(
  round: Round,
  holeIndex: number,
  replacementBasketId: string,
  adjustedPar?: number,
): Round {
  const hole = round.holes[holeIndex];
  if (!hole) throw new Error('Unknown hole.');
  if (round.status !== 'active') throw new Error('Finished rounds cannot be modified.');
  if (round.mode !== 'fixed') {
    throw new Error('Target substitution applies to fixed and predefined layout rounds.');
  }
  if (hasRecordedScores(hole)) {
    throw new Error('Clear recorded scores on this hole before substituting the basket position.');
  }
  const replacement = hole.baskets.find((b) => b.id === replacementBasketId);
  if (!replacement) {
    throw new Error('The selected replacement basket is not part of this hole.');
  }
  if (hole.tee && !isCombinationPlayable(hole, hole.tee.id, replacement.id)) {
    throw new Error('That tee and basket combination is marked unplayable on this hole.');
  }
  if (adjustedPar !== undefined && (!Number.isSafeInteger(adjustedPar) || adjustedPar < 1 || adjustedPar > 20)) {
    throw new Error('Par must be a positive whole number.');
  }

  const original = hole.plannedBasket ?? hole.basket;
  const nextPar = adjustedPar ?? hole.par;
  const nextParAdjusted = adjustedPar !== undefined ? adjustedPar !== hole.par || hole.parAdjusted : hole.parAdjusted;

  return {
    ...round,
    holes: round.holes.map((item, idx) =>
      idx === holeIndex
        ? {
            ...item,
            plannedBasket: original ? { ...original } : null,
            basket: { ...replacement },
            substituted: original ? replacement.id !== original.id : false,
            par: nextPar,
            parAdjusted: nextParAdjusted,
            groupSkipped: false,
            scores: item.groupSkipped
              ? Object.fromEntries(round.players.map((p) => [p.id, null as Score]))
              : item.scores,
          }
        : item,
    ),
  };
}

export function setScore(round: Round, holeIndex: number, playerId: string, score: Score): Round {
  const hole = round.holes[holeIndex];
  if (!hole || !round.players.some((player) => player.id === playerId)) {
    throw new Error('This player or hole is not part of the round.');
  }
  if (round.status !== 'active') {
    throw new Error('Finished rounds cannot be modified.');
  }
  if (score !== null && score !== 'skipped' && (!Number.isSafeInteger(score) || score < 1)) {
    throw new Error('Strokes must be a positive whole number.');
  }
  if (typeof score === 'number' && (!hole.tee || !hole.basket)) {
    throw new Error('Randomize or select a tee and basket before entering strokes.');
  }
  return {
    ...round,
    holes: round.holes.map((item, index) =>
      index === holeIndex
        ? { ...item, groupSkipped: false, scores: { ...item.scores, [playerId]: score } }
        : item,
    ),
  };
}

export function setAllUnscoredToPar(round: Round, holeIndex: number): Round {
  const hole = round.holes[holeIndex];
  if (!hole) throw new Error('Unknown hole.');
  if (round.status !== 'active') {
    throw new Error('Finished rounds cannot be modified.');
  }
  if (!hole.tee || !hole.basket) {
    throw new Error('Randomize or select a tee and basket before entering strokes.');
  }
  const nextScores: Record<string, Score> = { ...hole.scores };
  let changed = false;
  for (const player of round.players) {
    if (nextScores[player.id] === null) {
      nextScores[player.id] = hole.par;
      changed = true;
    }
  }
  if (!changed) return round;
  return {
    ...round,
    holes: round.holes.map((item, index) =>
      index === holeIndex ? { ...item, groupSkipped: false, scores: nextScores } : item,
    ),
  };
}

export function moveToHole(round: Round, index: number): Round {
  if (!Number.isInteger(index) || !round.holes[index]) throw new Error('Unknown hole.');
  return { ...round, currentHole: index };
}

export function setRoundTrackStats(round: Round, enabled: boolean): Round {
  if (round.status !== 'active') {
    throw new Error('Finished rounds cannot be modified.');
  }
  return { ...round, trackStats: enabled };
}

function sanitizeHolePlayerStats(raw: HolePlayerStats | undefined | null): HolePlayerStats | null {
  if (!raw) return null;
  const cleaned: HolePlayerStats = {};
  if (raw.fairway === 'hit' || raw.fairway === 'miss') cleaned.fairway = raw.fairway;
  if (raw.c1Putt === 'made' || raw.c1Putt === 'miss') cleaned.c1Putt = raw.c1Putt;
  if (raw.c2Putt === 'made' || raw.c2Putt === 'miss') cleaned.c2Putt = raw.c2Putt;
  if (typeof raw.obCount === 'number' && Number.isSafeInteger(raw.obCount) && raw.obCount > 0) {
    cleaned.obCount = Math.min(raw.obCount, 20);
  }
  return Object.keys(cleaned).length > 0 ? cleaned : null;
}

export function setHolePlayerStats(
  round: Round,
  holeIndex: number,
  playerId: string,
  patch: Partial<HolePlayerStats>,
): Round {
  const hole = round.holes[holeIndex];
  if (!hole || !round.players.some((player) => player.id === playerId)) {
    throw new Error('This player or hole is not part of the round.');
  }
  if (round.status !== 'active') {
    throw new Error('Finished rounds cannot be modified.');
  }
  const existing = hole.stats?.[playerId] ?? {};
  const merged = sanitizeHolePlayerStats({ ...existing, ...patch });
  const nextStats: Record<string, HolePlayerStats> = { ...(hole.stats ?? {}) };
  if (merged) {
    nextStats[playerId] = merged;
  } else {
    delete nextStats[playerId];
  }
  return {
    ...round,
    holes: round.holes.map((item, idx) => {
      if (idx !== holeIndex) return item;
      if (Object.keys(nextStats).length === 0) {
        const rest = { ...item };
        delete rest.stats;
        return rest;
      }
      return { ...item, stats: nextStats };
    }),
  };
}

export function summarizeHoleStatsList(
  entries: readonly (HolePlayerStats | null | undefined)[],
): RoundThrowStats {
  let fairwayHits = 0;
  let fairwayAttempts = 0;
  let c1Makes = 0;
  let c1Attempts = 0;
  let c2Makes = 0;
  let c2Attempts = 0;
  let obTotal = 0;
  let obHoles = 0;
  let holesWithStats = 0;

  for (const raw of entries) {
    const s = sanitizeHolePlayerStats(raw);
    if (!s) continue;
    holesWithStats++;
    if (s.fairway === 'hit' || s.fairway === 'miss') {
      fairwayAttempts++;
      if (s.fairway === 'hit') fairwayHits++;
    }
    if (s.c1Putt === 'made' || s.c1Putt === 'miss') {
      c1Attempts++;
      if (s.c1Putt === 'made') c1Makes++;
    }
    if (s.c2Putt === 'made' || s.c2Putt === 'miss') {
      c2Attempts++;
      if (s.c2Putt === 'made') c2Makes++;
    }
    if (s.obCount && s.obCount > 0) {
      obTotal += s.obCount;
      obHoles++;
    }
  }

  return {
    fairwayHits,
    fairwayAttempts,
    fairwayPct: fairwayAttempts > 0 ? Math.round((fairwayHits / fairwayAttempts) * 100) : null,
    c1Makes,
    c1Attempts,
    c1Pct: c1Attempts > 0 ? Math.round((c1Makes / c1Attempts) * 100) : null,
    c2Makes,
    c2Attempts,
    c2Pct: c2Attempts > 0 ? Math.round((c2Makes / c2Attempts) * 100) : null,
    obTotal,
    obHoles,
    holesWithStats,
  };
}

export function roundThrowStats(round: Round, playerId: string): RoundThrowStats {
  return summarizeHoleStatsList(round.holes.map((hole) => hole.stats?.[playerId]));
}

export function formatThrowStatsLine(stats: RoundThrowStats, includeCounts = true): string {
  if (stats.holesWithStats === 0) return '';
  const parts: string[] = [];
  if (stats.fairwayPct !== null) {
    parts.push(
      includeCounts
        ? `FWY ${stats.fairwayPct}% (${stats.fairwayHits}/${stats.fairwayAttempts})`
        : `FWY ${stats.fairwayPct}%`,
    );
  }
  if (stats.c1Pct !== null) {
    parts.push(
      includeCounts
        ? `C1 ${stats.c1Pct}% (${stats.c1Makes}/${stats.c1Attempts})`
        : `C1 ${stats.c1Pct}%`,
    );
  }
  if (stats.c2Pct !== null) {
    parts.push(
      includeCounts
        ? `C2 ${stats.c2Pct}% (${stats.c2Makes}/${stats.c2Attempts})`
        : `C2 ${stats.c2Pct}%`,
    );
  }
  if (stats.obTotal > 0) {
    parts.push(`OB ${stats.obTotal}`);
  }
  return parts.join(' · ');
}

export function formatHolePlayerStatsTags(stats: HolePlayerStats | null | undefined): string[] {
  const s = sanitizeHolePlayerStats(stats);
  if (!s) return [];
  const tags: string[] = [];
  if (s.fairway === 'hit') tags.push('FWY ✓');
  else if (s.fairway === 'miss') tags.push('FWY ✗');
  if (s.c1Putt === 'made') tags.push('C1 ✓');
  else if (s.c1Putt === 'miss') tags.push('C1 ✗');
  if (s.c2Putt === 'made') tags.push('C2 ✓');
  else if (s.c2Putt === 'miss') tags.push('C2 ✗');
  if (s.obCount && s.obCount > 0) tags.push(`OB +${s.obCount}`);
  return tags;
}

export function addPlayerToRound(
  round: Round,
  options: {
    name: string;
    skipPriorHoles?: boolean;
    newId: () => string;
  },
): Round {
  if (round.status !== 'active') {
    throw new Error('Finished rounds cannot be modified.');
  }
  if (round.liveLeague) {
    throw new Error('Players on a live league card are managed by the league director.');
  }
  const cleaned = options.name.trim();
  if (!cleaned) {
    throw new Error('Enter a player name.');
  }
  const newPlayer: Player =
    round.format === 'doubles'
      ? { id: options.newId(), name: cleaned, members: [cleaned], soloRule: 'mulligan' }
      : { id: options.newId(), name: cleaned };

  const priorHoleSet = new Set<number>();
  if (options.skipPriorHoles) {
    const order = roundPlayOrder(round);
    const pos = playOrderPosition(round, round.currentHole);
    for (let i = 0; i < pos; i++) {
      priorHoleSet.add(order[i]!);
    }
  }

  return {
    ...round,
    players: [...round.players, newPlayer],
    holes: round.holes.map((hole, idx) => ({
      ...hole,
      scores: {
        ...hole.scores,
        [newPlayer.id]: hole.groupSkipped || priorHoleSet.has(idx) ? 'skipped' : null,
      },
    })),
  };
}

export function removePlayerFromRound(round: Round, playerId: string): Round {
  if (round.status !== 'active') {
    throw new Error('Finished rounds cannot be modified.');
  }
  if (round.liveLeague) {
    throw new Error('Players on a live league card are managed by the league director.');
  }
  if (!round.players.some((p) => p.id === playerId)) {
    throw new Error('This player is not part of the round.');
  }
  if (round.players.length <= 1) {
    throw new Error('Keep at least 1 player on the scorecard.');
  }

  return {
    ...round,
    players: round.players.filter((p) => p.id !== playerId),
    holes: round.holes.map((hole) => {
      const nextScores = { ...hole.scores };
      delete nextScores[playerId];
      const nextHole: RoundHole = { ...hole, scores: nextScores };
      if (hole.stats && Object.hasOwn(hole.stats, playerId)) {
        const nextStats = { ...hole.stats };
        delete nextStats[playerId];
        if (Object.keys(nextStats).length > 0) {
          nextHole.stats = nextStats;
        } else {
          delete nextHole.stats;
        }
      }
      return nextHole;
    }),
  };
}

export function renamePlayerInRound(round: Round, playerId: string, nextName: string): Round {
  if (round.status !== 'active') {
    throw new Error('Finished rounds cannot be modified.');
  }
  if (round.liveLeague) {
    throw new Error('Players on a live league card are managed by the league director.');
  }
  if (!round.players.some((p) => p.id === playerId)) {
    throw new Error('This player is not part of the round.');
  }
  const cleaned = nextName.trim();
  if (!cleaned) {
    throw new Error('Enter a player name.');
  }

  return {
    ...round,
    players: round.players.map((p) => {
      if (p.id !== playerId) return p;
      const singleMember = p.members && p.members.length === 1;
      return {
        ...p,
        name: cleaned,
        ...(singleMember ? { members: [cleaned] } : {}),
      };
    }),
  };
}

// Logs an individual player's CTP flag claim on a designated CTP hole, retaining all prior
// reports on the round so the league director can review and confirm the final CTP winner.
export function recordCtpClaim(
  round: Round,
  holeIndex: number,
  playerName: string,
  newId: () => string,
  now = new Date(),
): Round {
  if (round.status !== 'active') {
    throw new Error('Finished rounds cannot be modified.');
  }
  const hole = round.holes[holeIndex];
  if (!hole) throw new Error('Unknown hole.');
  if (!round.ctpHoleIndices.includes(holeIndex)) {
    throw new Error('This hole is not marked as a CTP prize hole for this round.');
  }
  const cleanedName = playerName.trim();
  if (!cleanedName) {
    throw new Error('Select the individual player who set or moved the CTP flag.');
  }
  const report: CtpReport = {
    id: newId(),
    holeIndex,
    holeNumber: hole.number,
    playerName: cleanedName,
    recordedAt: now.toISOString(),
  };
  return {
    ...round,
    ctpReports: [...round.ctpReports, report],
  };
}

// Returns 0-based hole indices in the order the group plays them, wrapping around
// from the final course hole back to hole 1 for shotgun / custom starting holes.
export function roundPlayOrder(round: Pick<Round, 'holes' | 'startingHole'>): number[] {
  const count = round.holes.length;
  if (count === 0) return [];
  const start =
    Number.isInteger(round.startingHole) && round.startingHole >= 0 && round.startingHole < count
      ? round.startingHole
      : 0;
  const order: number[] = [];
  for (let offset = 0; offset < count; offset++) {
    order.push((start + offset) % count);
  }
  return order;
}

export function playOrderPosition(
  round: Pick<Round, 'holes' | 'startingHole' | 'currentHole'>,
  holeIndex = round.currentHole,
): number {
  const order = roundPlayOrder(round);
  const pos = order.indexOf(holeIndex);
  return pos >= 0 ? pos : 0;
}

export function adjacentHoleIndex(
  round: Pick<Round, 'holes' | 'startingHole' | 'currentHole'>,
  direction: -1 | 1,
): number | null {
  const order = roundPlayOrder(round);
  const pos = order.indexOf(round.currentHole);
  if (pos < 0) return null;
  const nextPos = pos + direction;
  if (nextPos < 0 || nextPos >= order.length) return null;
  return order[nextPos] ?? null;
}

// Determines tee order ("honors" / who has the box) for a hole following PDGA 802.02.B:
// lowest score on the previous hole in play order throws first, breaking ties by prior
// holes in reverse play order, and finally by original card order.
export function teeOrderForHole(round: Round, holeIndex = round.currentHole): TeeOrderResult {
  if (round.players.length === 0) {
    return { orderedPlayerIds: [], boxPlayerId: null, hasScoreBasedOrder: false };
  }
  const baseOrder = round.players.map((p) => p.id);
  const order = roundPlayOrder(round);
  const pos = order.indexOf(holeIndex);
  if (pos <= 0 || round.players.length < 2) {
    return {
      orderedPlayerIds: baseOrder,
      boxPlayerId: baseOrder[0] ?? null,
      hasScoreBasedOrder: false,
    };
  }

  const priorHoleIndices = order.slice(0, pos).reverse();
  const hasAnyPriorScore = priorHoleIndices.some((idx) => {
    const hole = round.holes[idx];
    return hole ? Object.values(hole.scores).some((s) => typeof s === 'number') : false;
  });

  if (!hasAnyPriorScore) {
    return {
      orderedPlayerIds: baseOrder,
      boxPlayerId: baseOrder[0] ?? null,
      hasScoreBasedOrder: false,
    };
  }

  const baseRank = new Map(baseOrder.map((id, i) => [id, i]));
  const sorted = [...baseOrder].sort((a, b) => {
    for (const idx of priorHoleIndices) {
      const hole = round.holes[idx];
      if (!hole) continue;
      const sa = hole.scores[a];
      const sb = hole.scores[b];
      const numA = typeof sa === 'number' ? sa : Number.POSITIVE_INFINITY;
      const numB = typeof sb === 'number' ? sb : Number.POSITIVE_INFINITY;
      if (numA !== numB) return numA - numB;
    }
    return (baseRank.get(a) ?? 0) - (baseRank.get(b) ?? 0);
  });

  return {
    orderedPlayerIds: sorted,
    boxPlayerId: sorted[0] ?? null,
    hasScoreBasedOrder: true,
  };
}

export function roundScoreStats(round: Round, playerId: string): RoundScoreStats {
  const stats: RoundScoreStats = {
    aces: 0,
    eaglesOrBetter: 0,
    birdies: 0,
    pars: 0,
    bogeys: 0,
    doubleBogeyPlus: 0,
    played: 0,
  };
  for (const hole of round.holes) {
    const score = hole.scores[playerId];
    if (typeof score !== 'number') continue;
    stats.played++;
    if (score === 1) stats.aces++;
    const diff = score - hole.par;
    if (diff <= -2) stats.eaglesOrBetter++;
    else if (diff === -1) stats.birdies++;
    else if (diff === 0) stats.pars++;
    else if (diff === 1) stats.bogeys++;
    else stats.doubleBogeyPlus++;
  }
  return stats;
}

export function formatScoreStatsLine(stats: RoundScoreStats): string {
  if (stats.played === 0) return '';
  const parts: string[] = [];
  if (stats.aces > 0) parts.push(`${stats.aces} ${stats.aces === 1 ? 'Ace' : 'Aces'}`);
  if (stats.eaglesOrBetter > 0) {
    parts.push(`${stats.eaglesOrBetter} ${stats.eaglesOrBetter === 1 ? 'Eagle+' : 'Eagles+'}`);
  }
  if (stats.birdies > 0) {
    parts.push(`${stats.birdies} ${stats.birdies === 1 ? 'Birdie' : 'Birdies'}`);
  }
  if (stats.pars > 0) parts.push(`${stats.pars} ${stats.pars === 1 ? 'Par' : 'Pars'}`);
  if (stats.bogeys > 0) parts.push(`${stats.bogeys} ${stats.bogeys === 1 ? 'Bogey' : 'Bogeys'}`);
  if (stats.doubleBogeyPlus > 0) parts.push(`${stats.doubleBogeyPlus} Double+`);
  return parts.join(' · ');
}

export function finishRound(round: Round, now = new Date()): Round {
  return {
    ...round,
    status: 'finished',
    finishedAt: now.toISOString(),
  };
}

export function totals(round: Round, playerId: string) {
  let strokes = 0;
  let par = 0;
  let played = 0;
  let skipped = 0;
  for (const hole of round.holes) {
    const score = hole.scores[playerId];
    if (typeof score === 'number') {
      strokes += score;
      par += hole.par;
      played++;
    }
    if (score === 'skipped') skipped++;
  }
  return { strokes, relative: strokes - par, played, skipped };
}

export function isRoundComplete(round: Round): boolean {
  return round.players.every((player) => totals(round, player.id).played === round.holes.length);
}

export function formatRelativePar(relative: number): string {
  return relative === 0 ? 'E' : relative > 0 ? `+${relative}` : `${relative}`;
}

export function mergeRecentPlayers(existing: string[], added: string[], limit = 16): string[] {
  const seen = new Set<string>();
  const merged: string[] = [];
  for (const raw of [...added, ...existing]) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    merged.push(trimmed);
    if (merged.length >= limit) break;
  }
  return merged;
}

export function parseRecentPlayers(raw: string | null): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return mergeRecentPlayers(
      [],
      parsed.filter((item): item is string => typeof item === 'string'),
    );
  } catch {
    return [];
  }
}

export function formatRoundSummary(round: Round): string {
  const modeLabel = round.layout
    ? round.layout.name
    : round.mode === 'random'
      ? round.randomLayoutCode
        ? `Randomized #${round.randomLayoutCode}${round.layoutLocked ? ' (Locked)' : ''}`
        : round.layoutLocked
          ? 'Randomized (Locked)'
          : 'Randomized'
      : 'Fixed';
  const formatLabel = round.format === 'doubles' ? 'Doubles · ' : '';
  const completeLabel = isRoundComplete(round) ? 'Complete' : 'Incomplete';
  const lines: string[] = [
    `HyzerCaddy — ${round.course.name} (${formatLabel}${modeLabel})`,
    `${completeLabel} · ${round.holes.length} holes`,
    '',
  ];

  for (const player of round.players) {
    const t = totals(round, player.id);
    const statsLine = formatScoreStatsLine(roundScoreStats(round, player.id));
    const scorePart = t.played ? `${t.strokes} (${formatRelativePar(t.relative)})` : 'No scores';
    const skipPart = t.skipped ? `, ${t.skipped} skipped` : '';
    const soloPart =
      round.format === 'doubles' && player.members?.length === 1 && player.soloRule
        ? ` [Solo: ${formatSoloRuleLabel(player.soloRule)}]`
        : '';
    lines.push(
      `${player.name}${soloPart}: ${scorePart} · ${t.played} played${skipPart}${statsLine ? ` (${statsLine})` : ''}`,
    );
    const throwLine = formatThrowStatsLine(roundThrowStats(round, player.id));
    if (throwLine) {
      lines.push(`  Stats: ${throwLine}`);
    }
  }

  lines.push('');
  for (const hole of round.holes) {
    const target = hole.groupSkipped
      ? 'Skipped'
      : hole.tee && hole.basket
        ? `${hole.tee.label} → ${hole.basket.label}${
            hole.substituted && hole.plannedBasket ? ` (sub for ${hole.plannedBasket.label})` : ''
          }`
        : 'Undrawn';
    const playerScores = round.players
      .map((player) => {
        const s = hole.scores[player.id];
        return `${player.name} ${typeof s === 'number' ? s : s === 'skipped' ? 'Skip' : '—'}`;
      })
      .join(', ');
    lines.push(`H${hole.number} (Par ${hole.par} · ${target}): ${playerScores}`);
  }

  if (round.ctpReports.length > 0) {
    lines.push('', 'CTP Flag Reports:');
    for (const holeIdx of round.ctpHoleIndices) {
      const reports = round.ctpReports.filter((r) => r.holeIndex === holeIdx);
      if (reports.length === 0) continue;
      const latest = reports[reports.length - 1]!;
      lines.push(`  • Hole ${latest.holeNumber}: ${latest.playerName} (${reports.length} ${reports.length === 1 ? 'report' : 'reports'})`);
    }
  }

  return lines.join('\n');
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isNamed(value: unknown, field: 'name' | 'label'): boolean {
  return (
    isObject(value) &&
    typeof value.id === 'string' &&
    value.id.length > 0 &&
    typeof value[field] === 'string' &&
    (value[field] as string).trim().length > 0
  );
}

function validateScores(scores: unknown, playerIds: string[]): boolean {
  if (!isObject(scores)) return false;
  return (
    Object.keys(scores).length === playerIds.length &&
    playerIds.every((id) => {
      const score = scores[id];
      return (
        Object.hasOwn(scores, id) &&
        (score === null || score === 'skipped' || (Number.isSafeInteger(score) && (score as number) > 0))
      );
    })
  );
}

function decodeV1Round(round: Record<string, unknown>): Round {
  if (
    typeof round.id !== 'string' ||
    !round.id ||
    typeof round.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(round.createdAt)) ||
    !isNamed(round.course, 'name') ||
    !isObject(round.course) ||
    round.course.sample !== true ||
    !Number.isInteger(round.course.revision) ||
    (round.course.revision as number) < 1 ||
    !Array.isArray(round.players) ||
    !round.players.length ||
    !round.players.every((player) => isNamed(player, 'name')) ||
    !Array.isArray(round.holes) ||
    !round.holes.length ||
    !Number.isInteger(round.currentHole) ||
    (round.currentHole as number) < 0 ||
    (round.currentHole as number) >= round.holes.length ||
    (round.startingHole !== undefined &&
      (!Number.isInteger(round.startingHole) ||
        (round.startingHole as number) < 0 ||
        (round.startingHole as number) >= round.holes.length))
  ) {
    throw new Error('The saved round cannot be read by this version of HyzerCaddy.');
  }

  const players = round.players as Player[];
  const playerIds = players.map((p) => p.id);
  if (new Set(playerIds).size !== playerIds.length) {
    throw new Error('The saved scorecard is incomplete or invalid.');
  }

  const holeIds = new Set<string>();
  const upgradedHoles: RoundHole[] = [];
  for (let i = 0; i < round.holes.length; i++) {
    const hole = round.holes[i];
    if (
      !isObject(hole) ||
      !isNamed(hole, 'label') ||
      !isNamed(hole.tee, 'label') ||
      !isNamed(hole.basket, 'label') ||
      !Number.isSafeInteger(hole.par) ||
      (hole.par as number) < 1 ||
      !validateScores(hole.scores, playerIds)
    ) {
      throw new Error('The saved scorecard is incomplete or invalid.');
    }
    const id = hole.id as string;
    if (holeIds.has(id)) throw new Error('The saved scorecard is incomplete or invalid.');
    holeIds.add(id);

    const tee = hole.tee as Position;
    const basket = hole.basket as Position;
    upgradedHoles.push({
      id,
      number: i + 1,
      label: hole.label as string,
      obNotes: '',
      playProcedure: '',
      notes: '',
      defaultPar: hole.par as number,
      parOverrides: {},
      tees: [{ ...tee }],
      baskets: [{ ...basket }],
      movableBaskets: false,
      availableBasketIds: [basket.id],
      tee: { ...tee },
      basket: { ...basket },
      plannedBasket: { ...basket },
      substituted: false,
      manualOverride: false,
      par: hole.par as number,
      parAdjusted: false,
      groupSkipped: false,
      scores: { ...(hole.scores as Record<string, Score>) },
    });
  }

  return {
    schemaVersion: 2,
    id: round.id,
    status: 'active',
    mode: 'fixed',
    format: 'singles',
    createdAt: round.createdAt,
    finishedAt: null,
    course: {
      id: round.course.id as string,
      name: round.course.name as string,
      revision: round.course.revision as number,
      sample: true,
    },
    layout: null,
    players: players.map((p) => ({ ...p })),
    holes: upgradedHoles,
    startingHole: 0,
    currentHole: round.currentHole as number,
    ctpHoleIndices: [],
    ctpReports: [],
  };
}

// Fail visibly on incompatible/corrupt data; never silently replace a saved round.
export function decodeRound(json: string): Round {
  const round: unknown = JSON.parse(json);
  if (!isObject(round)) {
    throw new Error('The saved round cannot be read by this version of HyzerCaddy.');
  }
  if (round.schemaVersion === 1) {
    return decodeV1Round(round);
  }
  if (
    round.schemaVersion !== 2 ||
    typeof round.id !== 'string' ||
    !round.id ||
    (round.status !== 'active' && round.status !== 'finished') ||
    (round.mode !== 'fixed' && round.mode !== 'random') ||
    (round.format !== undefined && round.format !== 'singles' && round.format !== 'doubles') ||
    typeof round.createdAt !== 'string' ||
    !Number.isFinite(Date.parse(round.createdAt)) ||
    (round.finishedAt !== null &&
      (typeof round.finishedAt !== 'string' || !Number.isFinite(Date.parse(round.finishedAt)))) ||
    !isNamed(round.course, 'name') ||
    !isObject(round.course) ||
    (round.course.sample !== undefined && round.course.sample !== true) ||
    !Number.isInteger(round.course.revision) ||
    (round.course.revision as number) < 1 ||
    (round.layout !== undefined && round.layout !== null && !isNamed(round.layout, 'name')) ||
    !Array.isArray(round.players) ||
    !round.players.length ||
    !round.players.every((player) => isNamed(player, 'name')) ||
    !Array.isArray(round.holes) ||
    !round.holes.length ||
    !Number.isInteger(round.currentHole) ||
    (round.currentHole as number) < 0 ||
    (round.currentHole as number) >= round.holes.length ||
    (round.startingHole !== undefined &&
      (!Number.isInteger(round.startingHole) ||
        (round.startingHole as number) < 0 ||
        (round.startingHole as number) >= round.holes.length))
  ) {
    throw new Error('The saved round cannot be read by this version of HyzerCaddy.');
  }

  const playerIds = (round.players as Player[]).map((p) => p.id);
  if (new Set(playerIds).size !== playerIds.length) {
    throw new Error('The saved scorecard is incomplete or invalid.');
  }

  const holeIds = new Set<string>();
  for (const hole of round.holes) {
    if (
      !isObject(hole) ||
      !isNamed(hole, 'label') ||
      !Number.isSafeInteger(hole.number) ||
      (hole.number as number) < 1 ||
      (hole.obNotes !== undefined && typeof hole.obNotes !== 'string') ||
      (hole.playProcedure !== undefined && typeof hole.playProcedure !== 'string') ||
      typeof hole.notes !== 'string' ||
      !Number.isSafeInteger(hole.defaultPar) ||
      (hole.defaultPar as number) < 1 ||
      !isObject(hole.parOverrides) ||
      !Array.isArray(hole.tees) ||
      !hole.tees.length ||
      !hole.tees.every((t) => isNamed(t, 'label')) ||
      !Array.isArray(hole.baskets) ||
      !hole.baskets.length ||
      !hole.baskets.every((b) => isNamed(b, 'label')) ||
      typeof hole.movableBaskets !== 'boolean' ||
      !Array.isArray(hole.availableBasketIds) ||
      !hole.availableBasketIds.every((id) => typeof id === 'string') ||
      (hole.tee !== null && !isNamed(hole.tee, 'label')) ||
      (hole.basket !== null && !isNamed(hole.basket, 'label')) ||
      (hole.plannedBasket !== undefined && hole.plannedBasket !== null && !isNamed(hole.plannedBasket, 'label')) ||
      (hole.substituted !== undefined && typeof hole.substituted !== 'boolean') ||
      (hole.manualOverride !== undefined && typeof hole.manualOverride !== 'boolean') ||
      !Number.isSafeInteger(hole.par) ||
      (hole.par as number) < 1 ||
      typeof hole.parAdjusted !== 'boolean' ||
      typeof hole.groupSkipped !== 'boolean' ||
      !validateScores(hole.scores, playerIds)
    ) {
      throw new Error('The saved scorecard is incomplete or invalid.');
    }
    const id = hole.id as string;
    if (holeIds.has(id)) throw new Error('The saved scorecard is incomplete or invalid.');
    holeIds.add(id);
  }

  const holeCount = round.holes.length;
  const rawCtpHoles = Array.isArray(round.ctpHoleIndices)
    ? round.ctpHoleIndices.filter(
        (idx): idx is number =>
          typeof idx === 'number' && Number.isInteger(idx) && idx >= 0 && idx < holeCount,
      )
    : [];
  const rawCtpReports: CtpReport[] = Array.isArray(round.ctpReports)
    ? round.ctpReports
        .filter(
          (r): r is CtpReport =>
            isObject(r) &&
            typeof r.id === 'string' &&
            r.id.length > 0 &&
            typeof r.holeIndex === 'number' &&
            Number.isInteger(r.holeIndex) &&
            r.holeIndex >= 0 &&
            r.holeIndex < holeCount &&
            typeof r.holeNumber === 'number' &&
            Number.isSafeInteger(r.holeNumber) &&
            typeof r.playerName === 'string' &&
            r.playerName.trim().length > 0 &&
            typeof r.recordedAt === 'string',
        )
        .map((r) => ({ ...r }))
    : [];

  const rawLive = round.liveLeague;
  const decodedLiveLeague: RoundLiveLeagueLink | undefined =
    isObject(rawLive) &&
    typeof rawLive.eventId === 'string' &&
    typeof rawLive.eventCode === 'string' &&
    (rawLive.format === 'doubles' || rawLive.format === 'bag-tags') &&
    typeof rawLive.title === 'string' &&
    typeof rawLive.cardId === 'string' &&
    typeof rawLive.cardIndex === 'number' &&
    typeof rawLive.startingHoleNumber === 'number' &&
    typeof rawLive.scorekeeperCode === 'string' &&
    typeof rawLive.clientVersion === 'number'
      ? {
          eventId: rawLive.eventId,
          eventCode: rawLive.eventCode,
          format: rawLive.format,
          title: rawLive.title,
          cardId: rawLive.cardId,
          cardIndex: rawLive.cardIndex,
          startingHoleNumber: rawLive.startingHoleNumber,
          scorekeeperCode: rawLive.scorekeeperCode,
          clientVersion: rawLive.clientVersion,
        }
      : undefined;

  const rawSideGame = round.sideGame;
  const decodedSideGame: RoundSideGame | undefined =
    isObject(rawSideGame) && rawSideGame.type === 'match-play'
      ? { type: 'match-play' }
      : isObject(rawSideGame) && rawSideGame.type === 'skins'
        ? {
            type: 'skins',
            skinValue:
              typeof rawSideGame.skinValue === 'number' &&
              Number.isFinite(rawSideGame.skinValue) &&
              rawSideGame.skinValue >= 0
                ? rawSideGame.skinValue
                : 0,
          }
        : undefined;

  const decodedBonusAceHoleIndex =
    typeof round.bonusAceHoleIndex === 'number' &&
    Number.isInteger(round.bonusAceHoleIndex) &&
    round.bonusAceHoleIndex >= 0 &&
    round.bonusAceHoleIndex < holeCount
      ? round.bonusAceHoleIndex
      : undefined;

  const decodedTrackStats = typeof round.trackStats === 'boolean' ? round.trackStats : undefined;
  const decodedDistanceUnit: DistanceUnit | undefined =
    round.distanceUnit === 'm' || round.distanceUnit === 'ft' ? round.distanceUnit : undefined;
  const decodedRandomLayoutCode =
    typeof round.randomLayoutCode === 'string' && normalizeRandomLayoutCode(round.randomLayoutCode)
      ? normalizeRandomLayoutCode(round.randomLayoutCode)
      : undefined;
  const decodedLayoutLocked = round.layoutLocked === true ? true : undefined;

  return {
    ...(round as Round),
    format: (round.format as RoundFormat | undefined) ?? 'singles',
    layout: (round.layout as { id: string; name: string } | null | undefined) ?? null,
    startingHole: (round.startingHole as number | undefined) ?? 0,
    ctpHoleIndices: Array.from(new Set(rawCtpHoles)).sort((a, b) => a - b),
    ctpReports: rawCtpReports,
    ...(decodedLiveLeague ? { liveLeague: decodedLiveLeague } : {}),
    ...(decodedSideGame ? { sideGame: decodedSideGame } : {}),
    ...(decodedBonusAceHoleIndex !== undefined
      ? { bonusAceHoleIndex: decodedBonusAceHoleIndex }
      : {}),
    ...(decodedTrackStats !== undefined ? { trackStats: decodedTrackStats } : {}),
    ...(decodedDistanceUnit ? { distanceUnit: decodedDistanceUnit } : {}),
    ...(decodedRandomLayoutCode ? { randomLayoutCode: decodedRandomLayoutCode } : {}),
    ...(decodedLayoutLocked ? { layoutLocked: true } : {}),
    holes: (round.holes as RoundHole[]).map((hole) => {
      const decodedStats: Record<string, HolePlayerStats> = {};
      if (isObject(hole.stats)) {
        for (const pid of playerIds) {
          const rawEntry = (hole.stats as Record<string, unknown>)[pid];
          if (!isObject(rawEntry)) continue;
          const cleaned = sanitizeHolePlayerStats({
            fairway:
              rawEntry.fairway === 'hit' || rawEntry.fairway === 'miss'
                ? rawEntry.fairway
                : undefined,
            c1Putt:
              rawEntry.c1Putt === 'made' || rawEntry.c1Putt === 'miss'
                ? rawEntry.c1Putt
                : undefined,
            c2Putt:
              rawEntry.c2Putt === 'made' || rawEntry.c2Putt === 'miss'
                ? rawEntry.c2Putt
                : undefined,
            obCount:
              typeof rawEntry.obCount === 'number' && Number.isSafeInteger(rawEntry.obCount)
                ? rawEntry.obCount
                : undefined,
          });
          if (cleaned) decodedStats[pid] = cleaned;
        }
      }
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
      const baseHole: RoundHole = {
        ...hole,
        obNotes: hole.obNotes ?? '',
        playProcedure: hole.playProcedure ?? '',
        plannedBasket: hole.plannedBasket ?? null,
        substituted: hole.substituted ?? false,
        manualOverride: hole.manualOverride ?? false,
      };
      if (
        typeof hole.defaultDistance === 'number' &&
        Number.isSafeInteger(hole.defaultDistance) &&
        hole.defaultDistance >= 1 &&
        hole.defaultDistance <= 9999
      ) {
        baseHole.defaultDistance = hole.defaultDistance;
      } else {
        delete baseHole.defaultDistance;
      }
      if (isHoleElevation(hole.defaultElevation)) {
        baseHole.defaultElevation = hole.defaultElevation;
      } else {
        delete baseHole.defaultElevation;
      }
      if (Object.keys(cleanDistOverrides).length > 0) {
        baseHole.distanceOverrides = cleanDistOverrides;
      } else {
        delete baseHole.distanceOverrides;
      }
      if (Object.keys(cleanElevOverrides).length > 0) {
        baseHole.elevationOverrides = cleanElevOverrides;
      } else {
        delete baseHole.elevationOverrides;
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
        baseHole.disabledCombinations = cleanDisabled;
      } else {
        delete baseHole.disabledCombinations;
      }
      if (Object.keys(decodedStats).length > 0) {
        baseHole.stats = decodedStats;
      } else {
        delete baseHole.stats;
      }
      return baseHole;
    }),
  };
}
