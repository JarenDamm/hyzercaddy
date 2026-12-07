import { roundPlayOrder, type Round } from './round';

export type SkinsHoleResult = {
  holeIndex: number;
  holeNumber: number;
  status: 'won' | 'push' | 'pending';
  winnerId?: string;
  winnerName?: string;
  skinsAwarded: number;
};

export type SkinsPlayerStanding = {
  playerId: string;
  playerName: string;
  skins: number;
  value: number;
};

export type SkinsResult = {
  skinValue: number;
  perPlayer: SkinsPlayerStanding[];
  currentCarryOver: number;
  skinsOnTheLine: number;
  totalSkinsAwarded: number;
  holeResults: SkinsHoleResult[];
};

export type MatchPlayResult = {
  playerAId: string;
  playerAName: string;
  playerBId: string;
  playerBName: string;
  holesPlayed: number;
  holesRemaining: number;
  leaderId: string | null;
  leaderName: string | null;
  holesUp: number;
  isDormie: boolean;
  isClinched: boolean;
  statusText: string;
};

export type AcePotClaim = {
  id: string;
  dateIso: string;
  courseName: string;
  winners: string[];
  payoutTotal: number;
  payoutEach: number;
  payoutPercent: number;
  holeNumber?: number;
};

export type AcePotState = {
  balance: number;
  buyInPerPlayer: number;
  history: AcePotClaim[];
};

// Computes Skins with carry-overs in exact round play order (supports shotgun wrap-around).
export function computeSkinsStandings(round: Round, skinValue = 0): SkinsResult {
  const safeVal = Number.isFinite(skinValue) && skinValue >= 0 ? skinValue : 0;
  const order = roundPlayOrder(round);
  const skinsById = new Map<string, number>(round.players.map((p) => [p.id, 0]));
  const nameById = new Map<string, string>(round.players.map((p) => [p.id, p.name]));

  let carryOver = 0;
  let totalSkinsAwarded = 0;
  const holeResults: SkinsHoleResult[] = [];

  for (const holeIdx of order) {
    const hole = round.holes[holeIdx];
    if (!hole) continue;

    if (hole.groupSkipped) {
      holeResults.push({
        holeIndex: holeIdx,
        holeNumber: hole.number,
        status: 'push',
        skinsAwarded: 0,
      });
      continue;
    }

    const numericEntries: { playerId: string; score: number }[] = [];
    let allScored = round.players.length >= 2;
    for (const p of round.players) {
      const s = hole.scores[p.id];
      if (typeof s === 'number') {
        numericEntries.push({ playerId: p.id, score: s });
      } else if (s === null || s === undefined) {
        allScored = false;
      }
    }

    if (!allScored || numericEntries.length < 2) {
      holeResults.push({
        holeIndex: holeIdx,
        holeNumber: hole.number,
        status: 'pending',
        skinsAwarded: 0,
      });
      continue;
    }

    const minScore = Math.min(...numericEntries.map((e) => e.score));
    const winners = numericEntries.filter((e) => e.score === minScore);
    if (winners.length === 1) {
      const winner = winners[0]!;
      const awarded = 1 + carryOver;
      skinsById.set(winner.playerId, (skinsById.get(winner.playerId) ?? 0) + awarded);
      totalSkinsAwarded += awarded;
      carryOver = 0;
      holeResults.push({
        holeIndex: holeIdx,
        holeNumber: hole.number,
        status: 'won',
        winnerId: winner.playerId,
        winnerName: nameById.get(winner.playerId) ?? '',
        skinsAwarded: awarded,
      });
    } else {
      carryOver += 1;
      holeResults.push({
        holeIndex: holeIdx,
        holeNumber: hole.number,
        status: 'push',
        skinsAwarded: 0,
      });
    }
  }

  const perPlayer: SkinsPlayerStanding[] = round.players
    .map((p) => {
      const skins = skinsById.get(p.id) ?? 0;
      return {
        playerId: p.id,
        playerName: p.name,
        skins,
        value: Math.round(skins * safeVal * 100) / 100,
      };
    })
    .sort((a, b) => b.skins - a.skins || a.playerName.localeCompare(b.playerName));

  return {
    skinValue: safeVal,
    perPlayer,
    currentCarryOver: carryOver,
    skinsOnTheLine: 1 + carryOver,
    totalSkinsAwarded,
    holeResults,
  };
}

// Computes head-to-head Match Play standings for 2 players / 2 teams in play order.
export function computeMatchPlayStandings(round: Round): MatchPlayResult | null {
  if (round.players.length !== 2) return null;
  const playerA = round.players[0]!;
  const playerB = round.players[1]!;
  const order = roundPlayOrder(round);

  let aUp = 0;
  let holesPlayed = 0;
  let totalContestedHoles = 0;

  for (const holeIdx of order) {
    const hole = round.holes[holeIdx];
    if (!hole || hole.groupSkipped) continue;
    totalContestedHoles += 1;
    const sa = hole.scores[playerA.id];
    const sb = hole.scores[playerB.id];
    if (typeof sa === 'number' && typeof sb === 'number') {
      holesPlayed += 1;
      if (sa < sb) aUp += 1;
      else if (sb < sa) aUp -= 1;
    }
  }

  const holesRemaining = Math.max(0, totalContestedHoles - holesPlayed);
  const holesUp = Math.abs(aUp);
  const leader = aUp > 0 ? playerA : aUp < 0 ? playerB : null;
  const isClinched = holesUp > holesRemaining && holesPlayed > 0;
  const isDormie = !isClinched && holesUp > 0 && holesUp === holesRemaining;

  let statusText: string;
  if (holesPlayed === 0) {
    statusText = `All square · ${holesRemaining} to play`;
  } else if (isClinched && leader) {
    statusText =
      holesRemaining > 0
        ? `${leader.name} wins ${holesUp} & ${holesRemaining}`
        : `${leader.name} wins ${holesUp} UP`;
  } else if (holesRemaining === 0) {
    statusText = leader ? `${leader.name} wins ${holesUp} UP` : 'Match halved (All square)';
  } else if (!leader) {
    statusText = `All square · ${holesRemaining} to play`;
  } else if (isDormie) {
    statusText = `${leader.name} ${holesUp} UP · DORMIE`;
  } else {
    statusText = `${leader.name} ${holesUp} UP · ${holesRemaining} to play`;
  }

  return {
    playerAId: playerA.id,
    playerAName: playerA.name,
    playerBId: playerB.id,
    playerBName: playerB.name,
    holesPlayed,
    holesRemaining,
    leaderId: leader?.id ?? null,
    leaderName: leader?.name ?? null,
    holesUp,
    isDormie,
    isClinched,
    statusText,
  };
}

export function createEmptyAcePotState(): AcePotState {
  return {
    balance: 0,
    buyInPerPlayer: 1,
    history: [],
  };
}

export function addAcePotContribution(
  state: AcePotState,
  playerCount: number,
  buyInOverride?: number,
): AcePotState {
  const count = Math.max(0, Math.floor(playerCount));
  const rate =
    buyInOverride !== undefined && Number.isFinite(buyInOverride) && buyInOverride >= 0
      ? buyInOverride
      : state.buyInPerPlayer;
  const added = Math.round(count * rate * 100) / 100;
  return {
    ...state,
    balance: Math.round((state.balance + added) * 100) / 100,
  };
}

export function adjustAcePotBalance(state: AcePotState, delta: number): AcePotState {
  if (!Number.isFinite(delta)) return state;
  const next = Math.max(0, Math.round((state.balance + delta) * 100) / 100);
  return { ...state, balance: next };
}

export function recordAcePotPayout(
  state: AcePotState,
  options: {
    winners: string[];
    courseName: string;
    holeNumber?: number;
    payoutPercent?: number;
    newId: () => string;
    now?: Date;
  },
): AcePotState {
  const winners = options.winners.map((w) => w.trim()).filter(Boolean);
  if (winners.length === 0) {
    throw new Error('Select or enter at least one Ace winner.');
  }
  if (state.balance <= 0) {
    throw new Error('Ace Pot balance is $0. Add funds before recording a payout.');
  }
  const pct =
    options.payoutPercent !== undefined &&
    Number.isFinite(options.payoutPercent) &&
    options.payoutPercent > 0 &&
    options.payoutPercent <= 100
      ? options.payoutPercent
      : 100;

  const payoutTotal = Math.round(state.balance * (pct / 100) * 100) / 100;
  const payoutEach = Math.round((payoutTotal / winners.length) * 100) / 100;
  const nextBalance = Math.max(0, Math.round((state.balance - payoutTotal) * 100) / 100);

  const claim: AcePotClaim = {
    id: options.newId(),
    dateIso: (options.now ?? new Date()).toISOString(),
    courseName: options.courseName.trim() || 'League Course',
    winners,
    payoutTotal,
    payoutEach,
    payoutPercent: pct,
    ...(options.holeNumber && Number.isSafeInteger(options.holeNumber) && options.holeNumber >= 1
      ? { holeNumber: options.holeNumber }
      : {}),
  };

  return {
    ...state,
    balance: nextBalance,
    history: [claim, ...state.history],
  };
}

export function formatAcePotClaimSummary(claim: AcePotClaim): string {
  const holePart = claim.holeNumber ? ` on Hole ${claim.holeNumber}` : '';
  const splitPart =
    claim.winners.length > 1
      ? ` ($${claim.payoutEach.toFixed(0)} each · $${claim.payoutTotal.toFixed(0)} total)`
      : ` ($${claim.payoutTotal.toFixed(0)})`;
  return `${claim.winners.join(' & ')} hit an Ace${holePart} at ${claim.courseName}${splitPart}!`;
}

export function parseAcePotState(raw: string | null): AcePotState {
  if (!raw) return createEmptyAcePotState();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return createEmptyAcePotState();
    }
    const obj = parsed as Record<string, unknown>;
    const balance =
      typeof obj.balance === 'number' && Number.isFinite(obj.balance) && obj.balance >= 0
        ? Math.round(obj.balance * 100) / 100
        : 0;
    const buyInPerPlayer =
      typeof obj.buyInPerPlayer === 'number' &&
      Number.isFinite(obj.buyInPerPlayer) &&
      obj.buyInPerPlayer >= 0
        ? Math.round(obj.buyInPerPlayer * 100) / 100
        : 1;
    const history: AcePotClaim[] = Array.isArray(obj.history)
      ? obj.history
          .filter(
            (c): c is Record<string, unknown> =>
              typeof c === 'object' &&
              c !== null &&
              typeof (c as Record<string, unknown>).id === 'string' &&
              typeof (c as Record<string, unknown>).dateIso === 'string' &&
              Array.isArray((c as Record<string, unknown>).winners),
          )
          .map((c) => ({
            id: String(c.id),
            dateIso: String(c.dateIso),
            courseName: String(c.courseName ?? ''),
            winners: (c.winners as unknown[]).filter((w): w is string => typeof w === 'string'),
            payoutTotal: Number(c.payoutTotal ?? 0),
            payoutEach: Number(c.payoutEach ?? 0),
            payoutPercent: Number(c.payoutPercent ?? 100),
            ...(typeof c.holeNumber === 'number' ? { holeNumber: c.holeNumber } : {}),
          }))
      : [];
    return { balance, buyInPerPlayer, history };
  } catch {
    return createEmptyAcePotState();
  }
}
