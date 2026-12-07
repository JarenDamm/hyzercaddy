import { computeBackwardGaps, sanitizePriorityHoles } from './league.ts';
import { totals, type Round } from './round.ts';

export type BagTagRedistributionMode = 'within-card' | 'event-wide';
export type BagTagCardGrouping = 'by-tag' | 'random';
export type BagTagPreferredCardSize = 3 | 4;

export type BagTagSettings = {
  redistributionMode: BagTagRedistributionMode;
  cardGrouping: BagTagCardGrouping;
  preferredCardSize: BagTagPreferredCardSize;
  requirePhysicalTag: boolean;
};

export type BagTagMember = {
  id: string;
  name: string;
  currentTag: number;
  createdAt: string;
  updatedAt: string;
};

export type BagTagCheckIn = {
  memberId: string;
  broughtTag: boolean;
};

export type BagTagCardPlayer = {
  memberId: string;
  name: string;
  startingTag: number | null; // null only when requirePhysicalTag is false and player didn't bring tag
};

export type BagTagCard = {
  startingHoleIndex: number;
  startingHoleNumber: number;
  players: BagTagCardPlayer[];
};

export type BagTagCardAssignment = {
  cards: BagTagCard[];
  hasUnevenCards: boolean;
  published: boolean;
};

export type BagTagSwapEntry = {
  memberId: string;
  name: string;
  cardHoleNumber: number;
  score: number;
  startingTag: number;
  newTag: number;
};

export type BagTagEventRecord = {
  id: string;
  courseName: string;
  dateIso: string;
  mode: BagTagRedistributionMode;
  entries: BagTagSwapEntry[];
};

export type BagTagLeagueState = {
  settings: BagTagSettings;
  members: BagTagMember[];
  checkIns: Record<string, BagTagCheckIn>;
  scores: Record<string, string>; // memberId -> raw score input string for current event
  assignment: BagTagCardAssignment | null;
  history: BagTagEventRecord[];
};

export function createDefaultBagTagSettings(): BagTagSettings {
  return {
    redistributionMode: 'within-card',
    cardGrouping: 'by-tag',
    preferredCardSize: 4,
    requirePhysicalTag: true,
  };
}

export function createEmptyBagTagState(): BagTagLeagueState {
  return {
    settings: createDefaultBagTagSettings(),
    members: [],
    checkIns: {},
    scores: {},
    assignment: null,
    history: [],
  };
}

export function issueBagTagMember(
  members: readonly BagTagMember[],
  rawName: string,
  tagNumber: number,
  newId: () => string,
  now = new Date(),
): BagTagMember[] {
  const name = rawName.trim();
  if (!name) {
    throw new Error('Enter a player name.');
  }
  if (!Number.isSafeInteger(tagNumber) || tagNumber < 1) {
    throw new Error('Enter a positive whole tag number (e.g. 1, 4, 18).');
  }
  const existingHolder = members.find((m) => m.currentTag === tagNumber);
  if (existingHolder) {
    throw new Error(`Tag #${tagNumber} is already held by ${existingHolder.name}.`);
  }
  const timestamp = now.toISOString();
  const next: BagTagMember = {
    id: newId(),
    name,
    currentTag: tagNumber,
    createdAt: timestamp,
    updatedAt: timestamp,
  };
  return [...members, next].sort((a, b) => a.currentTag - b.currentTag);
}

export function computeBalancedCardSizes(
  playerCount: number,
  preferredSize: BagTagPreferredCardSize,
): number[] {
  if (playerCount <= 0) return [];
  if (playerCount <= preferredSize) return [playerCount];

  const cardCount =
    preferredSize === 3
      ? Math.max(1, Math.round(playerCount / 3))
      : Math.ceil(playerCount / 4);
  const base = Math.floor(playerCount / cardCount);
  const extra = playerCount % cardCount;
  const sizes: number[] = [];
  for (let i = 0; i < cardCount; i++) {
    sizes.push(i < extra ? base + 1 : base);
  }
  return sizes;
}

export function formBagTagCards(options: {
  members: readonly BagTagMember[];
  checkIns: Record<string, BagTagCheckIn>;
  settings: BagTagSettings;
  priorityHoleIndices: readonly number[];
  holeCount: number;
  holeNumbers?: readonly number[];
  rng?: () => number;
}): BagTagCardAssignment {
  const {
    members,
    checkIns,
    settings,
    priorityHoleIndices,
    holeCount,
    holeNumbers,
    rng = Math.random,
  } = options;

  if (holeCount < 1) {
    throw new Error('Course must have at least 1 hole.');
  }

  const eligible: BagTagCardPlayer[] = [];
  for (const member of members) {
    const checkIn = checkIns[member.id];
    if (!checkIn) continue;
    if (settings.requirePhysicalTag && !checkIn.broughtTag) {
      continue;
    }
    eligible.push({
      memberId: member.id,
      name: member.name,
      startingTag: checkIn.broughtTag ? member.currentTag : null,
    });
  }

  if (eligible.length < 2) {
    throw new Error(
      settings.requirePhysicalTag
        ? 'Check in at least 2 players with their physical bag tags to form cards.'
        : 'Check in at least 2 players to form cards.',
    );
  }

  const ordered = [...eligible];
  if (settings.cardGrouping === 'by-tag') {
    ordered.sort((a, b) => {
      const ta = a.startingTag ?? Number.POSITIVE_INFINITY;
      const tb = b.startingTag ?? Number.POSITIVE_INFINITY;
      if (ta !== tb) return ta - tb;
      return a.name.localeCompare(b.name);
    });
  } else {
    for (let i = ordered.length - 1; i > 0; i--) {
      const raw = rng();
      const clamped = Number.isFinite(raw) ? Math.min(Math.max(raw, 0), 0.999999999999) : 0;
      const j = Math.floor(clamped * (i + 1));
      const tmp = ordered[i]!;
      ordered[i] = ordered[j]!;
      ordered[j] = tmp;
    }
  }

  const sizes = computeBalancedCardSizes(ordered.length, settings.preferredCardSize);
  const cardCount = Math.min(sizes.length, holeCount);
  const cleanPriorities = sanitizePriorityHoles(priorityHoleIndices, holeCount);
  const activeHoles: number[] = [];
  const used = new Set<number>();
  for (const idx of cleanPriorities) {
    if (activeHoles.length >= cardCount) break;
    activeHoles.push(idx);
    used.add(idx);
  }
  for (let idx = 0; idx < holeCount && activeHoles.length < cardCount; idx++) {
    if (!used.has(idx)) {
      activeHoles.push(idx);
      used.add(idx);
    }
  }

  // Re-bucket if holeCount capped cardCount.
  const finalSizes =
    cardCount === sizes.length
      ? sizes
      : (() => {
          const base = Math.floor(ordered.length / cardCount);
          const extra = ordered.length % cardCount;
          return Array.from({ length: cardCount }, (_, i) => (i < extra ? base + 1 : base));
        })();

  const sortedActive = [...activeHoles].sort((a, b) => a - b);
  const gaps = computeBackwardGaps(sortedActive, holeCount);

  // Assign players to cards: for by-tag grouping, top card goes to the first priority hole
  // (usually Hole 1), while uneven larger cards in random mode go to largest backward gap.
  const holeOrder =
    settings.cardGrouping === 'by-tag'
      ? activeHoles
      : [...sortedActive].sort((a, b) => {
          const gapDiff = (gaps.get(b) ?? 0) - (gaps.get(a) ?? 0);
          if (gapDiff !== 0) return gapDiff;
          return a - b;
        });

  let cursor = 0;
  const cards: BagTagCard[] = holeOrder.map((holeIdx, i) => {
    const size = finalSizes[i]!;
    const players = ordered.slice(cursor, cursor + size);
    cursor += size;
    return {
      startingHoleIndex: holeIdx,
      startingHoleNumber: holeNumbers?.[holeIdx] ?? holeIdx + 1,
      players,
    };
  });

  if (settings.cardGrouping === 'random') {
    cards.sort((a, b) => a.startingHoleIndex - b.startingHoleIndex);
  }

  const uniqueSizes = new Set(cards.map((c) => c.players.length));
  return {
    cards,
    hasUnevenCards: uniqueSizes.size > 1,
    published: false,
  };
}

// Redistributes tags among a group using the accepted tie-break rule:
// 1) Rank players by ascending round score.
// 2) Break ties by lower starting tag number taking priority (ties never freeze original tags).
// 3) Sort participating tag numbers ascending and assign them in ranked order.
export function redistributeTagGroup(
  entries: readonly { memberId: string; name: string; cardHoleNumber: number; startingTag: number; score: number }[],
): BagTagSwapEntry[] {
  if (entries.length === 0) return [];
  const sortedTags = entries.map((e) => e.startingTag).sort((a, b) => a - b);
  const ranked = [...entries].sort((a, b) => {
    if (a.score !== b.score) return a.score - b.score;
    return a.startingTag - b.startingTag;
  });
  return ranked.map((player, idx) => ({
    memberId: player.memberId,
    name: player.name,
    cardHoleNumber: player.cardHoleNumber,
    score: player.score,
    startingTag: player.startingTag,
    newTag: sortedTags[idx]!,
  }));
}

export function calculateEventTagSwaps(
  assignment: BagTagCardAssignment,
  scoresByMemberId: Record<string, string>,
  mode: BagTagRedistributionMode,
): { swaps: BagTagSwapEntry[]; missingNames: string[] } {
  const missingNames: string[] = [];

  if (mode === 'within-card') {
    const allSwaps: BagTagSwapEntry[] = [];
    for (const card of assignment.cards) {
      const cardParticipants: {
        memberId: string;
        name: string;
        cardHoleNumber: number;
        startingTag: number;
        score: number;
      }[] = [];
      let cardComplete = true;

      for (const player of card.players) {
        if (player.startingTag === null) continue;
        const raw = (scoresByMemberId[player.memberId] ?? '').trim();
        const parsed = Number(raw);
        if (!/^\d+$/.test(raw) || !Number.isSafeInteger(parsed) || parsed < 1) {
          missingNames.push(player.name);
          cardComplete = false;
          continue;
        }
        cardParticipants.push({
          memberId: player.memberId,
          name: player.name,
          cardHoleNumber: card.startingHoleNumber,
          startingTag: player.startingTag,
          score: parsed,
        });
      }

      if (cardComplete && cardParticipants.length > 0) {
        allSwaps.push(...redistributeTagGroup(cardParticipants));
      }
    }
    return { swaps: allSwaps, missingNames };
  }

  // Event-wide redistribution across all tagged players on all cards.
  const allParticipants: {
    memberId: string;
    name: string;
    cardHoleNumber: number;
    startingTag: number;
    score: number;
  }[] = [];

  for (const card of assignment.cards) {
    for (const player of card.players) {
      if (player.startingTag === null) continue;
      const raw = (scoresByMemberId[player.memberId] ?? '').trim();
      const parsed = Number(raw);
      if (!/^\d+$/.test(raw) || !Number.isSafeInteger(parsed) || parsed < 1) {
        missingNames.push(player.name);
        continue;
      }
      allParticipants.push({
        memberId: player.memberId,
        name: player.name,
        cardHoleNumber: card.startingHoleNumber,
        startingTag: player.startingTag,
        score: parsed,
      });
    }
  }

  if (missingNames.length > 0) {
    return { swaps: [], missingNames };
  }
  return { swaps: redistributeTagGroup(allParticipants), missingNames: [] };
}

export function applyTagSwapsToRoster(
  members: readonly BagTagMember[],
  swaps: readonly BagTagSwapEntry[],
  now = new Date(),
): BagTagMember[] {
  const newTagById = new Map(swaps.map((s) => [s.memberId, s.newTag]));
  const timestamp = now.toISOString();
  return members
    .map((member) => {
      const updatedTag = newTagById.get(member.id);
      return updatedTag !== undefined
        ? { ...member, currentTag: updatedTag, updatedAt: timestamp }
        : member;
    })
    .sort((a, b) => a.currentTag - b.currentTag);
}

// Prefills member scores from matching singles rounds on the same course (newest first).
export function autofillBagTagScoresFromRounds(
  assignment: BagTagCardAssignment,
  courseId: string,
  rounds: readonly Round[],
  existingScores: Record<string, string>,
): Record<string, string> {
  const next = { ...existingScores };
  const courseRounds = rounds.filter((r) => r.course.id === courseId && r.format === 'singles');

  for (const card of assignment.cards) {
    for (const player of card.players) {
      if (next[player.memberId]?.trim()) continue;
      const targetName = player.name.trim().toLowerCase();
      for (const round of courseRounds) {
        const matched = round.players.find((p) => p.name.trim().toLowerCase() === targetName);
        if (!matched) continue;
        const t = totals(round, matched.id);
        if (t.played > 0) {
          next[player.memberId] = String(t.strokes);
          break;
        }
      }
    }
  }
  return next;
}

export function formatBagTagResultsSummary(record: BagTagEventRecord): string {
  const modeLabel = record.mode === 'within-card' ? 'Within-Card Swap' : 'Event-Wide Swap';
  const lines: string[] = [
    `HyzerCaddy Bag Tag Results — ${record.courseName}`,
    modeLabel,
    '',
  ];
  for (const entry of record.entries) {
    const arrow =
      entry.newTag === entry.startingTag
        ? `kept #${entry.newTag}`
        : `#${entry.startingTag} → #${entry.newTag}`;
    lines.push(`• ${entry.name} (${entry.score}): ${arrow}`);
  }
  return lines.join('\n');
}

export function parseBagTagLeagueState(raw: string | null): BagTagLeagueState {
  if (!raw) return createEmptyBagTagState();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return createEmptyBagTagState();
    }
    const obj = parsed as Record<string, unknown>;
    const rawSettings =
      typeof obj.settings === 'object' && obj.settings !== null
        ? (obj.settings as Record<string, unknown>)
        : {};
    const settings: BagTagSettings = {
      redistributionMode:
        rawSettings.redistributionMode === 'event-wide' ? 'event-wide' : 'within-card',
      cardGrouping: rawSettings.cardGrouping === 'random' ? 'random' : 'by-tag',
      preferredCardSize: rawSettings.preferredCardSize === 3 ? 3 : 4,
      requirePhysicalTag:
        typeof rawSettings.requirePhysicalTag === 'boolean'
          ? rawSettings.requirePhysicalTag
          : true,
    };

    const members: BagTagMember[] = Array.isArray(obj.members)
      ? obj.members
          .filter(
            (m): m is BagTagMember =>
              typeof m === 'object' &&
              m !== null &&
              typeof (m as Record<string, unknown>).id === 'string' &&
              typeof (m as Record<string, unknown>).name === 'string' &&
              typeof (m as Record<string, unknown>).currentTag === 'number' &&
              Number.isSafeInteger((m as Record<string, unknown>).currentTag) &&
              ((m as Record<string, unknown>).currentTag as number) >= 1,
          )
          .map((m) => ({
            id: m.id,
            name: m.name,
            currentTag: m.currentTag,
            createdAt: typeof m.createdAt === 'string' ? m.createdAt : '',
            updatedAt: typeof m.updatedAt === 'string' ? m.updatedAt : '',
          }))
          .sort((a, b) => a.currentTag - b.currentTag)
      : [];

    const checkIns: Record<string, BagTagCheckIn> = {};
    if (typeof obj.checkIns === 'object' && obj.checkIns !== null && !Array.isArray(obj.checkIns)) {
      for (const [memberId, val] of Object.entries(obj.checkIns as Record<string, unknown>)) {
        if (typeof val === 'object' && val !== null) {
          const ci = val as Record<string, unknown>;
          checkIns[memberId] = {
            memberId,
            broughtTag: Boolean(ci.broughtTag),
          };
        }
      }
    }

    const scores: Record<string, string> = {};
    if (typeof obj.scores === 'object' && obj.scores !== null && !Array.isArray(obj.scores)) {
      for (const [k, v] of Object.entries(obj.scores as Record<string, unknown>)) {
        if (typeof v === 'string') scores[k] = v;
      }
    }

    const assignment =
      typeof obj.assignment === 'object' &&
      obj.assignment !== null &&
      Array.isArray((obj.assignment as Record<string, unknown>).cards)
        ? (obj.assignment as BagTagCardAssignment)
        : null;

    const history: BagTagEventRecord[] = Array.isArray(obj.history)
      ? (obj.history as BagTagEventRecord[])
      : [];

    return { settings, members, checkIns, scores, assignment, history };
  } catch {
    return createEmptyBagTagState();
  }
}
