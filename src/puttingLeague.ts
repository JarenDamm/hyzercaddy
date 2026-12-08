export type PuttingBracketType = 'single' | 'double';
export type PuttingSeedingMode = 'random' | 'seeded';
export type PuttingMatchSection = 'winners' | 'losers' | 'final' | 'reset';
export type PuttingMatchStatus = 'pending' | 'ready' | 'completed' | 'bye' | 'skipped';

export type PuttingPlayer = {
  id: string;
  name: string;
  seed: number;
  paid: boolean;
};

export type PuttingLeagueSettings = {
  bracketType: PuttingBracketType;
  seedingMode: PuttingSeedingMode;
  targetPoints: number; // e.g. 11, 15, or 21
  puttsPerFrame: number; // e.g. 2 or 3
  bothMadeBonus: boolean; // in 2-putt frames: 1 pt for 1 make, 3 pts for 2 makes
  cancellationScoring: boolean; // cornhole style: only net difference per frame scores
  mustWinByTwo: boolean;
  buyInText: string;
};

export type PuttingFrame = {
  frameNumber: number;
  makesA: number;
  makesB: number;
  pointsA: number;
  pointsB: number;
};

export type PuttingMatch = {
  id: string;
  section: PuttingMatchSection;
  roundNumber: number;
  matchNumber: number; // 1-based within section+round
  label: string;
  playerAId: string | null;
  playerBId: string | null;
  slotABye: boolean;
  slotBBye: boolean;
  scoreA: number;
  scoreB: number;
  frames: PuttingFrame[];
  winnerId: string | null;
  loserId: string | null;
  status: PuttingMatchStatus;
  nextWinnerMatchId: string | null;
  nextWinnerSlot: 'a' | 'b' | null;
  nextLoserMatchId: string | null;
  nextLoserSlot: 'a' | 'b' | null;
};

export type PuttingBracket = {
  id: string;
  title: string;
  createdAt: string;
  completedAt: string | null;
  settings: PuttingLeagueSettings;
  players: PuttingPlayer[];
  matches: PuttingMatch[];
  championId: string | null;
};

export type PuttingNightArchiveRecord = {
  id: string;
  title: string;
  dateIso: string;
  bracketType: PuttingBracketType;
  playerCount: number;
  paidCount: number;
  buyInAmount: number;
  totalPot: number;
  championName: string;
  runnerUpName: string;
  thirdPlaceNames: string[];
};

export type PuttingLeagueState = {
  title: string;
  settings: PuttingLeagueSettings;
  checkIns: PuttingPlayer[];
  activeBracket: PuttingBracket | null;
  archive: PuttingNightArchiveRecord[];
};

export type PuttingPlacement = {
  rank: number;
  player: PuttingPlayer;
  wins: number;
  losses: number;
};

export const DEFAULT_PUTTING_SETTINGS: PuttingLeagueSettings = {
  bracketType: 'double',
  seedingMode: 'random',
  targetPoints: 21,
  puttsPerFrame: 2,
  bothMadeBonus: true,
  cancellationScoring: false,
  mustWinByTwo: false,
  buyInText: '',
};

export function createEmptyPuttingLeagueState(): PuttingLeagueState {
  return {
    title: 'Putting League',
    settings: { ...DEFAULT_PUTTING_SETTINGS },
    checkIns: [],
    activeBracket: null,
    archive: [],
  };
}

export function computeFramePoints(
  makesA: number,
  makesB: number,
  settings: Pick<PuttingLeagueSettings, 'puttsPerFrame' | 'bothMadeBonus' | 'cancellationScoring'>,
): { pointsA: number; pointsB: number } {
  const clamp = (n: number) =>
    Math.max(0, Math.min(settings.puttsPerFrame, Math.floor(Number.isFinite(n) ? n : 0)));
  const a = clamp(makesA);
  const b = clamp(makesB);

  const rawPoints = (makes: number) => {
    if (settings.bothMadeBonus && settings.puttsPerFrame === 2 && makes === 2) {
      return 3;
    }
    if (settings.bothMadeBonus && settings.puttsPerFrame > 2 && makes === settings.puttsPerFrame) {
      return makes + 1;
    }
    return makes;
  };

  const rawA = rawPoints(a);
  const rawB = rawPoints(b);

  if (settings.cancellationScoring) {
    if (rawA > rawB) return { pointsA: rawA - rawB, pointsB: 0 };
    if (rawB > rawA) return { pointsA: 0, pointsB: rawB - rawA };
    return { pointsA: 0, pointsB: 0 };
  }

  return { pointsA: rawA, pointsB: rawB };
}

export function checkTargetReached(
  scoreA: number,
  scoreB: number,
  settings: Pick<PuttingLeagueSettings, 'targetPoints' | 'mustWinByTwo'>,
): 'a' | 'b' | null {
  const target = Math.max(1, settings.targetPoints);
  const diff = Math.abs(scoreA - scoreB);
  const marginOk = settings.mustWinByTwo ? diff >= 2 : diff >= 1;
  if (scoreA >= target && scoreA > scoreB && marginOk) return 'a';
  if (scoreB >= target && scoreB > scoreA && marginOk) return 'b';
  return null;
}

function nextPowerOfTwo(n: number): number {
  let size = 1;
  while (size < n) size *= 2;
  return size;
}

// Standard tournament bracket seed order so top seeds meet as late as possible:
// size=4 -> [1, 4, 2, 3]; size=8 -> [1, 8, 4, 5, 2, 7, 3, 6]
export function standardSeedOrder(size: number): number[] {
  let order = [1];
  while (order.length < size) {
    const nextSize = order.length * 2;
    const expanded: number[] = [];
    for (const seed of order) {
      expanded.push(seed, nextSize + 1 - seed);
    }
    order = expanded;
  }
  return order;
}

function shuffle<T>(items: readonly T[], rng: () => number): T[] {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const raw = rng();
    const clamped = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999999) : 0;
    const j = Math.floor(clamped * (i + 1));
    const tmp = copy[i]!;
    copy[i] = copy[j]!;
    copy[j] = tmp;
  }
  return copy;
}

function assignSlot(
  matches: PuttingMatch[],
  matchId: string | null,
  slot: 'a' | 'b' | null,
  playerId: string | null,
  isBye: boolean,
) {
  if (!matchId || !slot) return;
  const target = matches.find((m) => m.id === matchId);
  if (!target || target.status === 'skipped') return;
  if (slot === 'a') {
    target.playerAId = playerId;
    target.slotABye = isBye;
  } else {
    target.playerBId = playerId;
    target.slotBBye = isBye;
  }
}

// Propagates all auto-advancing Bye matches and updates pending -> ready statuses across the bracket.
function propagateBracketState(matches: PuttingMatch[]): PuttingMatch[] {
  const next = matches.map((m) => ({ ...m, frames: [...m.frames] }));

  let changed = true;
  let guard = 0;
  while (changed && guard < 128) {
    changed = false;
    guard++;

    for (const m of next) {
      if (m.status === 'completed' || m.status === 'bye' || m.status === 'skipped') continue;

      const aKnown = m.playerAId !== null || m.slotABye;
      const bKnown = m.playerBId !== null || m.slotBBye;

      if (aKnown && bKnown) {
        if (m.slotABye && m.slotBBye) {
          m.status = 'bye';
          m.winnerId = null;
          m.loserId = null;
          assignSlot(next, m.nextWinnerMatchId, m.nextWinnerSlot, null, true);
          assignSlot(next, m.nextLoserMatchId, m.nextLoserSlot, null, true);
          changed = true;
        } else if (m.slotABye && m.playerBId) {
          m.status = 'bye';
          m.winnerId = m.playerBId;
          m.loserId = null;
          assignSlot(next, m.nextWinnerMatchId, m.nextWinnerSlot, m.playerBId, false);
          assignSlot(next, m.nextLoserMatchId, m.nextLoserSlot, null, true);
          changed = true;
        } else if (m.slotBBye && m.playerAId) {
          m.status = 'bye';
          m.winnerId = m.playerAId;
          m.loserId = null;
          assignSlot(next, m.nextWinnerMatchId, m.nextWinnerSlot, m.playerAId, false);
          assignSlot(next, m.nextLoserMatchId, m.nextLoserSlot, null, true);
          changed = true;
        } else if (m.playerAId && m.playerBId && m.status !== 'ready') {
          m.status = 'ready';
          changed = true;
        }
      }
    }
  }

  return next;
}

export function generatePuttingBracket(options: {
  title: string;
  checkIns: readonly PuttingPlayer[];
  settings: PuttingLeagueSettings;
  newId: () => string;
  rng?: () => number;
  now?: Date;
}): PuttingBracket {
  const cleaned = options.checkIns
    .filter((p) => p.name.trim().length > 0)
    .map((p) => ({ ...p, name: p.name.trim() }));
  if (cleaned.length < 2) {
    throw new Error('Check in at least 2 players to generate a putting bracket.');
  }

  const ordered =
    options.settings.seedingMode === 'random'
      ? shuffle(cleaned, options.rng ?? Math.random)
      : [...cleaned];
  const players: PuttingPlayer[] = ordered.map((p, idx) => ({
    ...p,
    seed: idx + 1,
  }));

  const size = nextPowerOfTwo(players.length);
  const wRounds = Math.round(Math.log2(size));
  const seedOrder = standardSeedOrder(size);
  const matches: PuttingMatch[] = [];

  const mkMatch = (partial: Omit<PuttingMatch, 'playerAId' | 'playerBId' | 'slotABye' | 'slotBBye' | 'scoreA' | 'scoreB' | 'frames' | 'winnerId' | 'loserId' | 'status'>): PuttingMatch => ({
    ...partial,
    playerAId: null,
    playerBId: null,
    slotABye: false,
    slotBBye: false,
    scoreA: 0,
    scoreB: 0,
    frames: [],
    winnerId: null,
    loserId: null,
    status: 'pending',
  });

  if (options.settings.bracketType === 'single') {
    const wIds: string[][] = [];
    for (let r = 1; r <= wRounds; r++) {
      const count = size / Math.pow(2, r);
      const ids: string[] = [];
      for (let m = 0; m < count; m++) {
        ids.push(`w-r${r}-m${m + 1}`);
      }
      wIds.push(ids);
    }

    for (let r = 1; r <= wRounds; r++) {
      const ids = wIds[r - 1]!;
      const isFinal = r === wRounds;
      const isSemi = r === wRounds - 1 && wRounds >= 2;
      for (let m = 0; m < ids.length; m++) {
        const nextMatchId = isFinal ? null : wIds[r]![Math.floor(m / 2)]!;
        const nextSlot: 'a' | 'b' | null = isFinal ? null : m % 2 === 0 ? 'a' : 'b';
        const label = isFinal
          ? 'Championship Final'
          : isSemi
            ? `Semifinal ${m + 1}`
            : `Round ${r} · Match ${m + 1}`;
        matches.push(
          mkMatch({
            id: ids[m]!,
            section: isFinal ? 'final' : 'winners',
            roundNumber: r,
            matchNumber: m + 1,
            label,
            nextWinnerMatchId: nextMatchId,
            nextWinnerSlot: nextSlot,
            nextLoserMatchId: null,
            nextLoserSlot: null,
          }),
        );
      }
    }
  } else if (size === 2) {
    // 2-player Double Elimination: Match 1 (Winners), Grand Final (rematch), Reset if needed.
    matches.push(
      mkMatch({
        id: 'w-r1-m1',
        section: 'winners',
        roundNumber: 1,
        matchNumber: 1,
        label: 'Winners Final',
        nextWinnerMatchId: 'gf-1',
        nextWinnerSlot: 'a',
        nextLoserMatchId: 'gf-1',
        nextLoserSlot: 'b',
      }),
      mkMatch({
        id: 'gf-1',
        section: 'final',
        roundNumber: 1,
        matchNumber: 1,
        label: 'Grand Final',
        nextWinnerMatchId: null,
        nextWinnerSlot: null,
        nextLoserMatchId: null,
        nextLoserSlot: null,
      }),
      {
        ...mkMatch({
          id: 'gf-2',
          section: 'reset',
          roundNumber: 2,
          matchNumber: 1,
          label: 'Grand Final Reset (If Needed)',
          nextWinnerMatchId: null,
          nextWinnerSlot: null,
          nextLoserMatchId: null,
          nextLoserSlot: null,
        }),
        status: 'skipped',
      },
    );
  } else {
    // Full Double Elimination for 3..32 players (size >= 4, wRounds >= 2).
    const wIds: string[][] = [];
    for (let r = 1; r <= wRounds; r++) {
      const count = size / Math.pow(2, r);
      wIds.push(Array.from({ length: count }, (_, m) => `w-r${r}-m${m + 1}`));
    }

    const totalLoserRounds = 2 * (wRounds - 1);
    const lIds: string[][] = [];
    for (let lr = 1; lr <= totalLoserRounds; lr++) {
      const k = Math.ceil(lr / 2); // 1 .. wRounds-1
      const count = size / Math.pow(2, k + 1);
      lIds.push(Array.from({ length: count }, (_, m) => `l-r${lr}-m${m + 1}`));
    }

    // Create Winners Bracket matches
    for (let r = 1; r <= wRounds; r++) {
      const ids = wIds[r - 1]!;
      const isWinnersFinal = r === wRounds;
      for (let m = 0; m < ids.length; m++) {
        const nextWinnerMatchId = isWinnersFinal ? 'gf-1' : wIds[r]![Math.floor(m / 2)]!;
        const nextWinnerSlot: 'a' | 'b' = isWinnersFinal ? 'a' : m % 2 === 0 ? 'a' : 'b';

        let nextLoserMatchId: string;
        let nextLoserSlot: 'a' | 'b';
        if (r === 1) {
          // Pairs of Winners R1 losers feed Losers R1 slots a & b
          nextLoserMatchId = lIds[0]![Math.floor(m / 2)]!;
          nextLoserSlot = m % 2 === 0 ? 'a' : 'b';
        } else {
          // Winners R(r) losers drop into Even Losers Round 2*(r-1) slot 'b'
          const targetLoserRound = 2 * (r - 1);
          const targetIds = lIds[targetLoserRound - 1]!;
          // Reverse drop-in order on odd r-1 to avoid immediate rematches
          const dropIdx = (r - 1) % 2 === 1 ? targetIds.length - 1 - m : m;
          nextLoserMatchId = targetIds[dropIdx]!;
          nextLoserSlot = 'b';
        }

        const label = isWinnersFinal
          ? 'Winners Final'
          : `Winners R${r} · Match ${m + 1}`;
        matches.push(
          mkMatch({
            id: ids[m]!,
            section: 'winners',
            roundNumber: r,
            matchNumber: m + 1,
            label,
            nextWinnerMatchId,
            nextWinnerSlot,
            nextLoserMatchId,
            nextLoserSlot,
          }),
        );
      }
    }

    // Create Losers Bracket matches
    for (let lr = 1; lr <= totalLoserRounds; lr++) {
      const ids = lIds[lr - 1]!;
      const isLosersFinal = lr === totalLoserRounds;
      for (let m = 0; m < ids.length; m++) {
        let nextWinnerMatchId: string;
        let nextWinnerSlot: 'a' | 'b';
        if (isLosersFinal) {
          nextWinnerMatchId = 'gf-1';
          nextWinnerSlot = 'b';
        } else if (lr % 2 === 1) {
          // Odd Losers round -> same-size Even Losers round slot 'a'
          nextWinnerMatchId = lIds[lr]![m]!;
          nextWinnerSlot = 'a';
        } else {
          // Even Losers round -> halved Odd Losers round slots 'a'/'b'
          nextWinnerMatchId = lIds[lr]![Math.floor(m / 2)]!;
          nextWinnerSlot = m % 2 === 0 ? 'a' : 'b';
        }

        const label = isLosersFinal
          ? 'Losers Final'
          : `Losers R${lr} · Match ${m + 1}`;
        matches.push(
          mkMatch({
            id: ids[m]!,
            section: 'losers',
            roundNumber: lr,
            matchNumber: m + 1,
            label,
            nextWinnerMatchId,
            nextWinnerSlot,
            nextLoserMatchId: null,
            nextLoserSlot: null,
          }),
        );
      }
    }

    // Grand Final + conditional Grand Final Reset
    matches.push(
      mkMatch({
        id: 'gf-1',
        section: 'final',
        roundNumber: 1,
        matchNumber: 1,
        label: 'Grand Final',
        nextWinnerMatchId: null,
        nextWinnerSlot: null,
        nextLoserMatchId: null,
        nextLoserSlot: null,
      }),
      {
        ...mkMatch({
          id: 'gf-2',
          section: 'reset',
          roundNumber: 2,
          matchNumber: 1,
          label: 'Grand Final Reset (If Needed)',
          nextWinnerMatchId: null,
          nextWinnerSlot: null,
          nextLoserMatchId: null,
          nextLoserSlot: null,
        }),
        status: 'skipped',
      },
    );
  }

  // Populate Round 1 of Winners Bracket according to standardSeedOrder
  const r1Matches = matches.filter(
    (m) => m.roundNumber === 1 && (m.section === 'winners' || (options.settings.bracketType === 'single' && m.section === 'final')),
  );
  for (let m = 0; m < r1Matches.length; m++) {
    const match = r1Matches[m]!;
    const seedA = seedOrder[m * 2]!;
    const seedB = seedOrder[m * 2 + 1]!;
    const pA = players[seedA - 1] ?? null;
    const pB = players[seedB - 1] ?? null;
    match.playerAId = pA ? pA.id : null;
    match.slotABye = pA === null;
    match.playerBId = pB ? pB.id : null;
    match.slotBBye = pB === null;
  }

  const resolved = propagateBracketState(matches);

  return {
    id: options.newId(),
    title: options.title.trim() || 'Putting League',
    createdAt: (options.now ?? new Date()).toISOString(),
    completedAt: null,
    settings: { ...options.settings },
    players,
    matches: resolved,
    championId: null,
  };
}

export function recordPuttingFrame(
  bracket: PuttingBracket,
  matchId: string,
  makesA: number,
  makesB: number,
): PuttingBracket {
  const target = bracket.matches.find((m) => m.id === matchId);
  if (!target || target.status !== 'ready') {
    throw new Error('This match is not ready for scoring.');
  }
  const { pointsA, pointsB } = computeFramePoints(makesA, makesB, bracket.settings);
  const frame: PuttingFrame = {
    frameNumber: target.frames.length + 1,
    makesA,
    makesB,
    pointsA,
    pointsB,
  };
  return {
    ...bracket,
    matches: bracket.matches.map((m) =>
      m.id === matchId
        ? {
            ...m,
            scoreA: m.scoreA + pointsA,
            scoreB: m.scoreB + pointsB,
            frames: [...m.frames, frame],
          }
        : m,
    ),
  };
}

export function undoLastPuttingFrame(bracket: PuttingBracket, matchId: string): PuttingBracket {
  const target = bracket.matches.find((m) => m.id === matchId);
  if (!target || target.status !== 'ready' || target.frames.length === 0) {
    return bracket;
  }
  const nextFrames = target.frames.slice(0, -1);
  const scoreA = nextFrames.reduce((sum, f) => sum + f.pointsA, 0);
  const scoreB = nextFrames.reduce((sum, f) => sum + f.pointsB, 0);
  return {
    ...bracket,
    matches: bracket.matches.map((m) =>
      m.id === matchId ? { ...m, scoreA, scoreB, frames: nextFrames } : m,
    ),
  };
}

export function completePuttingMatch(
  bracket: PuttingBracket,
  matchId: string,
  winnerSlot: 'a' | 'b',
  finalScores?: { scoreA: number; scoreB: number },
  now = new Date(),
): PuttingBracket {
  const matches = bracket.matches.map((m) => ({ ...m, frames: [...m.frames] }));
  const target = matches.find((m) => m.id === matchId);
  if (!target || target.status !== 'ready' || !target.playerAId || !target.playerBId) {
    throw new Error('This match cannot be completed yet.');
  }

  const winnerId = winnerSlot === 'a' ? target.playerAId : target.playerBId;
  const loserId = winnerSlot === 'a' ? target.playerBId : target.playerAId;

  target.winnerId = winnerId;
  target.loserId = loserId;
  target.status = 'completed';
  if (finalScores) {
    target.scoreA = Math.max(0, Math.floor(finalScores.scoreA));
    target.scoreB = Math.max(0, Math.floor(finalScores.scoreB));
  } else if (target.scoreA === 0 && target.scoreB === 0) {
    // Default clean score when Director quick-picks a winner without logging frames.
    target.scoreA = winnerSlot === 'a' ? bracket.settings.targetPoints : 0;
    target.scoreB = winnerSlot === 'b' ? bracket.settings.targetPoints : 0;
  }

  let championId = bracket.championId;
  let completedAt = bracket.completedAt;

  if (target.section === 'final' && bracket.settings.bracketType === 'single') {
    championId = winnerId;
    completedAt = now.toISOString();
  } else if (target.section === 'final' && bracket.settings.bracketType === 'double') {
    const resetMatch = matches.find((m) => m.section === 'reset');
    if (winnerSlot === 'a') {
      // Undefeated Winners Bracket champion wins Grand Final -> tournament over!
      championId = winnerId;
      completedAt = now.toISOString();
      if (resetMatch) {
        resetMatch.status = 'skipped';
      }
    } else if (resetMatch) {
      // Losers Bracket champion wins Grand Final -> both players now have 1 loss -> unlock Reset!
      resetMatch.playerAId = target.playerAId;
      resetMatch.playerBId = target.playerBId;
      resetMatch.slotABye = false;
      resetMatch.slotBBye = false;
      resetMatch.status = 'ready';
    } else {
      championId = winnerId;
      completedAt = now.toISOString();
    }
  } else if (target.section === 'reset') {
    championId = winnerId;
    completedAt = now.toISOString();
  } else {
    assignSlot(matches, target.nextWinnerMatchId, target.nextWinnerSlot, winnerId, false);
    assignSlot(matches, target.nextLoserMatchId, target.nextLoserSlot, loserId, false);
  }

  const propagated = propagateBracketState(matches);

  return {
    ...bracket,
    matches: propagated,
    championId,
    completedAt,
  };
}

export function computePuttingPlacements(bracket: PuttingBracket): PuttingPlacement[] {
  const wins = new Map<string, number>();
  const losses = new Map<string, number>();
  const elimOrder = new Map<string, number>();

  let step = 0;
  for (const m of bracket.matches) {
    if (m.status !== 'completed') continue;
    step++;
    if (m.winnerId) wins.set(m.winnerId, (wins.get(m.winnerId) ?? 0) + 1);
    if (m.loserId) {
      losses.set(m.loserId, (losses.get(m.loserId) ?? 0) + 1);
      // Track latest loss order for placement ranking.
      const isEliminated =
        bracket.settings.bracketType === 'single' ||
        m.section === 'losers' ||
        m.section === 'reset' ||
        (m.section === 'final' && m.winnerId === m.playerAId);
      if (isEliminated) {
        elimOrder.set(m.loserId, step);
      }
    }
  }

  const ranked = [...bracket.players].sort((a, b) => {
    if (bracket.championId === a.id) return -1;
    if (bracket.championId === b.id) return 1;
    // Later elimination ranks higher (e.g. runner-up eliminated last).
    const ea = elimOrder.get(a.id) ?? Number.POSITIVE_INFINITY;
    const eb = elimOrder.get(b.id) ?? Number.POSITIVE_INFINITY;
    if (ea !== eb) return eb - ea;
    const wa = wins.get(a.id) ?? 0;
    const wb = wins.get(b.id) ?? 0;
    if (wa !== wb) return wb - wa;
    return a.seed - b.seed;
  });

  return ranked.map((player, idx) => ({
    rank: idx + 1,
    player,
    wins: wins.get(player.id) ?? 0,
    losses: losses.get(player.id) ?? 0,
  }));
}

export function buildPuttingArchiveRecord(
  bracket: PuttingBracket,
  newId: () => string,
  now = new Date(),
): PuttingNightArchiveRecord {
  const placements = computePuttingPlacements(bracket);
  const buyInNum = Number(bracket.settings.buyInText.trim());
  const buyInAmount = Number.isFinite(buyInNum) && buyInNum > 0 ? buyInNum : 0;
  const paidCount = bracket.players.filter((p) => p.paid).length;
  return {
    id: newId(),
    title: bracket.title,
    dateIso: bracket.completedAt ?? now.toISOString(),
    bracketType: bracket.settings.bracketType,
    playerCount: bracket.players.length,
    paidCount,
    buyInAmount,
    totalPot: paidCount * buyInAmount,
    championName: placements[0]?.player.name ?? '',
    runnerUpName: placements[1]?.player.name ?? '',
    thirdPlaceNames: placements[2] ? [placements[2].player.name] : [],
  };
}

export function formatPuttingBracketSummary(bracket: PuttingBracket): string {
  const placements = computePuttingPlacements(bracket);
  const modeLabel =
    bracket.settings.bracketType === 'double' ? 'Double Elimination' : 'Single Elimination';
  const lines: string[] = [
    `HyzerCaddy Putting League — ${bracket.title}`,
    `${modeLabel} · ${bracket.players.length} players · First to ${bracket.settings.targetPoints}`,
    '',
  ];
  if (bracket.championId) {
    const champ = bracket.players.find((p) => p.id === bracket.championId);
    if (champ) lines.push(`Champion: ${champ.name}`);
    if (placements[1]) lines.push(`Runner-Up: ${placements[1].player.name}`);
    if (placements[2]) lines.push(`3rd Place: ${placements[2].player.name}`);
    lines.push('');
  }
  const byId = new Map(bracket.players.map((p) => [p.id, p]));
  for (const m of bracket.matches) {
    if (m.status === 'bye' || m.status === 'skipped') continue;
    const nameA = m.playerAId ? byId.get(m.playerAId)?.name ?? 'TBD' : 'TBD';
    const nameB = m.playerBId ? byId.get(m.playerBId)?.name ?? 'TBD' : 'TBD';
    const scorePart =
      m.status === 'completed' || m.scoreA > 0 || m.scoreB > 0
        ? ` (${m.scoreA}–${m.scoreB})`
        : '';
    lines.push(`${m.label}: ${nameA} vs ${nameB}${scorePart}`);
  }
  return lines.join('\n');
}

export function parsePuttingLeagueState(raw: string | null): PuttingLeagueState {
  if (!raw) return createEmptyPuttingLeagueState();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return createEmptyPuttingLeagueState();
    }
    const obj = parsed as Record<string, unknown>;
    const rawSettings =
      typeof obj.settings === 'object' && obj.settings !== null
        ? (obj.settings as Partial<PuttingLeagueSettings>)
        : {};
    const settings: PuttingLeagueSettings = {
      bracketType: rawSettings.bracketType === 'single' ? 'single' : 'double',
      seedingMode: rawSettings.seedingMode === 'seeded' ? 'seeded' : 'random',
      targetPoints:
        typeof rawSettings.targetPoints === 'number' &&
        Number.isInteger(rawSettings.targetPoints) &&
        rawSettings.targetPoints >= 1
          ? rawSettings.targetPoints
          : DEFAULT_PUTTING_SETTINGS.targetPoints,
      puttsPerFrame:
        typeof rawSettings.puttsPerFrame === 'number' &&
        Number.isInteger(rawSettings.puttsPerFrame) &&
        rawSettings.puttsPerFrame >= 1 &&
        rawSettings.puttsPerFrame <= 10
          ? rawSettings.puttsPerFrame
          : DEFAULT_PUTTING_SETTINGS.puttsPerFrame,
      bothMadeBonus:
        typeof rawSettings.bothMadeBonus === 'boolean'
          ? rawSettings.bothMadeBonus
          : DEFAULT_PUTTING_SETTINGS.bothMadeBonus,
      cancellationScoring:
        typeof rawSettings.cancellationScoring === 'boolean'
          ? rawSettings.cancellationScoring
          : DEFAULT_PUTTING_SETTINGS.cancellationScoring,
      mustWinByTwo:
        typeof rawSettings.mustWinByTwo === 'boolean'
          ? rawSettings.mustWinByTwo
          : DEFAULT_PUTTING_SETTINGS.mustWinByTwo,
      buyInText: typeof rawSettings.buyInText === 'string' ? rawSettings.buyInText : '',
    };

    const checkIns: PuttingPlayer[] = Array.isArray(obj.checkIns)
      ? obj.checkIns
          .filter(
            (p): p is PuttingPlayer =>
              typeof p === 'object' &&
              p !== null &&
              typeof (p as Record<string, unknown>).id === 'string' &&
              typeof (p as Record<string, unknown>).name === 'string',
          )
          .map((p, idx) => ({
            id: p.id,
            name: p.name,
            seed: typeof p.seed === 'number' && Number.isInteger(p.seed) ? p.seed : idx + 1,
            paid: Boolean(p.paid),
          }))
      : [];

    const activeBracket =
      typeof obj.activeBracket === 'object' &&
      obj.activeBracket !== null &&
      Array.isArray((obj.activeBracket as Record<string, unknown>).matches) &&
      Array.isArray((obj.activeBracket as Record<string, unknown>).players)
        ? (obj.activeBracket as PuttingBracket)
        : null;

    const archive: PuttingNightArchiveRecord[] = Array.isArray(obj.archive)
      ? obj.archive.filter(
          (a): a is PuttingNightArchiveRecord =>
            typeof a === 'object' &&
            a !== null &&
            typeof (a as Record<string, unknown>).id === 'string' &&
            typeof (a as Record<string, unknown>).title === 'string',
        )
      : [];

    return {
      title: typeof obj.title === 'string' && obj.title.trim() ? obj.title : 'Putting League',
      settings,
      checkIns,
      activeBracket,
      archive,
    };
  } catch {
    return createEmptyPuttingLeagueState();
  }
}

export function mergePuttingLeagueStates(
  local: PuttingLeagueState,
  remote: PuttingLeagueState,
): PuttingLeagueState {
  const archiveMap = new Map<string, PuttingNightArchiveRecord>();
  for (const r of remote.archive) archiveMap.set(r.id, r);
  for (const l of local.archive) archiveMap.set(l.id, l);
  const archive = Array.from(archiveMap.values()).sort((a, b) =>
    b.dateIso.localeCompare(a.dateIso),
  );
  return {
    ...local,
    activeBracket: local.activeBracket ?? remote.activeBracket,
    archive,
  };
}
