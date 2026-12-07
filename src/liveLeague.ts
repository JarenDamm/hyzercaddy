import type { BagTagCard } from './bagTags';
import { readPublicCloudConfig, type CloudConfig } from './cloud';
import { decodeCourse, type Course } from './course';
import type { LeagueCard } from './league';
import {
  formatTeamName,
  totals,
  type CtpReport,
  type Round,
  type RoundMode,
  type SoloRule,
} from './round';
import type { AuthSession } from './secureSession';

export type LiveLeagueFormat = 'doubles' | 'bag-tags';
export type LiveLeagueStatus = 'live' | 'finalized';

export type LiveLeagueParticipant = {
  name: string;
  members?: string[];
  soloRule?: SoloRule;
  memberId?: string;
  startingTag?: number | null;
};

export type LiveCardParticipantScore = {
  participantName: string;
  memberId?: string;
  startingTag?: number | null;
  strokes: number;
  relativePar: number;
  holesCompleted: number;
  totalHoles: number;
  finished: boolean;
};

export type LiveLeagueCardSnapshot = {
  id: string;
  cardIndex: number;
  startingHoleIndex: number;
  startingHoleNumber: number;
  participants: LiveLeagueParticipant[];
  scores: LiveCardParticipantScore[];
  submissionVersion: number;
  lastSubmittedAt: string | null;
};

export type LiveLeagueCtpReport = {
  id: string;
  cardId: string;
  holeIndex: number;
  holeNumber: number;
  playerName: string;
  recordedAt: string;
};

export type LiveLeagueEventSnapshot = {
  id: string;
  eventCode: string;
  format: LiveLeagueFormat;
  title: string;
  courseId: string;
  courseName: string;
  courseSnapshot: Course;
  roundMode: RoundMode;
  ctpHoleIndices: number[];
  confirmedCtpWinners: Record<string, string>;
  status: LiveLeagueStatus;
  cards: LiveLeagueCardSnapshot[];
  ctpReports: LiveLeagueCtpReport[];
  updatedAt: string;
  fetchedAt: string;
};

export type PublishLiveLeaguePayload = {
  format: LiveLeagueFormat;
  title: string;
  courseId: string;
  courseName: string;
  courseSnapshot: Course;
  roundMode: RoundMode;
  ctpHoleIndices: number[];
  cards: {
    startingHoleIndex: number;
    startingHoleNumber: number;
    participants: LiveLeagueParticipant[];
  }[];
};

export type PublishLiveLeagueResult = {
  snapshot: LiveLeagueEventSnapshot;
  directorSecret: string;
  cardCodes: Record<string, string>;
};

export type ClaimLiveCardResult = {
  cardId: string;
  cardIndex: number;
  startingHoleNumber: number;
  snapshot: LiveLeagueEventSnapshot;
};

export type HostedLiveLeague = {
  snapshot: LiveLeagueEventSnapshot;
  directorSecret: string;
  cardCodes: Record<string, string>;
};

export type JoinedLiveLeague = {
  snapshot: LiveLeagueEventSnapshot;
  claimedCardId?: string;
  scorekeeperCode?: string;
};

export type LiveLeagueSyncQueueItem = {
  eventCode: string;
  cardId: string;
  scorekeeperCode: string;
  scores: LiveCardParticipantScore[];
  ctpReports: CtpReport[];
  clientVersion: number;
  queuedAt: string;
};

export type LiveLeagueLocalState = {
  hosted: HostedLiveLeague | null;
  joined: JoinedLiveLeague | null;
  pendingSyncs: LiveLeagueSyncQueueItem[];
  lastSyncError: string | null;
};

export type LiveStandingRow = {
  key: string;
  rankLabel: string;
  participantName: string;
  memberId?: string;
  startingTag?: number | null;
  cardId: string;
  cardHoleNumber: number;
  strokes: number;
  relativePar: number;
  holesCompleted: number;
  totalHoles: number;
  finished: boolean;
  isMyCard: boolean;
  localUnsynced: boolean;
  lastSubmittedAt: string | null;
};

export type LiveSyncStatusInfo = {
  tone: 'live' | 'offline' | 'stale';
  badge: string;
  detail: string;
};

export const LIVE_LEAGUE_QR_PREFIX = 'HCL1:';

export type DecodedLiveLeagueQr = {
  eventCode: string;
  cardCode?: string;
};

export type ReissueCardCodeResult = {
  cardId: string;
  scorekeeperCode: string;
  snapshot: LiveLeagueEventSnapshot;
};

export interface LiveLeagueClient {
  readonly configured: boolean;
  publishEvent(
    payload: PublishLiveLeaguePayload,
    session?: AuthSession | null,
  ): Promise<PublishLiveLeagueResult>;
  getEvent(eventCode: string): Promise<LiveLeagueEventSnapshot>;
  claimCard(eventCode: string, scorekeeperCode: string): Promise<ClaimLiveCardResult>;
  submitCardProgress(input: {
    eventCode: string;
    cardId: string;
    scorekeeperCode: string;
    scores: LiveCardParticipantScore[];
    ctpReports: CtpReport[];
    clientVersion: number;
    session?: AuthSession | null;
  }): Promise<LiveLeagueEventSnapshot>;
  updateDirectorState(input: {
    eventCode: string;
    directorSecret: string;
    confirmedCtpWinners?: Record<string, string>;
    status?: LiveLeagueStatus;
    session?: AuthSession | null;
  }): Promise<LiveLeagueEventSnapshot>;
  reissueCardCode(input: {
    eventCode: string;
    cardId: string;
    directorSecret: string;
    session?: AuthSession | null;
  }): Promise<ReissueCardCodeResult>;
  directorOverrideCardScores(input: {
    eventCode: string;
    cardId: string;
    directorSecret: string;
    scores: LiveCardParticipantScore[];
    session?: AuthSession | null;
  }): Promise<LiveLeagueEventSnapshot>;
}

export function normalizeLeagueCode(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase();
}

export function encodeLiveLeagueQr(eventCode: string, cardCode?: string): string {
  const cleanEvent = normalizeLeagueCode(eventCode);
  const cleanCard = cardCode ? normalizeLeagueCode(cardCode) : '';
  return cleanCard
    ? `${LIVE_LEAGUE_QR_PREFIX}${cleanEvent}:${cleanCard}`
    : `${LIVE_LEAGUE_QR_PREFIX}${cleanEvent}`;
}

export function decodeLiveLeagueQr(raw: string): DecodedLiveLeagueQr | null {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed.toUpperCase().startsWith(LIVE_LEAGUE_QR_PREFIX)) return null;
  const body = trimmed.slice(LIVE_LEAGUE_QR_PREFIX.length);
  const parts = body.split(':').map(normalizeLeagueCode).filter(Boolean);
  if (parts.length === 0 || parts[0]!.length < 4) return null;
  if (parts.length >= 2 && parts[1]!.length >= 4) {
    return { eventCode: parts[0]!, cardCode: parts[1]! };
  }
  return { eventCode: parts[0]! };
}

export function createEmptyLiveLeagueLocalState(): LiveLeagueLocalState {
  return {
    hosted: null,
    joined: null,
    pendingSyncs: [],
    lastSyncError: null,
  };
}

export function buildDoublesPublishPayload(options: {
  course: Course;
  cards: readonly LeagueCard[];
  roundMode: RoundMode;
  ctpHoleIndices: readonly number[];
  title?: string;
}): PublishLiveLeaguePayload {
  return {
    format: 'doubles',
    title: options.title?.trim() || `${options.course.name} Doubles`,
    courseId: options.course.id,
    courseName: options.course.name,
    courseSnapshot: options.course,
    roundMode: options.roundMode,
    ctpHoleIndices: [...options.ctpHoleIndices],
    cards: options.cards.map((card) => ({
      startingHoleIndex: card.startingHoleIndex,
      startingHoleNumber: card.startingHoleNumber,
      participants: card.teams.map((team) => ({
        name: team.name?.trim() || formatTeamName(team.members),
        members: [...team.members],
        ...(team.members.length === 1 && team.soloRule ? { soloRule: team.soloRule } : {}),
      })),
    })),
  };
}

export function buildBagTagPublishPayload(options: {
  course: Course;
  cards: readonly BagTagCard[];
  roundMode: RoundMode;
  ctpHoleIndices: readonly number[];
  title?: string;
}): PublishLiveLeaguePayload {
  return {
    format: 'bag-tags',
    title: options.title?.trim() || `${options.course.name} Bag Tags`,
    courseId: options.course.id,
    courseName: options.course.name,
    courseSnapshot: options.course,
    roundMode: options.roundMode,
    ctpHoleIndices: [...options.ctpHoleIndices],
    cards: options.cards.map((card) => ({
      startingHoleIndex: card.startingHoleIndex,
      startingHoleNumber: card.startingHoleNumber,
      participants: card.players.map((p) => ({
        name: p.name,
        memberId: p.memberId,
        startingTag: p.startingTag,
      })),
    })),
  };
}

export function buildLiveScoresFromRound(
  round: Round,
  cardParticipants?: readonly LiveLeagueParticipant[],
): LiveCardParticipantScore[] {
  const totalHoles = round.holes.length;
  return round.players.map((player, idx) => {
    const stat = totals(round, player.id);
    const matched =
      cardParticipants?.find(
        (p) => p.name.trim().toLowerCase() === player.name.trim().toLowerCase(),
      ) ?? cardParticipants?.[idx];
    const skippedCount = round.holes.reduce(
      (sum, hole) => sum + (hole.scores[player.id] === 'skipped' ? 1 : 0),
      0,
    );
    const holesCompleted = stat.played;
    const finished =
      round.status === 'finished' || (totalHoles > 0 && stat.played + skippedCount >= totalHoles);

    return {
      participantName: player.name,
      ...(matched?.memberId ? { memberId: matched.memberId } : {}),
      ...(matched?.startingTag !== undefined ? { startingTag: matched.startingTag } : {}),
      strokes: stat.strokes,
      relativePar: stat.relative,
      holesCompleted,
      totalHoles,
      finished,
    };
  });
}

export function computeLiveStandings(
  snapshot: LiveLeagueEventSnapshot,
  options?: {
    myCardId?: string | null;
    localOverlay?: { cardId: string; scores: LiveCardParticipantScore[]; unsynced: boolean } | null;
  },
): LiveStandingRow[] {
  const myCardId = options?.myCardId ?? null;
  const overlay = options?.localOverlay ?? null;
  const totalHolesDefault = snapshot.courseSnapshot.holes.length;

  const rawRows: Omit<LiveStandingRow, 'rankLabel'>[] = [];
  for (const card of snapshot.cards) {
    const useOverlay = overlay && overlay.cardId === card.id;
    const sourceScores = useOverlay ? overlay.scores : card.scores;
    const scoreByName = new Map(
      sourceScores.map((s) => [s.participantName.trim().toLowerCase(), s]),
    );

    const entries =
      card.participants.length > 0
        ? card.participants.map((p, idx) => {
            const matched =
              scoreByName.get(p.name.trim().toLowerCase()) ?? sourceScores[idx] ?? null;
            return {
              participantName: p.name,
              memberId: p.memberId ?? matched?.memberId,
              startingTag: p.startingTag ?? matched?.startingTag,
              strokes: matched?.strokes ?? 0,
              relativePar: matched?.relativePar ?? 0,
              holesCompleted: matched?.holesCompleted ?? 0,
              totalHoles: matched?.totalHoles ?? totalHolesDefault,
              finished: matched?.finished ?? false,
            };
          })
        : sourceScores.map((s) => ({
            participantName: s.participantName,
            memberId: s.memberId,
            startingTag: s.startingTag,
            strokes: s.strokes,
            relativePar: s.relativePar,
            holesCompleted: s.holesCompleted,
            totalHoles: s.totalHoles || totalHolesDefault,
            finished: s.finished,
          }));

    entries.forEach((entry, idx) => {
      rawRows.push({
        key: `${card.id}:${entry.memberId ?? entry.participantName}:${idx}`,
        participantName: entry.participantName,
        memberId: entry.memberId,
        startingTag: entry.startingTag,
        cardId: card.id,
        cardHoleNumber: card.startingHoleNumber,
        strokes: entry.strokes,
        relativePar: entry.relativePar,
        holesCompleted: entry.holesCompleted,
        totalHoles: entry.totalHoles,
        finished: entry.finished,
        isMyCard: myCardId === card.id,
        localUnsynced: Boolean(useOverlay && overlay.unsynced),
        lastSubmittedAt: card.lastSubmittedAt,
      });
    });
  }

  rawRows.sort((a, b) => {
    const aPlayed = a.holesCompleted > 0 ? 1 : 0;
    const bPlayed = b.holesCompleted > 0 ? 1 : 0;
    if (aPlayed !== bPlayed) return bPlayed - aPlayed;
    if (aPlayed === 1) {
      if (a.relativePar !== b.relativePar) return a.relativePar - b.relativePar;
      if (a.strokes !== b.strokes) return a.strokes - b.strokes;
      if (a.holesCompleted !== b.holesCompleted) return b.holesCompleted - a.holesCompleted;
    }
    if (
      typeof a.startingTag === 'number' &&
      typeof b.startingTag === 'number' &&
      a.startingTag !== b.startingTag
    ) {
      return a.startingTag - b.startingTag;
    }
    return a.participantName.localeCompare(b.participantName);
  });

  // Compute rank labels with ties (e.g. 1, T2, T2, 4, or — when 0 holes played).
  const scoredRows = rawRows.filter((r) => r.holesCompleted > 0);
  const rankMap = new Map<string, string>();
  let index = 0;
  while (index < scoredRows.length) {
    const curr = scoredRows[index]!;
    let end = index + 1;
    while (
      end < scoredRows.length &&
      scoredRows[end]!.relativePar === curr.relativePar &&
      scoredRows[end]!.strokes === curr.strokes &&
      scoredRows[end]!.holesCompleted === curr.holesCompleted
    ) {
      end += 1;
    }
    const tied = end - index > 1;
    const label = tied ? `T${index + 1}` : String(index + 1);
    for (let k = index; k < end; k++) {
      rankMap.set(scoredRows[k]!.key, label);
    }
    index = end;
  }

  return rawRows.map((row) => ({
    ...row,
    rankLabel: rankMap.get(row.key) ?? '—',
  }));
}

export function formatLiveSyncStatus(
  fetchedAt: string | null,
  pendingCount: number,
  lastError: string | null,
  now = new Date(),
): LiveSyncStatusInfo {
  const fetchedMs = fetchedAt ? Date.parse(fetchedAt) : Number.NaN;
  const ageSeconds = Number.isFinite(fetchedMs)
    ? Math.max(0, Math.floor((now.getTime() - fetchedMs) / 1000))
    : null;
  const ageText =
    ageSeconds === null
      ? 'not yet synced'
      : ageSeconds < 45
        ? 'just now'
        : ageSeconds < 3600
          ? `${Math.floor(ageSeconds / 60)}m ago`
          : `${Math.floor(ageSeconds / 3600)}h ago`;

  if (pendingCount > 0 || lastError) {
    const pendingPart =
      pendingCount > 0
        ? `${pendingCount} unsynced ${pendingCount === 1 ? 'update' : 'updates'} queued locally`
        : 'Showing cached league scores';
    return {
      tone: 'offline',
      badge: 'OFFLINE · CACHED',
      detail: `${pendingPart} · Last sync ${ageText}`,
    };
  }

  if (ageSeconds !== null && ageSeconds >= 180) {
    return {
      tone: 'stale',
      badge: 'CACHED',
      detail: `Last refreshed ${ageText} · Tap Refresh for latest scores`,
    };
  }

  return {
    tone: 'live',
    badge: 'LIVE',
    detail: `Provisional standings · Synced ${ageText}`,
  };
}

export function mergeLiveCtpReports(
  localByHole: Record<number, CtpReport[]>,
  liveSnapshot: LiveLeagueEventSnapshot | null,
): Record<number, CtpReport[]> {
  const merged: Record<number, CtpReport[]> = {};
  const seen = new Set<string>();

  for (const [holeKey, reports] of Object.entries(localByHole)) {
    const holeIdx = Number(holeKey);
    const bucket = merged[holeIdx] ?? [];
    for (const r of reports) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      bucket.push(r);
    }
    merged[holeIdx] = bucket;
  }

  if (liveSnapshot) {
    for (const r of liveSnapshot.ctpReports) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      const bucket = merged[r.holeIndex] ?? [];
      bucket.push({
        id: r.id,
        holeIndex: r.holeIndex,
        holeNumber: r.holeNumber,
        playerName: r.playerName,
        recordedAt: r.recordedAt,
      });
      merged[r.holeIndex] = bucket;
    }
  }

  for (const key of Object.keys(merged)) {
    merged[Number(key)]!.sort((a, b) => a.recordedAt.localeCompare(b.recordedAt));
  }
  return merged;
}

export function extractLiveBagTagScores(
  snapshot: LiveLeagueEventSnapshot,
): Record<string, string> {
  const result: Record<string, string> = {};
  for (const card of snapshot.cards) {
    for (const score of card.scores) {
      if (score.holesCompleted > 0 && score.strokes > 0) {
        const matched =
          score.memberId ??
          card.participants.find(
            (p) => p.name.trim().toLowerCase() === score.participantName.trim().toLowerCase(),
          )?.memberId;
        if (matched) {
          result[matched] = String(score.strokes);
        }
      }
    }
  }
  return result;
}

export function formatLiveEventShareText(
  snapshot: LiveLeagueEventSnapshot,
  cardCodes?: Record<string, string>,
): string {
  const lines: string[] = [
    `HyzerCaddy Live League — ${snapshot.title}`,
    `Event Code (Live Standings): ${snapshot.eventCode}`,
    `Open HyzerCaddy → League → Join Live Event and enter ${snapshot.eventCode} to follow live scores.`,
  ];

  if (cardCodes && Object.keys(cardCodes).length > 0) {
    lines.push('');
    lines.push('Card Scorekeeper Codes (1 scorekeeper per card):');
    for (const card of snapshot.cards) {
      const code = cardCodes[card.id];
      const names = card.participants.map((p) => p.name).join(', ');
      lines.push(
        `  • Hole ${card.startingHoleNumber}${code ? ` — Code: ${code}` : ''} (${names})`,
      );
    }
  }

  return lines.join('\n');
}

export function enqueueLiveSyncItem(
  queue: readonly LiveLeagueSyncQueueItem[],
  item: LiveLeagueSyncQueueItem,
): LiveLeagueSyncQueueItem[] {
  // Collapse multiple queued score snapshots for the same (eventCode, cardId) while
  // unioning all CTP reports so no offline CTP claim is ever dropped.
  const existing = queue.find(
    (entry) => entry.eventCode === item.eventCode && entry.cardId === item.cardId,
  );
  if (!existing) {
    return [...queue, item];
  }
  const mergedCtp = new Map<string, CtpReport>();
  for (const r of existing.ctpReports) mergedCtp.set(r.id, r);
  for (const r of item.ctpReports) mergedCtp.set(r.id, r);

  const mergedItem: LiveLeagueSyncQueueItem = {
    ...item,
    clientVersion: Math.max(existing.clientVersion, item.clientVersion),
    ctpReports: Array.from(mergedCtp.values()).sort((a, b) =>
      a.recordedAt.localeCompare(b.recordedAt),
    ),
  };
  return queue.map((entry) =>
    entry.eventCode === item.eventCode && entry.cardId === item.cardId ? mergedItem : entry,
  );
}

function parseSnapshotObject(raw: unknown, fallbackFetchedAt?: string): LiveLeagueEventSnapshot | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;
  if (
    typeof obj.id !== 'string' ||
    typeof obj.eventCode !== 'string' ||
    (obj.format !== 'doubles' && obj.format !== 'bag-tags') ||
    typeof obj.title !== 'string' ||
    typeof obj.courseId !== 'string' ||
    typeof obj.courseName !== 'string' ||
    typeof obj.courseSnapshot !== 'object' ||
    obj.courseSnapshot === null
  ) {
    return null;
  }

  let courseSnapshot: Course;
  try {
    courseSnapshot = decodeCourse(JSON.stringify(obj.courseSnapshot));
  } catch {
    return null;
  }

  const cards: LiveLeagueCardSnapshot[] = Array.isArray(obj.cards)
    ? obj.cards
        .filter((c): c is Record<string, unknown> => typeof c === 'object' && c !== null)
        .map((c, idx) => ({
          id: String(c.id ?? ''),
          cardIndex: typeof c.cardIndex === 'number' ? c.cardIndex : idx,
          startingHoleIndex: typeof c.startingHoleIndex === 'number' ? c.startingHoleIndex : 0,
          startingHoleNumber: typeof c.startingHoleNumber === 'number' ? c.startingHoleNumber : 1,
          participants: Array.isArray(c.participants)
            ? (c.participants as LiveLeagueParticipant[])
            : [],
          scores: Array.isArray(c.scores) ? (c.scores as LiveCardParticipantScore[]) : [],
          submissionVersion: typeof c.submissionVersion === 'number' ? c.submissionVersion : 0,
          lastSubmittedAt: typeof c.lastSubmittedAt === 'string' ? c.lastSubmittedAt : null,
        }))
    : [];

  const ctpReports: LiveLeagueCtpReport[] = Array.isArray(obj.ctpReports)
    ? obj.ctpReports
        .filter((r): r is Record<string, unknown> => typeof r === 'object' && r !== null)
        .map((r) => ({
          id: String(r.id ?? ''),
          cardId: String(r.cardId ?? ''),
          holeIndex: Number(r.holeIndex ?? 0),
          holeNumber: Number(r.holeNumber ?? 1),
          playerName: String(r.playerName ?? ''),
          recordedAt: String(r.recordedAt ?? ''),
        }))
        .filter((r) => r.id.length > 0 && r.playerName.length > 0)
    : [];

  const confirmedCtpWinners: Record<string, string> = {};
  if (
    typeof obj.confirmedCtpWinners === 'object' &&
    obj.confirmedCtpWinners !== null &&
    !Array.isArray(obj.confirmedCtpWinners)
  ) {
    for (const [k, v] of Object.entries(obj.confirmedCtpWinners as Record<string, unknown>)) {
      if (typeof v === 'string' && v.trim()) confirmedCtpWinners[k] = v.trim();
    }
  }

  return {
    id: obj.id,
    eventCode: normalizeLeagueCode(obj.eventCode),
    format: obj.format,
    title: obj.title,
    courseId: obj.courseId,
    courseName: obj.courseName,
    courseSnapshot,
    roundMode: obj.roundMode === 'fixed' ? 'fixed' : 'random',
    ctpHoleIndices: Array.isArray(obj.ctpHoleIndices)
      ? obj.ctpHoleIndices.filter((n): n is number => typeof n === 'number' && Number.isInteger(n))
      : [],
    confirmedCtpWinners,
    status: obj.status === 'finalized' ? 'finalized' : 'live',
    cards,
    ctpReports,
    updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
    fetchedAt:
      typeof obj.fetchedAt === 'string'
        ? obj.fetchedAt
        : fallbackFetchedAt ?? new Date().toISOString(),
  };
}

export function parseLiveLeagueLocalState(raw: string | null): LiveLeagueLocalState {
  if (!raw) return createEmptyLiveLeagueLocalState();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return createEmptyLiveLeagueLocalState();
    }
    const obj = parsed as Record<string, unknown>;

    let hosted: HostedLiveLeague | null = null;
    if (typeof obj.hosted === 'object' && obj.hosted !== null) {
      const h = obj.hosted as Record<string, unknown>;
      const snapshot = parseSnapshotObject(h.snapshot);
      if (snapshot && typeof h.directorSecret === 'string' && h.directorSecret.length > 0) {
        const cardCodes: Record<string, string> = {};
        if (typeof h.cardCodes === 'object' && h.cardCodes !== null) {
          for (const [k, v] of Object.entries(h.cardCodes as Record<string, unknown>)) {
            if (typeof v === 'string') cardCodes[k] = v;
          }
        }
        hosted = { snapshot, directorSecret: h.directorSecret, cardCodes };
      }
    }

    let joined: JoinedLiveLeague | null = null;
    if (typeof obj.joined === 'object' && obj.joined !== null) {
      const j = obj.joined as Record<string, unknown>;
      const snapshot = parseSnapshotObject(j.snapshot);
      if (snapshot) {
        joined = {
          snapshot,
          ...(typeof j.claimedCardId === 'string' ? { claimedCardId: j.claimedCardId } : {}),
          ...(typeof j.scorekeeperCode === 'string' ? { scorekeeperCode: j.scorekeeperCode } : {}),
        };
      }
    }

    const pendingSyncs: LiveLeagueSyncQueueItem[] = Array.isArray(obj.pendingSyncs)
      ? obj.pendingSyncs.filter(
          (item): item is LiveLeagueSyncQueueItem =>
            typeof item === 'object' &&
            item !== null &&
            typeof (item as Record<string, unknown>).eventCode === 'string' &&
            typeof (item as Record<string, unknown>).cardId === 'string' &&
            typeof (item as Record<string, unknown>).scorekeeperCode === 'string' &&
            Array.isArray((item as Record<string, unknown>).scores),
        )
      : [];

    const lastSyncError = typeof obj.lastSyncError === 'string' ? obj.lastSyncError : null;

    return { hosted, joined, pendingSyncs, lastSyncError };
  } catch {
    return createEmptyLiveLeagueLocalState();
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function extractRpcError(body: unknown, fallback: string): string {
  if (typeof body === 'object' && body !== null) {
    const obj = body as Record<string, unknown>;
    const candidate = obj.message ?? obj.msg ?? obj.error_description ?? obj.error;
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  return fallback;
}

export function createSupabaseLiveLeagueClient(
  config: CloudConfig | null = readPublicCloudConfig(),
  fetchImpl: FetchLike = fetch,
): LiveLeagueClient {
  function requireConfig(): CloudConfig {
    if (!config) {
      throw new Error(
        'Live league sync requires Supabase configuration. Offline league play still works on this device.',
      );
    }
    return config;
  }

  async function callRpc(
    name: string,
    body: Record<string, unknown>,
    session?: AuthSession | null,
  ): Promise<unknown> {
    const cfg = requireConfig();
    let response: Response;
    try {
      response = await fetchImpl(`${cfg.url}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session?.accessToken || cfg.anonKey}`,
        },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error('Offline — saved locally and will sync when connectivity returns.');
    }

    const text = await response.text();
    let parsed: unknown = null;
    if (text) {
      try {
        parsed = JSON.parse(text);
      } catch {
        parsed = null;
      }
    }
    if (!response.ok) {
      throw new Error(extractRpcError(parsed, `Live league request failed (${response.status}).`));
    }
    return parsed;
  }

  return {
    configured: config !== null,

    async publishEvent(payload, session) {
      const result = await callRpc('publish_live_league_event', { p_payload: payload }, session);
      if (!result || typeof result !== 'object') {
        throw new Error('Live league publish returned an empty response.');
      }
      const obj = result as Record<string, unknown>;
      const snapshot = parseSnapshotObject(obj.snapshot, new Date().toISOString());
      if (!snapshot || typeof obj.directorSecret !== 'string') {
        throw new Error('Live league publish response was missing event details.');
      }
      const cardCodes: Record<string, string> = {};
      if (typeof obj.cardCodes === 'object' && obj.cardCodes !== null) {
        for (const [k, v] of Object.entries(obj.cardCodes as Record<string, unknown>)) {
          if (typeof v === 'string') cardCodes[k] = v;
        }
      }
      return {
        snapshot,
        directorSecret: obj.directorSecret,
        cardCodes,
      };
    },

    async getEvent(eventCode) {
      const code = normalizeLeagueCode(eventCode);
      if (code.length < 4) throw new Error('Enter a valid event code.');
      const result = await callRpc('get_live_league_event', { p_event_code: code });
      const snapshot = parseSnapshotObject(result, new Date().toISOString());
      if (!snapshot) {
        throw new Error(`Could not load live league event ${code}.`);
      }
      return snapshot;
    },

    async claimCard(eventCode, scorekeeperCode) {
      const code = normalizeLeagueCode(eventCode);
      const cardCode = normalizeLeagueCode(scorekeeperCode);
      if (code.length < 4 || cardCode.length < 4) {
        throw new Error('Enter both the event code and your card scorekeeper code.');
      }
      const result = await callRpc('claim_live_league_card', {
        p_event_code: code,
        p_scorekeeper_code: cardCode,
      });
      if (!result || typeof result !== 'object') {
        throw new Error('Could not claim that card.');
      }
      const obj = result as Record<string, unknown>;
      const snapshot = parseSnapshotObject(obj.snapshot, new Date().toISOString());
      if (!snapshot || typeof obj.cardId !== 'string') {
        throw new Error('Card claim response was incomplete.');
      }
      return {
        cardId: obj.cardId,
        cardIndex: Number(obj.cardIndex ?? 0),
        startingHoleNumber: Number(obj.startingHoleNumber ?? 1),
        snapshot,
      };
    },

    async submitCardProgress(input) {
      const result = await callRpc(
        'submit_live_card_progress',
        {
          p_event_code: normalizeLeagueCode(input.eventCode),
          p_card_id: input.cardId,
          p_scorekeeper_code: input.scorekeeperCode,
          p_scores: input.scores,
          p_ctp_reports: input.ctpReports,
          p_client_version: input.clientVersion,
        },
        input.session,
      );
      const snapshot = parseSnapshotObject(result, new Date().toISOString());
      if (!snapshot) {
        throw new Error('Card sync response was empty.');
      }
      return snapshot;
    },

    async updateDirectorState(input) {
      const result = await callRpc(
        'update_live_league_director_state',
        {
          p_event_code: normalizeLeagueCode(input.eventCode),
          p_director_secret: input.directorSecret,
          p_confirmed_ctp_winners: input.confirmedCtpWinners ?? null,
          p_status: input.status ?? null,
        },
        input.session,
      );
      const snapshot = parseSnapshotObject(result, new Date().toISOString());
      if (!snapshot) {
        throw new Error('Director update response was empty.');
      }
      return snapshot;
    },

    async reissueCardCode(input) {
      const result = await callRpc(
        'reissue_live_card_code',
        {
          p_event_code: normalizeLeagueCode(input.eventCode),
          p_card_id: input.cardId,
          p_director_secret: input.directorSecret,
        },
        input.session,
      );
      if (!result || typeof result !== 'object') {
        throw new Error('Reissue card code response was empty.');
      }
      const obj = result as Record<string, unknown>;
      const snapshot = parseSnapshotObject(obj.snapshot, new Date().toISOString());
      if (!snapshot || typeof obj.cardId !== 'string' || typeof obj.scorekeeperCode !== 'string') {
        throw new Error('Reissue card code response was incomplete.');
      }
      return {
        cardId: obj.cardId,
        scorekeeperCode: normalizeLeagueCode(obj.scorekeeperCode),
        snapshot,
      };
    },

    async directorOverrideCardScores(input) {
      const result = await callRpc(
        'director_override_live_card_scores',
        {
          p_event_code: normalizeLeagueCode(input.eventCode),
          p_card_id: input.cardId,
          p_director_secret: input.directorSecret,
          p_scores: input.scores,
        },
        input.session,
      );
      const snapshot = parseSnapshotObject(result, new Date().toISOString());
      if (!snapshot) {
        throw new Error('Director score override response was empty.');
      }
      return snapshot;
    },
  };
}

export const defaultLiveLeagueClient = createSupabaseLiveLeagueClient();
