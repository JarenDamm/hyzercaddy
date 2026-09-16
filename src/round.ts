export type Score = number | 'skipped' | null;
export type Player = { id: string; name: string };
export type Position = { id: string; label: string };
export type RoundHole = {
  id: string;
  label: string;
  tee: Position;
  basket: Position;
  par: number;
  scores: Record<string, Score>;
};
export type Round = {
  schemaVersion: 1;
  id: string;
  createdAt: string;
  course: { id: string; name: string; revision: number; sample: true };
  players: Player[];
  holes: RoundHole[];
  currentHole: number;
};

export const sampleCourse = {
  id: 'e4ee87c5-7581-455e-a728-17b2a0a8f64a',
  name: 'Practice Pines',
  revision: 1,
  sample: true as const,
};

const sampleHoles = [
  { id: 'ac2c6e03-d874-4244-8efb-4a80b4b495b1', label: 'Pine tunnel', par: 3,
    tee: { id: 'fb418395-da76-48ac-aadc-3f0940058421', label: 'Short' },
    basket: { id: 'dc3cd704-bd6e-4721-a58d-780c32162701', label: 'Short' } },
  { id: 'ac2c6e03-d874-4244-8efb-4a80b4b495b2', label: 'Meadow bend', par: 4,
    tee: { id: 'fb418395-da76-48ac-aadc-3f0940058422', label: 'Long' },
    basket: { id: 'dc3cd704-bd6e-4721-a58d-780c32162702', label: 'Middle' } },
  { id: 'ac2c6e03-d874-4244-8efb-4a80b4b495b3', label: 'Home basket', par: 3,
    tee: { id: 'fb418395-da76-48ac-aadc-3f0940058423', label: 'Short' },
    basket: { id: 'dc3cd704-bd6e-4721-a58d-780c32162703', label: 'Long' } },
];

export function createRound(names: string[], newId: () => string, now = new Date()): Round {
  if (!names.length || names.some((name) => !name.trim())) {
    throw new Error('Enter a name for every player.');
  }
  const players = names.map((name) => ({ id: newId(), name: name.trim() }));
  return {
    schemaVersion: 1, id: newId(), createdAt: now.toISOString(),
    course: { ...sampleCourse }, players, currentHole: 0,
    holes: sampleHoles.map((hole) => ({
      ...hole, tee: { ...hole.tee }, basket: { ...hole.basket },
      scores: Object.fromEntries(players.map((player) => [player.id, null])),
    })),
  };
}

export function parseStrokes(input: string): number {
  const value = input.trim();
  const strokes = Number(value);
  if (!/^\d+$/.test(value) || !Number.isSafeInteger(strokes) || strokes < 1) {
    throw new Error('Enter a positive whole number of strokes, including penalties.');
  }
  return strokes;
}

export function setScore(round: Round, holeIndex: number, playerId: string, score: Score): Round {
  if (!round.holes[holeIndex] || !round.players.some((player) => player.id === playerId)) {
    throw new Error('This player or hole is not part of the round.');
  }
  if (score !== null && score !== 'skipped' && (!Number.isSafeInteger(score) || score < 1)) {
    throw new Error('Strokes must be a positive whole number.');
  }
  return { ...round, holes: round.holes.map((hole, index) => index === holeIndex
    ? { ...hole, scores: { ...hole.scores, [playerId]: score } } : hole) };
}

export function moveToHole(round: Round, index: number): Round {
  if (!Number.isInteger(index) || !round.holes[index]) throw new Error('Unknown hole.');
  return { ...round, currentHole: index };
}

export function totals(round: Round, playerId: string) {
  let strokes = 0;
  let par = 0;
  let played = 0;
  let skipped = 0;
  for (const hole of round.holes) {
    const score = hole.scores[playerId];
    if (typeof score === 'number') { strokes += score; par += hole.par; played++; }
    if (score === 'skipped') skipped++;
  }
  return { strokes, relative: strokes - par, played, skipped };
}

// Fail visibly on incompatible/corrupt data; never silently replace a saved round.
export function decodeRound(json: string): Round {
  const round: unknown = JSON.parse(json);
  const object = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null && !Array.isArray(value);
  const named = (value: unknown, field: 'name' | 'label') =>
    object(value) && typeof value.id === 'string' && value.id.length > 0 &&
    typeof value[field] === 'string' && (value[field] as string).trim().length > 0;
  if (!object(round) || round.schemaVersion !== 1 || typeof round.id !== 'string' || !round.id ||
      typeof round.createdAt !== 'string' || !Number.isFinite(Date.parse(round.createdAt)) ||
      !named(round.course, 'name') || !object(round.course) || round.course.sample !== true ||
      !Number.isInteger(round.course.revision) || (round.course.revision as number) < 1 ||
      !Array.isArray(round.players) || !round.players.length ||
      !round.players.every((player) => named(player, 'name')) ||
      !Array.isArray(round.holes) || !round.holes.length ||
      !Number.isInteger(round.currentHole) || (round.currentHole as number) < 0 ||
      (round.currentHole as number) >= round.holes.length) {
    throw new Error('The saved round cannot be read by this version of HyzerCaddy.');
  }
  const playerIds = round.players.map((player) => player.id as string);
  if (new Set(playerIds).size !== playerIds.length || !round.holes.every((hole) => {
    if (!named(hole, 'label') || !object(hole) || !named(hole.tee, 'label') ||
        !named(hole.basket, 'label') || !Number.isSafeInteger(hole.par) ||
        (hole.par as number) < 1 || !object(hole.scores)) return false;
    const scores = hole.scores;
    return Object.keys(scores).length === playerIds.length && playerIds.every((id) => {
      const score = scores[id];
      return Object.hasOwn(scores, id) && (score === null || score === 'skipped' ||
        (Number.isSafeInteger(score) && (score as number) > 0));
    });
  }) || new Set(round.holes.map((hole) => hole.id)).size !== round.holes.length) {
    throw new Error('The saved scorecard is incomplete or invalid.');
  }
  return round as Round;
}
