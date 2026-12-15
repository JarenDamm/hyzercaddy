import {
  createEmptyBagTagState,
  parseBagTagLeagueState,
  type BagTagEventRecord,
  type BagTagLeagueState,
  type BagTagMember,
} from './bagTags';
import {
  createEmptyProfile,
  parseCaddyBook,
  parsePlayerProfile,
  type CaddyBook,
  type Disc,
  type PlayerProfile,
} from './caddy';
import { readPublicCloudConfig, type CloudConfig } from './cloud';
import { decodeCourse, sampleCourse, type Course } from './course';
import { decodeLayout, type PredefinedLayout } from './layout';
import {
  parseLeagueEventArchive,
  parseLeagueTemplates,
  type LeagueEventArchiveRecord,
  type LeagueTemplate,
} from './league';
import { decodeRound, type Round } from './round';
import {
  createEmptyAcePotState,
  parseAcePotState,
  type AcePotClaim,
  type AcePotState,
} from './sideGames';
import {
  createEmptyPuttingLeagueState,
  mergePuttingLeagueStates,
  parsePuttingLeagueState,
  type PuttingLeagueState,
} from './puttingLeague';
import {
  createEmptySeasonLeagueState,
  mergeSeasonLeagueStates,
  parseSeasonLeagueState,
  type SeasonLeagueState,
} from './season';
import {
  detectScorecardPreset,
  parseScorecardLayoutPrefs,
  type ScorecardLayoutPrefs,
} from './scorecardLayout';
import type { AuthSession } from './secureSession';

export type SyncedAppearancePrefs = {
  theme: 'system' | 'dark' | 'light';
  colorTheme: 'forest' | 'ocean' | 'sunset' | 'violet' | 'canyon' | 'mono';
};

export type PersonalBackupPayload = {
  schemaVersion: 1;
  exportedAt: string;
  profile: PlayerProfile;
  caddyBook: CaddyBook;
  courses: Course[];
  layouts: PredefinedLayout[];
  finishedRounds: Round[];
  savedPriorityHoles: Record<string, number[]>;
  bagTagState: BagTagLeagueState;
  leagueTemplates?: LeagueTemplate[];
  leagueArchive?: LeagueEventArchiveRecord[];
  acePot?: AcePotState;
  seasonState?: SeasonLeagueState;
  puttingState?: PuttingLeagueState;
  scorecardLayout?: ScorecardLayoutPrefs;
  appearance?: SyncedAppearancePrefs;
};

export type RemotePersonalBackup = {
  revision: number;
  updatedAt: string;
  payload: PersonalBackupPayload;
};

export type PersonalSyncMeta = {
  lastSyncedAt: string;
  revision: number;
  userEmail: string;
};

export type PersonalMergeStats = {
  addedCourses: number;
  addedLayouts: number;
  addedRounds: number;
  addedDiscs: number;
  addedCaddyEntries: number;
  addedBagTagMembers: number;
  addedBagTagHistory: number;
};

export type PersonalSyncResult = {
  merged: PersonalBackupPayload;
  stats: PersonalMergeStats;
  revision: number;
  updatedAt: string;
  summary: string;
};

export interface PersonalSyncClient {
  readonly configured: boolean;
  fetchBackup(session: AuthSession): Promise<RemotePersonalBackup | null>;
  saveBackup(
    session: AuthSession,
    payload: PersonalBackupPayload,
  ): Promise<RemotePersonalBackup>;
}

function parseTimestampMs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function countCaddyEntries(book: CaddyBook): number {
  let count = 0;
  for (const holes of Object.values(book)) {
    for (const targets of Object.values(holes)) {
      count += Object.keys(targets).length;
    }
  }
  return count;
}

function parseSyncedAppearance(raw: unknown): SyncedAppearancePrefs | undefined {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
  const obj = raw as Record<string, unknown>;
  const theme =
    obj.theme === 'dark' || obj.theme === 'light' || obj.theme === 'system'
      ? obj.theme
      : 'system';
  const colorTheme =
    obj.colorTheme === 'forest' ||
    obj.colorTheme === 'ocean' ||
    obj.colorTheme === 'sunset' ||
    obj.colorTheme === 'violet' ||
    obj.colorTheme === 'canyon' ||
    obj.colorTheme === 'mono'
      ? obj.colorTheme
      : 'forest';
  return { theme, colorTheme };
}

function isDefaultAppearance(pref: SyncedAppearancePrefs | undefined): boolean {
  return !pref || (pref.theme === 'system' && pref.colorTheme === 'forest');
}

function isDefaultScorecardLayout(pref: ScorecardLayoutPrefs | undefined): boolean {
  return !pref || detectScorecardPreset(pref) === 'scoreFirst';
}

export function sanitizePersonalBackupPayload(raw: unknown): PersonalBackupPayload | null {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const obj = raw as Record<string, unknown>;

  const profile =
    obj.profile !== undefined
      ? parsePlayerProfile(JSON.stringify(obj.profile))
      : createEmptyProfile();
  const caddyBook =
    obj.caddyBook !== undefined ? parseCaddyBook(JSON.stringify(obj.caddyBook)) : {};

  const courses: Course[] = [];
  if (Array.isArray(obj.courses)) {
    for (const item of obj.courses) {
      try {
        const decoded = decodeCourse(JSON.stringify(item));
        if (decoded.id !== sampleCourse.id) courses.push(decoded);
      } catch {
        /* Skip malformed course entry rather than aborting backup restore. */
      }
    }
  }

  const layouts: PredefinedLayout[] = [];
  if (Array.isArray(obj.layouts)) {
    for (const item of obj.layouts) {
      try {
        layouts.push(decodeLayout(JSON.stringify(item)));
      } catch {
        /* Skip malformed layout entry. */
      }
    }
  }

  const finishedRounds: Round[] = [];
  if (Array.isArray(obj.finishedRounds)) {
    for (const item of obj.finishedRounds) {
      try {
        const decoded = decodeRound(JSON.stringify(item));
        if (decoded.status === 'finished') finishedRounds.push(decoded);
      } catch {
        /* Skip malformed round entry. */
      }
    }
  }

  const savedPriorityHoles: Record<string, number[]> = {};
  if (
    typeof obj.savedPriorityHoles === 'object' &&
    obj.savedPriorityHoles !== null &&
    !Array.isArray(obj.savedPriorityHoles)
  ) {
    for (const [courseId, val] of Object.entries(
      obj.savedPriorityHoles as Record<string, unknown>,
    )) {
      if (Array.isArray(val)) {
        savedPriorityHoles[courseId] = val.filter(
          (n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0,
        );
      }
    }
  }

  const bagTagState =
    obj.bagTagState !== undefined
      ? parseBagTagLeagueState(JSON.stringify(obj.bagTagState))
      : createEmptyBagTagState();

  const leagueTemplates =
    obj.leagueTemplates !== undefined
      ? parseLeagueTemplates(JSON.stringify(obj.leagueTemplates))
      : [];
  const leagueArchive =
    obj.leagueArchive !== undefined
      ? parseLeagueEventArchive(JSON.stringify(obj.leagueArchive))
      : [];
  const acePot =
    obj.acePot !== undefined ? parseAcePotState(JSON.stringify(obj.acePot)) : createEmptyAcePotState();
  const seasonState =
    obj.seasonState !== undefined
      ? parseSeasonLeagueState(JSON.stringify(obj.seasonState))
      : createEmptySeasonLeagueState();
  const puttingState =
    obj.puttingState !== undefined
      ? parsePuttingLeagueState(JSON.stringify(obj.puttingState))
      : createEmptyPuttingLeagueState();
  const scorecardLayout =
    obj.scorecardLayout !== undefined
      ? parseScorecardLayoutPrefs(JSON.stringify(obj.scorecardLayout))
      : undefined;
  const appearance = parseSyncedAppearance(obj.appearance);

  return {
    schemaVersion: 1,
    exportedAt: typeof obj.exportedAt === 'string' ? obj.exportedAt : new Date().toISOString(),
    profile,
    caddyBook,
    courses,
    layouts,
    finishedRounds,
    savedPriorityHoles,
    bagTagState,
    leagueTemplates,
    leagueArchive,
    acePot,
    seasonState,
    puttingState,
    ...(scorecardLayout ? { scorecardLayout } : {}),
    ...(appearance ? { appearance } : {}),
  };
}

// Non-destructive merge across devices: unions courses, layouts, finished rounds, discs,
// caddy book entries (newest updatedAt wins on conflicts), priority holes, and bag tag records.
export function mergePersonalBackups(
  local: PersonalBackupPayload,
  remote: PersonalBackupPayload | null,
  now = new Date(),
): { merged: PersonalBackupPayload; stats: PersonalMergeStats } {
  if (!remote) {
    return {
      merged: {
        ...local,
        exportedAt: now.toISOString(),
      },
      stats: {
        addedCourses: 0,
        addedLayouts: 0,
        addedRounds: 0,
        addedDiscs: 0,
        addedCaddyEntries: 0,
        addedBagTagMembers: 0,
        addedBagTagHistory: 0,
      },
    };
  }

  // 1. Profile & Disc Bag
  const localDiscIds = new Set(local.profile.bag.map((d) => d.id));
  const mergedBag: Disc[] = [...local.profile.bag];
  let addedDiscs = 0;
  for (const disc of remote.profile.bag) {
    if (!localDiscIds.has(disc.id)) {
      mergedBag.push(disc);
      localDiscIds.add(disc.id);
      addedDiscs += 1;
    }
  }
  const mergedProfile: PlayerProfile = {
    displayName: local.profile.displayName.trim() || remote.profile.displayName.trim(),
    bag: mergedBag,
  };

  // 2. Caddy Book (per courseId -> holeId -> targetKey, newest updatedAt wins)
  const mergedCaddyBook: CaddyBook = {};
  const allCourseIds = new Set([
    ...Object.keys(local.caddyBook),
    ...Object.keys(remote.caddyBook),
  ]);
  const localCaddyCount = countCaddyEntries(local.caddyBook);

  for (const courseId of allCourseIds) {
    const localHoles = local.caddyBook[courseId] ?? {};
    const remoteHoles = remote.caddyBook[courseId] ?? {};
    const holeIds = new Set([...Object.keys(localHoles), ...Object.keys(remoteHoles)]);
    const nextHoles: CaddyBook[string] = {};

    for (const holeId of holeIds) {
      const localTargets = localHoles[holeId] ?? {};
      const remoteTargets = remoteHoles[holeId] ?? {};
      const targetKeys = new Set([...Object.keys(localTargets), ...Object.keys(remoteTargets)]);
      const nextTargets: Record<string, CaddyBook[string][string][string]> = {};

      for (const key of targetKeys) {
        const lEntry = localTargets[key];
        const rEntry = remoteTargets[key];
        if (lEntry && rEntry) {
          nextTargets[key] =
            parseTimestampMs(rEntry.updatedAt) > parseTimestampMs(lEntry.updatedAt)
              ? { ...rEntry, discIds: [...rEntry.discIds] }
              : { ...lEntry, discIds: [...lEntry.discIds] };
        } else if (lEntry) {
          nextTargets[key] = { ...lEntry, discIds: [...lEntry.discIds] };
        } else if (rEntry) {
          nextTargets[key] = { ...rEntry, discIds: [...rEntry.discIds] };
        }
      }
      if (Object.keys(nextTargets).length > 0) {
        nextHoles[holeId] = nextTargets;
      }
    }
    if (Object.keys(nextHoles).length > 0) {
      mergedCaddyBook[courseId] = nextHoles;
    }
  }
  const addedCaddyEntries = Math.max(0, countCaddyEntries(mergedCaddyBook) - localCaddyCount);

  // 3. Courses (union by id; higher revision or newer updatedAt wins)
  const courseMap = new Map<string, Course>();
  for (const c of local.courses) {
    if (c.id !== sampleCourse.id) courseMap.set(c.id, c);
  }
  let addedCourses = 0;
  for (const rc of remote.courses) {
    if (rc.id === sampleCourse.id) continue;
    const existing = courseMap.get(rc.id);
    if (!existing) {
      courseMap.set(rc.id, rc);
      addedCourses += 1;
    } else if (
      rc.revision > existing.revision ||
      (rc.revision === existing.revision &&
        parseTimestampMs(rc.updatedAt) > parseTimestampMs(existing.updatedAt))
    ) {
      courseMap.set(rc.id, rc);
    }
  }
  const mergedCourses = Array.from(courseMap.values()).sort(
    (a, b) => parseTimestampMs(b.updatedAt) - parseTimestampMs(a.updatedAt),
  );

  // 4. Predefined Layouts (union by id; newer updatedAt wins)
  const layoutMap = new Map<string, PredefinedLayout>();
  for (const l of local.layouts) layoutMap.set(l.id, l);
  let addedLayouts = 0;
  for (const rl of remote.layouts) {
    const existing = layoutMap.get(rl.id);
    if (!existing) {
      layoutMap.set(rl.id, rl);
      addedLayouts += 1;
    } else if (parseTimestampMs(rl.updatedAt) > parseTimestampMs(existing.updatedAt)) {
      layoutMap.set(rl.id, rl);
    }
  }
  const mergedLayouts = Array.from(layoutMap.values()).sort(
    (a, b) => parseTimestampMs(b.updatedAt) - parseTimestampMs(a.updatedAt),
  );

  // 5. Finished Rounds (union by id, newest finishedAt/createdAt first)
  const roundMap = new Map<string, Round>();
  for (const r of local.finishedRounds) {
    if (r.status === 'finished') roundMap.set(r.id, r);
  }
  let addedRounds = 0;
  for (const rr of remote.finishedRounds) {
    if (rr.status !== 'finished') continue;
    if (!roundMap.has(rr.id)) {
      roundMap.set(rr.id, rr);
      addedRounds += 1;
    }
  }
  const mergedRounds = Array.from(roundMap.values()).sort(
    (a, b) =>
      parseTimestampMs(b.finishedAt ?? b.createdAt) -
      parseTimestampMs(a.finishedAt ?? a.createdAt),
  );

  // 6. Priority starting holes (keep local per courseId, fill missing from remote)
  const mergedPriorityHoles: Record<string, number[]> = {
    ...remote.savedPriorityHoles,
    ...local.savedPriorityHoles,
  };

  // 7. Bag Tag Roster & History (union by id, preserving local active check-ins/assignment)
  const memberMap = new Map<string, BagTagMember>();
  for (const m of local.bagTagState.members) memberMap.set(m.id, m);
  let addedBagTagMembers = 0;
  for (const rm of remote.bagTagState.members) {
    const existing = memberMap.get(rm.id);
    if (!existing) {
      // Avoid duplicate tag numbers if another distinct member already holds that tag locally
      const tagConflict = Array.from(memberMap.values()).some(
        (m) => m.currentTag === rm.currentTag,
      );
      if (!tagConflict) {
        memberMap.set(rm.id, rm);
        addedBagTagMembers += 1;
      }
    } else if (parseTimestampMs(rm.updatedAt) > parseTimestampMs(existing.updatedAt)) {
      memberMap.set(rm.id, rm);
    }
  }
  const mergedMembers = Array.from(memberMap.values()).sort(
    (a, b) => a.currentTag - b.currentTag,
  );

  const historyMap = new Map<string, BagTagEventRecord>();
  for (const h of local.bagTagState.history) historyMap.set(h.id, h);
  let addedBagTagHistory = 0;
  for (const rh of remote.bagTagState.history) {
    if (!historyMap.has(rh.id)) {
      historyMap.set(rh.id, rh);
      addedBagTagHistory += 1;
    }
  }
  const mergedHistory = Array.from(historyMap.values()).sort(
    (a, b) => parseTimestampMs(b.dateIso) - parseTimestampMs(a.dateIso),
  );

  const mergedBagTagState: BagTagLeagueState = {
    ...local.bagTagState,
    members: mergedMembers,
    history: mergedHistory,
  };

  // 8. League Templates (union by id; newer updatedAt wins) & Past League Event Archive (union by id)
  const templateMap = new Map<string, LeagueTemplate>();
  for (const t of local.leagueTemplates ?? []) templateMap.set(t.id, t);
  for (const rt of remote.leagueTemplates ?? []) {
    const existing = templateMap.get(rt.id);
    if (!existing || parseTimestampMs(rt.updatedAt) > parseTimestampMs(existing.updatedAt)) {
      templateMap.set(rt.id, rt);
    }
  }
  const mergedTemplates = Array.from(templateMap.values()).sort(
    (a, b) => parseTimestampMs(b.updatedAt) - parseTimestampMs(a.updatedAt),
  );

  const archiveMap = new Map<string, LeagueEventArchiveRecord>();
  for (const rec of local.leagueArchive ?? []) archiveMap.set(rec.id, rec);
  for (const rrec of remote.leagueArchive ?? []) {
    if (!archiveMap.has(rrec.id)) archiveMap.set(rrec.id, rrec);
  }
  const mergedArchive = Array.from(archiveMap.values()).sort(
    (a, b) => parseTimestampMs(b.dateIso) - parseTimestampMs(a.dateIso),
  );

  // 9. League Ace Pot (union payout history by id; keep local balance if > 0 else remote)
  const localAce = local.acePot ?? createEmptyAcePotState();
  const remoteAce = remote.acePot ?? createEmptyAcePotState();
  const aceClaimMap = new Map<string, AcePotClaim>();
  for (const c of localAce.history) aceClaimMap.set(c.id, c);
  for (const rc of remoteAce.history) {
    if (!aceClaimMap.has(rc.id)) aceClaimMap.set(rc.id, rc);
  }
  const mergedAcePot: AcePotState = {
    balance: localAce.balance > 0 ? localAce.balance : remoteAce.balance,
    buyInPerPlayer: localAce.buyInPerPlayer || remoteAce.buyInPerPlayer,
    bonusBalance: localAce.bonusBalance > 0 ? localAce.bonusBalance : remoteAce.bonusBalance,
    bonusHoleCourseId: localAce.bonusHoleCourseId ?? remoteAce.bonusHoleCourseId,
    bonusHoleIndex: localAce.bonusHoleIndex ?? remoteAce.bonusHoleIndex,
    bonusHoleNumber: localAce.bonusHoleNumber ?? remoteAce.bonusHoleNumber,
    bonusEligibleByCourse: {
      ...remoteAce.bonusEligibleByCourse,
      ...localAce.bonusEligibleByCourse,
    },
    history: Array.from(aceClaimMap.values()).sort(
      (a, b) => parseTimestampMs(b.dateIso) - parseTimestampMs(a.dateIso),
    ),
  };

  // 10. Season League Points Standings (union seasons and weeks non-destructively)
  const mergedSeasonState = mergeSeasonLeagueStates(
    local.seasonState ?? createEmptySeasonLeagueState(),
    remote.seasonState ?? createEmptySeasonLeagueState(),
  );

  // 11. Putting League Brackets & Archive
  const mergedPuttingState = mergePuttingLeagueStates(
    local.puttingState ?? createEmptyPuttingLeagueState(),
    remote.puttingState ?? createEmptyPuttingLeagueState(),
  );

  // 12. Scorecard Layout & Appearance preferences (adopt remote customizations on fresh devices,
  //     otherwise preserve local edits so deliberate changes push cleanly to the cloud).
  const mergedScorecardLayout =
    isDefaultScorecardLayout(local.scorecardLayout) && remote.scorecardLayout
      ? remote.scorecardLayout
      : local.scorecardLayout ?? remote.scorecardLayout;
  const mergedAppearance =
    isDefaultAppearance(local.appearance) && remote.appearance
      ? remote.appearance
      : local.appearance ?? remote.appearance;

  return {
    merged: {
      schemaVersion: 1,
      exportedAt: now.toISOString(),
      profile: mergedProfile,
      caddyBook: mergedCaddyBook,
      courses: mergedCourses,
      layouts: mergedLayouts,
      finishedRounds: mergedRounds,
      savedPriorityHoles: mergedPriorityHoles,
      bagTagState: mergedBagTagState,
      leagueTemplates: mergedTemplates,
      leagueArchive: mergedArchive,
      acePot: mergedAcePot,
      seasonState: mergedSeasonState,
      puttingState: mergedPuttingState,
      ...(mergedScorecardLayout ? { scorecardLayout: mergedScorecardLayout } : {}),
      ...(mergedAppearance ? { appearance: mergedAppearance } : {}),
    },
    stats: {
      addedCourses,
      addedLayouts,
      addedRounds,
      addedDiscs,
      addedCaddyEntries,
      addedBagTagMembers,
      addedBagTagHistory,
    },
  };
}

export function formatPersonalSyncSummary(revision: number, stats: PersonalMergeStats): string {
  const parts: string[] = [];
  if (stats.addedCourses > 0) {
    parts.push(`${stats.addedCourses} ${stats.addedCourses === 1 ? 'course' : 'courses'}`);
  }
  if (stats.addedLayouts > 0) {
    parts.push(`${stats.addedLayouts} ${stats.addedLayouts === 1 ? 'layout' : 'layouts'}`);
  }
  if (stats.addedRounds > 0) {
    parts.push(`${stats.addedRounds} ${stats.addedRounds === 1 ? 'round' : 'rounds'}`);
  }
  if (stats.addedDiscs > 0) {
    parts.push(`${stats.addedDiscs} ${stats.addedDiscs === 1 ? 'disc' : 'discs'}`);
  }
  if (stats.addedCaddyEntries > 0) {
    parts.push(
      `${stats.addedCaddyEntries} caddy ${stats.addedCaddyEntries === 1 ? 'note' : 'notes'}`,
    );
  }
  if (stats.addedBagTagMembers > 0 || stats.addedBagTagHistory > 0) {
    parts.push('bag tag records');
  }
  if (parts.length === 0) {
    return `Backed up to cloud (Rev ${revision}) · Everything is in sync.`;
  }
  return `Synced (Rev ${revision}) · Merged ${parts.join(', ')} from cloud.`;
}

export function parsePersonalSyncMeta(raw: string | null): PersonalSyncMeta | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return null;
    const obj = parsed as Record<string, unknown>;
    if (
      typeof obj.lastSyncedAt !== 'string' ||
      typeof obj.revision !== 'number' ||
      typeof obj.userEmail !== 'string'
    ) {
      return null;
    }
    return {
      lastSyncedAt: obj.lastSyncedAt,
      revision: obj.revision,
      userEmail: obj.userEmail,
    };
  } catch {
    return null;
  }
}

type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

function extractError(body: unknown, fallback: string): string {
  if (typeof body === 'object' && body !== null) {
    const obj = body as Record<string, unknown>;
    const candidate = obj.message ?? obj.msg ?? obj.error_description ?? obj.error;
    if (typeof candidate === 'string' && candidate.trim()) return candidate.trim();
  }
  return fallback;
}

export function createSupabasePersonalSyncClient(
  config: CloudConfig | null = readPublicCloudConfig(),
  fetchImpl: FetchLike = fetch,
): PersonalSyncClient {
  function requireConfig(): CloudConfig {
    if (!config) {
      throw new Error(
        'Cloud backup is not configured in this build. Your local data remains saved on this device.',
      );
    }
    return config;
  }

  async function callRpc(
    name: string,
    body: Record<string, unknown>,
    session: AuthSession,
  ): Promise<unknown> {
    const cfg = requireConfig();
    let response: Response;
    try {
      response = await fetchImpl(`${cfg.url}/rest/v1/rpc/${name}`, {
        method: 'POST',
        headers: {
          apikey: cfg.anonKey,
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.accessToken}`,
        },
        body: JSON.stringify(body),
      });
    } catch {
      throw new Error('Could not reach HyzerCaddy cloud. Check your internet connection.');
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
      throw new Error(extractError(parsed, `Cloud sync failed (${response.status}).`));
    }
    return parsed;
  }

  function mapRemoteBackup(raw: unknown): RemotePersonalBackup | null {
    if (!raw || typeof raw !== 'object') return null;
    const obj = raw as Record<string, unknown>;
    const payload = sanitizePersonalBackupPayload(obj.payload);
    if (!payload) return null;
    return {
      revision: Number(obj.revision ?? 1),
      updatedAt: typeof obj.updatedAt === 'string' ? obj.updatedAt : new Date().toISOString(),
      payload,
    };
  }

  return {
    configured: config !== null,

    async fetchBackup(session) {
      const result = await callRpc('get_personal_backup', {}, session);
      return mapRemoteBackup(result);
    },

    async saveBackup(session, payload) {
      const result = await callRpc('upsert_personal_backup', { p_payload: payload }, session);
      const mapped = mapRemoteBackup(result);
      if (!mapped) {
        throw new Error('Cloud backup returned an empty response. Please retry.');
      }
      return mapped;
    },
  };
}

export const defaultPersonalSyncClient = createSupabasePersonalSyncClient();
