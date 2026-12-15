import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Dimensions,
  Image,
  type ImageSourcePropType,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { randomUUID } from 'expo-crypto';
import { defaultCloudClient, type CloudClient } from './src/cloud';
import { cloneCourse, createCourseDraft, sampleCourse, type Course } from './src/course';
import { openAppStore } from './src/deviceStore';
import {
  cloneLayout,
  createLayoutFromCourse,
  createLayoutFromSelections,
  inspectLayoutAgainstCourse,
  type PredefinedLayout,
} from './src/layout';
import {
  createRoundFromCourse,
  createRoundFromLayout,
  extractRosterNames,
  mergeRecentPlayers,
  parseRecentPlayers,
  type Round,
  type RoundLiveLeagueLink,
  type RoundMode,
} from './src/round';
import {
  buildLiveScoresFromRound,
  createEmptyLiveLeagueLocalState,
  defaultLiveLeagueClient,
  enqueueLiveSyncItem,
  parseLiveLeagueLocalState,
  type LiveCardParticipantScore,
  type LiveLeagueClient,
  type LiveLeagueEventSnapshot,
  type LiveLeagueLocalState,
  type LiveLeagueStatus,
  type LiveLeagueSyncQueueItem,
  type PublishLiveLeaguePayload,
} from './src/liveLeague';
import {
  defaultPersonalSyncClient,
  formatPersonalSyncSummary,
  mergePersonalBackups,
  parsePersonalSyncMeta,
  type PersonalBackupPayload,
  type PersonalSyncClient,
  type PersonalSyncMeta,
  type PersonalSyncResult,
} from './src/personalSync';
import {
  activeBonusAceHoleForCourse,
  createEmptyAcePotState,
  parseAcePotState,
  type AcePotState,
} from './src/sideGames';
import {
  createEmptyPuttingLeagueState,
  parsePuttingLeagueState,
  type PuttingLeagueState,
} from './src/puttingLeague';
import {
  createEmptySeasonLeagueState,
  parseSeasonLeagueState,
  type SeasonLeagueState,
} from './src/season';
import {
  deviceSessionStorage,
  type AuthSession,
  type SessionStorage,
} from './src/secureSession';
import type { AppStore } from './src/storage';
import {
  createEmptyBagTagState,
  parseBagTagLeagueState,
  type BagTagCard,
  type BagTagLeagueState,
} from './src/bagTags';
import {
  createEmptyProfile,
  parseCaddyBook,
  parsePlayerProfile,
  removeDiscFromCaddyBook,
  upsertCaddyEntry,
  type CaddyBook,
  type PlayerProfile,
} from './src/caddy';
import {
  createDefaultScorecardLayoutPrefs,
  parseScorecardLayoutPrefs,
  type ScorecardLayoutPrefs,
} from './src/scorecardLayout';
import { BagScreen } from './src/ui/BagScreen';
import { BottomTabBar, type TabName } from './src/ui/BottomTabBar';
import { CaddyBookScreen } from './src/ui/CaddyBookScreen';
import { CloudScreen } from './src/ui/CloudScreen';
import { CourseEditorScreen } from './src/ui/CourseEditorScreen';
import { CoursesScreen } from './src/ui/CoursesScreen';
import { HistoryScreen } from './src/ui/HistoryScreen';
import { HomeScreen } from './src/ui/HomeScreen';
import { LayoutEditorScreen } from './src/ui/LayoutEditorScreen';
import { LeagueScreen } from './src/ui/LeagueScreen';
import { RoundSetupScreen, type StartRoundPayload } from './src/ui/RoundSetupScreen';
import {
  createEmptyLeagueEvent,
  parseLeagueEventArchive,
  parseLeagueEventState,
  parseLeagueTemplates,
  upsertLeagueTemplate,
  type LeagueCard,
  type LeagueEventArchiveRecord,
  type LeagueEventState,
  type LeagueTemplate,
} from './src/league';
import { ScorecardScreen } from './src/ui/ScorecardScreen';
import { SettingsScreen } from './src/ui/SettingsScreen';
import {
  Action,
  makeSharedStyles,
  parseColorTheme,
  ThemeProvider,
  useKeyboardMetrics,
  useTheme,
  type ColorThemeId,
  type ThemePreference,
} from './src/ui/theme';

type Route =
  | { name: 'home' }
  | { name: 'courses' }
  | { name: 'caddyBook'; course: Course }
  | { name: 'round' }
  | { name: 'league' }
  | { name: 'setup'; course: Course }
  | { name: 'courseEditor'; course: Course; isNew: boolean }
  | { name: 'layoutEditor'; course: Course; layout: PredefinedLayout; isNew: boolean }
  | { name: 'cloud' }
  | { name: 'history' }
  | { name: 'bag' }
  | { name: 'settings' };

type PendingWrite = {
  run: (store: AppStore) => Promise<void>;
  apply: () => void;
  message: string;
};

type Props = {
  openStore?: () => Promise<AppStore>;
  cloudClient?: CloudClient;
  liveLeagueClient?: LiveLeagueClient;
  personalSyncClient?: PersonalSyncClient;
  sessionStorage?: SessionStorage;
  newId?: () => string;
  rng?: () => number;
};

const brandIcon = require('./assets/icon.png') as ImageSourcePropType;

function BrandMark({
  onPress,
  disabled,
  large = false,
}: {
  onPress?: () => void;
  disabled?: boolean;
  large?: boolean;
}) {
  const { colors } = useTheme();
  const content = (
    <View style={styles.brandLockup}>
      <View
        style={[
          styles.brandIconWrap,
          large && styles.brandIconWrapLarge,
          { borderColor: colors.isDark ? colors.heroBorder : colors.primary },
        ]}
      >
        <Image
          source={brandIcon}
          accessibilityIgnoresInvertColors
          style={large ? styles.brandIconLarge : styles.brandIcon}
        />
      </View>
      <View style={styles.brandTextWrap}>
        <Text style={[styles.brandWordmark, large && styles.brandWordmarkLarge, { color: colors.text }]}>
          HYZER
          <Text style={{ color: colors.primary }}>CADDY</Text>
          <Text style={{ color: colors.accent }}>.</Text>
        </Text>
        <View style={styles.brandSubRow}>
          <View style={[styles.brandSwoopPrimary, { backgroundColor: colors.primary }]} />
          <View style={[styles.brandSwoopAccent, { backgroundColor: colors.accent }]} />
          <Text style={[styles.brandTagline, { color: colors.muted }]}>DISC GOLF</Text>
        </View>
      </View>
    </View>
  );

  if (!onPress) return content;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="HyzerCaddy home"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => pressed && styles.brandPressed}
    >
      {content}
    </Pressable>
  );
}

function parseThemePreference(raw: string | null): ThemePreference {
  return raw === 'dark' || raw === 'light' || raw === 'system' ? raw : 'system';
}

function parsePriorityHolesMap(raw: string | null): Record<string, number[]> {
  if (!raw) return {};
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return {};
    const result: Record<string, number[]> = {};
    for (const [courseId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (Array.isArray(value)) {
        result[courseId] = value.filter((item): item is number => typeof item === 'number');
      }
    }
    return result;
  } catch {
    return {};
  }
}

function ScorecardShell({
  openStore = openAppStore,
  cloudClient = defaultCloudClient,
  liveLeagueClient = defaultLiveLeagueClient,
  personalSyncClient = defaultPersonalSyncClient,
  sessionStorage = deviceSessionStorage,
  newId = randomUUID,
  rng = Math.random,
  onLoadedTheme,
  onLoadedColorTheme,
}: Props & {
  onLoadedTheme: (pref: ThemePreference) => void;
  onLoadedColorTheme: (id: ColorThemeId) => void;
}) {
  const { colors, preference, colorTheme, setPreference, setColorTheme } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);
  const keyboard = useKeyboardMetrics();
  const keyboardHeight = keyboard.height;
  const prevRouteRef = useRef<Route>({ name: 'home' });
  const bagReturnRouteRef = useRef<Route>({ name: 'home' });
  const currentRouteRef = useRef<Route>({ name: 'home' });
  const routeHistoryRef = useRef<Route[]>([]);
  const navigatingBackRef = useRef(false);
  const lockedRef = useRef(false);
  const hasActiveRoundRef = useRef(false);

  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  const [activeRound, setActiveRound] = useState<Round | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [layouts, setLayouts] = useState<PredefinedLayout[]>([]);
  const [finishedRounds, setFinishedRounds] = useState<Round[]>([]);
  const [recentPlayers, setRecentPlayers] = useState<string[]>([]);
  const [savedPriorityHoles, setSavedPriorityHoles] = useState<Record<string, number[]>>({});
  const [leagueEvent, setLeagueEvent] = useState<LeagueEventState>(() =>
    createEmptyLeagueEvent(sampleCourse.id),
  );
  const [bagTagState, setBagTagState] = useState<BagTagLeagueState>(() =>
    createEmptyBagTagState(),
  );
  const [leagueTemplates, setLeagueTemplates] = useState<LeagueTemplate[]>([]);
  const [leagueArchive, setLeagueArchive] = useState<LeagueEventArchiveRecord[]>([]);
  const [acePot, setAcePot] = useState<AcePotState>(() => createEmptyAcePotState());
  const [seasonState, setSeasonState] = useState<SeasonLeagueState>(() =>
    createEmptySeasonLeagueState(),
  );
  const [puttingState, setPuttingState] = useState<PuttingLeagueState>(() =>
    createEmptyPuttingLeagueState(),
  );
  const [liveLeagueState, setLiveLeagueState] = useState<LiveLeagueLocalState>(() =>
    createEmptyLiveLeagueLocalState(),
  );
  const liveLeagueStateRef = useRef<LiveLeagueLocalState>(liveLeagueState);
  const [liveLeagueSyncing, setLiveLeagueSyncing] = useState(false);
  const liveFlushRunning = useRef(false);
  const [playerProfile, setPlayerProfile] = useState<PlayerProfile>(() => createEmptyProfile());
  const [caddyBook, setCaddyBook] = useState<CaddyBook>({});
  const [scorecardLayout, setScorecardLayout] = useState<ScorecardLayoutPrefs>(() =>
    createDefaultScorecardLayoutPrefs(),
  );
  const [personalSyncMeta, setPersonalSyncMeta] = useState<PersonalSyncMeta | null>(null);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [refreshNotice, setRefreshNotice] = useState('');
  const [route, setRoute] = useState<Route>({ name: 'home' });

  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingWrite | null>(null);

  const storeRef = useRef<AppStore | null>(null);
  const scrollRef = useRef<ScrollView | null>(null);
  const scrollYRef = useRef(0);
  const keyboardMetricsRef = useRef(keyboard);
  const focusedFieldRef = useRef<{
    measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
  } | null>(null);
  const writing = useRef(false);

  type MeasurableNode = {
    measureInWindow?: (cb: (x: number, y: number, w: number, h: number) => void) => void;
  };

  const getActiveFocusedNode = useCallback((): MeasurableNode | null => {
    const stateObj = (
      TextInput as unknown as { State?: { currentlyFocusedInput?: () => MeasurableNode | null } }
    ).State;
    const active = stateObj?.currentlyFocusedInput?.() ?? null;
    if (active && typeof active.measureInWindow === 'function') {
      return active;
    }
    return focusedFieldRef.current;
  }, []);

  const scrollFieldAboveKeyboard = useCallback(
    (node: MeasurableNode | null, kbOverride?: { height: number; screenY: number }) => {
      if (!node || typeof node.measureInWindow !== 'function') return;
      node.measureInWindow((_x, y, _w, h) => {
        const winH = Dimensions.get('window').height;
        const metrics = kbOverride ?? keyboardMetricsRef.current;
        const kbTopY =
          metrics.screenY > 0 && metrics.screenY < winH
            ? metrics.screenY
            : winH - (metrics.height || 320);
        const visibleBottom = kbTopY - 36;
        if (y + h > visibleBottom) {
          const delta = y + h - visibleBottom;
          scrollRef.current?.scrollTo({
            y: Math.max(0, scrollYRef.current + delta),
            animated: true,
          });
        }
      });
    },
    [],
  );

  function handleFocusField(node: MeasurableNode | null) {
    focusedFieldRef.current = node;
    scrollFieldAboveKeyboard(node);
    setTimeout(() => scrollFieldAboveKeyboard(node), 220);
  }

  useEffect(() => {
    keyboardMetricsRef.current = keyboard;
    if (keyboard.height > 0) {
      const t1 = setTimeout(() => {
        scrollFieldAboveKeyboard(getActiveFocusedNode(), keyboard);
      }, 60);
      const t2 = setTimeout(() => {
        scrollFieldAboveKeyboard(getActiveFocusedNode(), keyboard);
      }, 220);
      return () => {
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }
    focusedFieldRef.current = null;
  }, [keyboard, getActiveFocusedNode, scrollFieldAboveKeyboard]);

  const scrollToTop = useCallback(() => {
    Keyboard.dismiss();
    focusedFieldRef.current = null;
    scrollYRef.current = 0;
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, []);

  useEffect(() => {
    lockedRef.current = busy || pending !== null;
  }, [busy, pending]);

  useEffect(() => {
    hasActiveRoundRef.current = activeRound !== null;
  }, [activeRound]);

  useEffect(() => {
    const prev = currentRouteRef.current;
    if (!navigatingBackRef.current && prev.name !== route.name) {
      if (route.name === 'home') {
        routeHistoryRef.current = [];
      } else if (
        prev.name !== 'courseEditor' &&
        prev.name !== 'layoutEditor' &&
        prev.name !== 'setup'
      ) {
        const stack = routeHistoryRef.current;
        if (stack[stack.length - 1]?.name !== prev.name) {
          routeHistoryRef.current = [...stack.slice(-14), prev];
        }
      }
    }
    navigatingBackRef.current = false;
    currentRouteRef.current = route;
  }, [route]);

  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (lockedRef.current) return true;
      const curr = currentRouteRef.current;
      if (curr.name === 'home') return false;

      navigatingBackRef.current = true;
      if (curr.name === 'courseEditor' || curr.name === 'layoutEditor') {
        if (routeHistoryRef.current[routeHistoryRef.current.length - 1]?.name === 'courses') {
          routeHistoryRef.current = routeHistoryRef.current.slice(0, -1);
        }
        setRoute({ name: 'courses' });
        scrollToTop();
        return true;
      }
      if (curr.name === 'round') {
        routeHistoryRef.current = [];
        setRoute({ name: 'home' });
        scrollToTop();
        return true;
      }

      const stack = [...routeHistoryRef.current];
      let next: Route = { name: 'home' };
      while (stack.length > 0) {
        const candidate = stack.pop()!;
        if (candidate.name === curr.name) continue;
        if (candidate.name === 'round' && !hasActiveRoundRef.current) continue;
        next = candidate;
        break;
      }
      routeHistoryRef.current = stack;
      setRoute(next);
      scrollToTop();
      return true;
    });
    return () => sub.remove();
  }, [scrollToTop]);

  useEffect(() => {
    let live = true;
    openStore()
      .then(async (opened) => {
        const [
          savedRound,
          savedCourses,
          savedLayouts,
          savedHistory,
          savedSession,
          savedTheme,
          savedColorTheme,
          savedRecentPlayers,
          savedLeagueHoles,
          savedLeagueEvent,
          savedBagTags,
          savedLeagueTemplates,
          savedLeagueArchive,
          savedAcePot,
          savedSeasonState,
          savedPuttingState,
          savedLiveLeague,
          savedProfile,
          savedCaddyBook,
          savedScorecardLayout,
          savedPersonalSyncMeta,
        ] = await Promise.all([
          opened.loadActiveRound(),
          opened.listCourses(),
          opened.listLayouts(),
          opened.listFinishedRounds(),
          sessionStorage.load().catch(() => null),
          opened.getPreference('theme').catch(() => null),
          opened.getPreference('color_theme').catch(() => null),
          opened.getPreference('recent_players').catch(() => null),
          opened.getPreference('league_priority_holes').catch(() => null),
          opened.getPreference('league_event_v1').catch(() => null),
          opened.getPreference('bag_tag_league_v1').catch(() => null),
          opened.getPreference('league_templates_v1').catch(() => null),
          opened.getPreference('league_archive_v1').catch(() => null),
          opened.getPreference('league_ace_pot_v1').catch(() => null),
          opened.getPreference('league_seasons_v1').catch(() => null),
          opened.getPreference('putting_league_v1').catch(() => null),
          opened.getPreference('live_league_state_v1').catch(() => null),
          opened.getPreference('player_profile_v1').catch(() => null),
          opened.getPreference('caddy_book_v1').catch(() => null),
          opened.getPreference('scorecard_layout_v1').catch(() => null),
          opened.getPreference('personal_sync_meta_v1').catch(() => null),
        ]);
        if (!live) return;
        storeRef.current = opened;
        setActiveRound(savedRound);
        setCourses(savedCourses);
        setLayouts(savedLayouts);
        setFinishedRounds(savedHistory);
        setSession(savedSession);
        onLoadedTheme(parseThemePreference(savedTheme));
        onLoadedColorTheme(parseColorTheme(savedColorTheme));
        setRecentPlayers(parseRecentPlayers(savedRecentPlayers));
        setSavedPriorityHoles(parsePriorityHolesMap(savedLeagueHoles));
        setLeagueEvent(parseLeagueEventState(savedLeagueEvent, sampleCourse.id));
        setBagTagState(parseBagTagLeagueState(savedBagTags));
        setLeagueTemplates(parseLeagueTemplates(savedLeagueTemplates));
        setLeagueArchive(parseLeagueEventArchive(savedLeagueArchive));
        setAcePot(parseAcePotState(savedAcePot));
        setSeasonState(parseSeasonLeagueState(savedSeasonState));
        setPuttingState(parsePuttingLeagueState(savedPuttingState));
        const parsedLive = parseLiveLeagueLocalState(savedLiveLeague);
        liveLeagueStateRef.current = parsedLive;
        setLiveLeagueState(parsedLive);
        setPlayerProfile(parsePlayerProfile(savedProfile));
        setCaddyBook(parseCaddyBook(savedCaddyBook));
        setScorecardLayout(parseScorecardLayoutPrefs(savedScorecardLayout));
        setPersonalSyncMeta(parsePersonalSyncMeta(savedPersonalSyncMeta));
        setRoute(savedRound ? { name: 'round' } : { name: 'home' });
        setLoaded(true);
      })
      .catch((error: unknown) => {
        if (!live) return;
        setLoadError(error instanceof Error ? error.message : 'Unable to open saved data.');
      });
    return () => {
      live = false;
    };
  }, [openStore, sessionStorage, loadAttempt, onLoadedTheme, onLoadedColorTheme]);

  async function executeWrite(write: PendingWrite) {
    if (writing.current || !storeRef.current) return;
    writing.current = true;
    setBusy(true);
    try {
      await write.run(storeRef.current);
      write.apply();
      setPending(null);
    } catch (error: unknown) {
      const reason = error instanceof Error && error.message ? error.message : 'Storage write failed.';
      setPending({ ...write, message: reason });
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  function handleSelectThemeMode(next: ThemePreference) {
    setPreference(next);
    if (storeRef.current) {
      void storeRef.current.setPreference('theme', next).catch(() => undefined);
    }
  }

  function handleSelectColorTheme(next: ColorThemeId) {
    setColorTheme(next);
    if (storeRef.current) {
      void storeRef.current.setPreference('color_theme', next).catch(() => undefined);
    }
  }

  function handleUpdateScorecardLayout(next: ScorecardLayoutPrefs) {
    setScorecardLayout(next);
    if (storeRef.current) {
      void storeRef.current
        .setPreference('scorecard_layout_v1', JSON.stringify(next))
        .catch(() => undefined);
    }
  }

  function navigateBackTo(target: Route) {
    navigatingBackRef.current = true;
    if (target.name === 'home') {
      routeHistoryRef.current = [];
    } else if (routeHistoryRef.current[routeHistoryRef.current.length - 1]?.name === target.name) {
      routeHistoryRef.current = routeHistoryRef.current.slice(0, -1);
    }
    setRoute(target);
    scrollToTop();
  }

  function toggleSettings() {
    if (route.name === 'settings') {
      navigateBackTo(
        prevRouteRef.current.name === 'settings' ? { name: 'home' } : prevRouteRef.current,
      );
    } else {
      prevRouteRef.current = route;
      setRoute({ name: 'settings' });
      scrollToTop();
    }
  }

  function openBagScreen() {
    if (route.name !== 'bag') {
      bagReturnRouteRef.current = route;
    }
    setRoute({ name: 'bag' });
    scrollToTop();
  }

  function closeBagScreen() {
    const target = bagReturnRouteRef.current;
    navigateBackTo(target.name === 'bag' ? { name: 'home' } : target);
  }

  function updateLiveLeagueState(updater: (current: LiveLeagueLocalState) => LiveLeagueLocalState) {
    const next = updater(liveLeagueStateRef.current);
    liveLeagueStateRef.current = next;
    setLiveLeagueState(next);
    if (storeRef.current) {
      void storeRef.current
        .setPreference('live_league_state_v1', JSON.stringify(next))
        .catch(() => undefined);
    }
  }

  function applyLiveSnapshotToState(snapshot: LiveLeagueEventSnapshot) {
    updateLiveLeagueState((curr) => ({
      ...curr,
      hosted:
        curr.hosted && curr.hosted.snapshot.eventCode === snapshot.eventCode
          ? { ...curr.hosted, snapshot }
          : curr.hosted,
      joined:
        curr.joined && curr.joined.snapshot.eventCode === snapshot.eventCode
          ? { ...curr.joined, snapshot }
          : curr.joined,
      lastSyncError: null,
    }));
  }

  async function flushLiveSyncQueue() {
    if (!liveLeagueClient.configured || liveFlushRunning.current) return;
    if (liveLeagueStateRef.current.pendingSyncs.length === 0) return;
    liveFlushRunning.current = true;
    setLiveLeagueSyncing(true);
    try {
      while (liveLeagueStateRef.current.pendingSyncs.length > 0) {
        const item = liveLeagueStateRef.current.pendingSyncs[0]!;
        try {
          const fresh = await liveLeagueClient.submitCardProgress({
            eventCode: item.eventCode,
            cardId: item.cardId,
            scorekeeperCode: item.scorekeeperCode,
            scores: item.scores,
            ctpReports: item.ctpReports,
            clientVersion: item.clientVersion,
            session,
          });
          updateLiveLeagueState((curr) => ({
            ...curr,
            hosted:
              curr.hosted && curr.hosted.snapshot.eventCode === fresh.eventCode
                ? { ...curr.hosted, snapshot: fresh }
                : curr.hosted,
            joined:
              curr.joined && curr.joined.snapshot.eventCode === fresh.eventCode
                ? { ...curr.joined, snapshot: fresh }
                : curr.joined,
            pendingSyncs: curr.pendingSyncs.filter(
              (entry) =>
                !(
                  entry.eventCode === item.eventCode &&
                  entry.cardId === item.cardId &&
                  entry.clientVersion <= item.clientVersion
                ),
            ),
            lastSyncError: null,
          }));
        } catch (error) {
          const message =
            error instanceof Error
              ? error.message
              : 'Offline — saved locally and will sync when connectivity returns.';
          updateLiveLeagueState((curr) => ({ ...curr, lastSyncError: message }));
          break;
        }
      }
    } finally {
      liveFlushRunning.current = false;
      setLiveLeagueSyncing(false);
    }
  }

  function enqueueAndSyncLiveRound(round: Round) {
    const link = round.liveLeague;
    if (!link) return;
    const snap =
      (liveLeagueStateRef.current.hosted?.snapshot.eventCode === link.eventCode
        ? liveLeagueStateRef.current.hosted.snapshot
        : null) ??
      (liveLeagueStateRef.current.joined?.snapshot.eventCode === link.eventCode
        ? liveLeagueStateRef.current.joined.snapshot
        : null);
    const matchedCard = snap?.cards.find((c) => c.id === link.cardId);
    const item: LiveLeagueSyncQueueItem = {
      eventCode: link.eventCode,
      cardId: link.cardId,
      scorekeeperCode: link.scorekeeperCode,
      scores: buildLiveScoresFromRound(round, matchedCard?.participants),
      ctpReports: round.ctpReports,
      clientVersion: link.clientVersion,
      queuedAt: new Date().toISOString(),
    };
    updateLiveLeagueState((curr) => ({
      ...curr,
      pendingSyncs: enqueueLiveSyncItem(curr.pendingSyncs, item),
    }));
    void flushLiveSyncQueue();
  }

  async function handlePublishLiveEvent(payload: PublishLiveLeaguePayload) {
    setLiveLeagueSyncing(true);
    try {
      const result = await liveLeagueClient.publishEvent(payload, session);
      updateLiveLeagueState((curr) => ({
        ...curr,
        hosted: {
          snapshot: result.snapshot,
          directorSecret: result.directorSecret,
          cardCodes: result.cardCodes,
        },
        lastSyncError: null,
      }));
    } finally {
      setLiveLeagueSyncing(false);
    }
  }

  async function handleJoinLiveEvent(eventCode: string) {
    setLiveLeagueSyncing(true);
    try {
      const snapshot = await liveLeagueClient.getEvent(eventCode);
      updateLiveLeagueState((curr) => ({
        ...curr,
        joined: {
          snapshot,
          ...(curr.joined && curr.joined.snapshot.eventCode === snapshot.eventCode
            ? {
                claimedCardId: curr.joined.claimedCardId,
                scorekeeperCode: curr.joined.scorekeeperCode,
              }
            : {}),
        },
        lastSyncError: null,
      }));
    } finally {
      setLiveLeagueSyncing(false);
    }
  }

  async function handleClaimLiveCard(eventCode: string, scorekeeperCode: string) {
    setLiveLeagueSyncing(true);
    try {
      const claimed = await liveLeagueClient.claimCard(eventCode, scorekeeperCode);
      const { snapshot, cardId, cardIndex, startingHoleNumber } = claimed;
      const card = snapshot.cards.find((c) => c.id === cardId);
      if (!card) {
        throw new Error('Could not find that card in the live event.');
      }

      // Ensure the event's course snapshot is saved locally so offline play works immediately.
      const courseSnap = snapshot.courseSnapshot;
      if (
        storeRef.current &&
        courseSnap.id !== sampleCourse.id &&
        !courses.some((c) => c.id === courseSnap.id)
      ) {
        await storeRef.current.saveCourse(courseSnap);
        setCourses((prev) => [courseSnap, ...prev.filter((c) => c.id !== courseSnap.id)]);
      }

      updateLiveLeagueState((curr) => ({
        ...curr,
        joined: {
          snapshot,
          claimedCardId: cardId,
          scorekeeperCode: scorekeeperCode.trim().toUpperCase(),
        },
        lastSyncError: null,
      }));

      const liveLink: RoundLiveLeagueLink = {
        eventId: snapshot.id,
        eventCode: snapshot.eventCode,
        format: snapshot.format,
        title: snapshot.title,
        cardId,
        cardIndex,
        startingHoleNumber,
        scorekeeperCode: scorekeeperCode.trim().toUpperCase(),
        clientVersion: card.submissionVersion,
      };

      if (snapshot.format === 'doubles') {
        const teams = card.participants.map((p) => ({
          members: p.members && p.members.length > 0 ? [...p.members] : [p.name],
          name: p.name,
          ...(p.soloRule ? { soloRule: p.soloRule } : {}),
        }));
        handleStartRound(
          courseSnap,
          {
            names: teams.flatMap((t) => t.members),
            format: 'doubles',
            teams,
            startingHole: card.startingHoleIndex,
          },
          snapshot.roundMode,
          snapshot.ctpHoleIndices,
          liveLink,
        );
      } else {
        handleStartRound(
          courseSnap,
          {
            names: card.participants.map((p) => p.name),
            format: 'singles',
            startingHole: card.startingHoleIndex,
          },
          snapshot.roundMode,
          snapshot.ctpHoleIndices,
          liveLink,
        );
      }
    } finally {
      setLiveLeagueSyncing(false);
    }
  }

  async function handleRefreshLiveEvent(eventCode: string) {
    if (!liveLeagueClient.configured) return;
    await flushLiveSyncQueue();
    setLiveLeagueSyncing(true);
    try {
      const fresh = await liveLeagueClient.getEvent(eventCode);
      applyLiveSnapshotToState(fresh);
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Offline — showing cached league scores.';
      updateLiveLeagueState((curr) => ({ ...curr, lastSyncError: message }));
    } finally {
      setLiveLeagueSyncing(false);
    }
  }

  function handleSyncLiveConfirmedCtpWinners(winners: Record<string, string>) {
    const hosted = liveLeagueStateRef.current.hosted;
    if (!hosted || !liveLeagueClient.configured) return;
    void liveLeagueClient
      .updateDirectorState({
        eventCode: hosted.snapshot.eventCode,
        directorSecret: hosted.directorSecret,
        confirmedCtpWinners: winners,
        session,
      })
      .then((fresh) => applyLiveSnapshotToState(fresh))
      .catch(() => undefined);
  }

  async function handleToggleLiveEventStatus(nextStatus: LiveLeagueStatus) {
    const hosted = liveLeagueStateRef.current.hosted;
    if (!hosted || !liveLeagueClient.configured) {
      throw new Error('No live league event is currently hosted on this device.');
    }
    setLiveLeagueSyncing(true);
    try {
      const fresh = await liveLeagueClient.updateDirectorState({
        eventCode: hosted.snapshot.eventCode,
        directorSecret: hosted.directorSecret,
        status: nextStatus,
        session,
      });
      applyLiveSnapshotToState(fresh);
    } finally {
      setLiveLeagueSyncing(false);
    }
  }

  async function handleReissueLiveCardCode(cardId: string) {
    const hosted = liveLeagueStateRef.current.hosted;
    if (!hosted || !liveLeagueClient.configured) {
      throw new Error('No live league event is currently hosted on this device.');
    }
    setLiveLeagueSyncing(true);
    try {
      const res = await liveLeagueClient.reissueCardCode({
        eventCode: hosted.snapshot.eventCode,
        cardId,
        directorSecret: hosted.directorSecret,
        session,
      });
      updateLiveLeagueState((curr) => ({
        ...curr,
        hosted:
          curr.hosted && curr.hosted.snapshot.eventCode === res.snapshot.eventCode
            ? {
                ...curr.hosted,
                snapshot: res.snapshot,
                cardCodes: {
                  ...curr.hosted.cardCodes,
                  [res.cardId]: res.scorekeeperCode,
                },
              }
            : curr.hosted,
        lastSyncError: null,
      }));
    } finally {
      setLiveLeagueSyncing(false);
    }
  }

  async function handleOverrideLiveCardScores(
    cardId: string,
    scores: LiveCardParticipantScore[],
  ) {
    const hosted = liveLeagueStateRef.current.hosted;
    if (!hosted || !liveLeagueClient.configured) {
      throw new Error('No live league event is currently hosted on this device.');
    }
    setLiveLeagueSyncing(true);
    try {
      const fresh = await liveLeagueClient.directorOverrideCardScores({
        eventCode: hosted.snapshot.eventCode,
        cardId,
        directorSecret: hosted.directorSecret,
        scores,
        session,
      });
      applyLiveSnapshotToState(fresh);
    } finally {
      setLiveLeagueSyncing(false);
    }
  }

  function commitRound(next: Round, onSuccess?: () => void) {
    const roundToSave: Round = next.liveLeague
      ? {
          ...next,
          liveLeague: {
            ...next.liveLeague,
            clientVersion: (next.liveLeague.clientVersion || 0) + 1,
          },
        }
      : next;
    void executeWrite({
      message: '',
      run: (store) => store.saveRound(roundToSave),
      apply: () => {
        if (roundToSave.status === 'finished') {
          setActiveRound(null);
          setFinishedRounds((prev) => [
            roundToSave,
            ...prev.filter((r) => r.id !== roundToSave.id),
          ]);
        } else {
          setActiveRound(roundToSave);
        }
        if (roundToSave.liveLeague) {
          enqueueAndSyncLiveRound(roundToSave);
        }
        onSuccess?.();
      },
    });
  }

  function rememberPlayers(names: string[]) {
    const merged = mergeRecentPlayers(recentPlayers, names);
    setRecentPlayers(merged);
    if (storeRef.current) {
      void storeRef.current
        .setPreference('recent_players', JSON.stringify(merged))
        .catch(() => undefined);
    }
  }

  function handleStartRound(
    course: Course,
    payload: StartRoundPayload,
    mode: RoundMode,
    ctpHoleIndices?: number[],
    liveLeague?: RoundLiveLeagueLink | null,
    bonusAceHoleIndex?: number | null,
  ) {
    const nextRound = createRoundFromCourse({
      course,
      names: payload.names,
      format: payload.format,
      teams: payload.teams,
      startingHole: payload.startingHole,
      ctpHoleIndices,
      liveLeague,
      sideGame: payload.sideGame,
      bonusAceHoleIndex,
      trackStats: payload.trackStats,
      randomLayoutCode: payload.randomLayoutCode,
      preRolledSelections: payload.preRolledSelections,
      layoutLocked: payload.layoutLocked,
      mode,
      newId,
    });
    commitRound(nextRound, () => {
      rememberPlayers(extractRosterNames(nextRound));
      setRoute({ name: 'round' });
      scrollToTop();
    });
  }

  function handleStartLayoutRound(
    course: Course,
    payload: StartRoundPayload,
    layout: PredefinedLayout,
  ) {
    const nextRound = createRoundFromLayout({
      course,
      layout,
      names: payload.names,
      format: payload.format,
      teams: payload.teams,
      startingHole: payload.startingHole,
      sideGame: payload.sideGame,
      trackStats: payload.trackStats,
      newId,
    });
    commitRound(nextRound, () => {
      rememberPlayers(extractRosterNames(nextRound));
      setRoute({ name: 'round' });
      scrollToTop();
    });
  }

  function resolveHostedLiveLink(
    format: 'doubles' | 'bag-tags',
    courseId: string,
    startingHoleIndex: number,
  ): RoundLiveLeagueLink | null {
    const hosted = liveLeagueStateRef.current.hosted;
    if (
      !hosted ||
      hosted.snapshot.format !== format ||
      hosted.snapshot.courseId !== courseId
    ) {
      return null;
    }
    const card = hosted.snapshot.cards.find((c) => c.startingHoleIndex === startingHoleIndex);
    if (!card) return null;
    const scorekeeperCode = hosted.cardCodes[card.id] ?? hosted.directorSecret;
    return {
      eventId: hosted.snapshot.id,
      eventCode: hosted.snapshot.eventCode,
      format,
      title: hosted.snapshot.title,
      cardId: card.id,
      cardIndex: card.cardIndex,
      startingHoleNumber: card.startingHoleNumber,
      scorekeeperCode,
      clientVersion: card.submissionVersion,
    };
  }

  function handleStartLeagueCardRound(
    course: Course,
    card: LeagueCard,
    mode: RoundMode,
    ctpHoleIndices: number[],
  ) {
    const names = card.teams.flatMap((t) => t.members);
    const liveLink = resolveHostedLiveLink('doubles', course.id, card.startingHoleIndex);
    const bonusHoleIdx = activeBonusAceHoleForCourse(acePot, course.id)?.holeIndex ?? null;
    handleStartRound(
      course,
      {
        names,
        format: 'doubles',
        teams: card.teams,
        startingHole: card.startingHoleIndex,
      },
      mode,
      ctpHoleIndices,
      liveLink,
      bonusHoleIdx,
    );
  }

  function handleStartBagTagCardRound(
    course: Course,
    card: BagTagCard,
    mode: RoundMode,
    ctpHoleIndices: number[],
  ) {
    const liveLink = resolveHostedLiveLink('bag-tags', course.id, card.startingHoleIndex);
    const bonusHoleIdx = activeBonusAceHoleForCourse(acePot, course.id)?.holeIndex ?? null;
    handleStartRound(
      course,
      {
        names: card.players.map((p) => p.name),
        format: 'singles',
        startingHole: card.startingHoleIndex,
      },
      mode,
      ctpHoleIndices,
      liveLink,
      bonusHoleIdx,
    );
  }

  function handleUpdateBagTagState(updater: (current: BagTagLeagueState) => BagTagLeagueState) {
    setBagTagState((current) => {
      const next = updater(current);
      if (storeRef.current) {
        void storeRef.current
          .setPreference('bag_tag_league_v1', JSON.stringify(next))
          .catch(() => undefined);
      }
      return next;
    });
  }

  function handleUpdateAcePot(updater: (current: AcePotState) => AcePotState) {
    setAcePot((current) => {
      const next = updater(current);
      if (storeRef.current) {
        void storeRef.current
          .setPreference('league_ace_pot_v1', JSON.stringify(next))
          .catch(() => undefined);
      }
      return next;
    });
  }

  function handleUpdateSeasonState(updater: (current: SeasonLeagueState) => SeasonLeagueState) {
    setSeasonState((current) => {
      const next = updater(current);
      if (storeRef.current) {
        void storeRef.current
          .setPreference('league_seasons_v1', JSON.stringify(next))
          .catch(() => undefined);
      }
      return next;
    });
  }

  function handleUpdatePuttingState(updater: (current: PuttingLeagueState) => PuttingLeagueState) {
    setPuttingState((current) => {
      const next = updater(current);
      if (storeRef.current) {
        void storeRef.current
          .setPreference('putting_league_v1', JSON.stringify(next))
          .catch(() => undefined);
      }
      return next;
    });
  }

  function handleUpdateLeagueEvent(updater: (current: LeagueEventState) => LeagueEventState) {
    setLeagueEvent((current) => {
      const next = updater(current);
      if (storeRef.current) {
        void storeRef.current
          .setPreference('league_event_v1', JSON.stringify(next))
          .catch(() => undefined);
      }
      return next;
    });
  }

  function handleSaveLeagueTemplate(template: LeagueTemplate) {
    setLeagueTemplates((current) => {
      const next = upsertLeagueTemplate(current, template);
      if (storeRef.current) {
        void storeRef.current
          .setPreference('league_templates_v1', JSON.stringify(next))
          .catch(() => undefined);
      }
      return next;
    });
  }

  function handleDeleteLeagueTemplate(templateId: string) {
    setLeagueTemplates((current) => {
      const next = current.filter((t) => t.id !== templateId);
      if (storeRef.current) {
        void storeRef.current
          .setPreference('league_templates_v1', JSON.stringify(next))
          .catch(() => undefined);
      }
      return next;
    });
  }

  function handleArchiveLeagueEvent(record: LeagueEventArchiveRecord) {
    setLeagueArchive((current) => {
      const next = [record, ...current.filter((r) => r.id !== record.id)];
      if (storeRef.current) {
        void storeRef.current
          .setPreference('league_archive_v1', JSON.stringify(next))
          .catch(() => undefined);
      }
      return next;
    });
  }

  function handleDeleteArchivedLeagueEvent(recordId: string) {
    setLeagueArchive((current) => {
      const next = current.filter((r) => r.id !== recordId);
      if (storeRef.current) {
        void storeRef.current
          .setPreference('league_archive_v1', JSON.stringify(next))
          .catch(() => undefined);
      }
      return next;
    });
  }

  function handleSavePriorityHoles(courseId: string, indices: number[]) {
    setSavedPriorityHoles((current) => {
      const next = { ...current, [courseId]: indices };
      if (storeRef.current) {
        void storeRef.current
          .setPreference('league_priority_holes', JSON.stringify(next))
          .catch(() => undefined);
      }
      return next;
    });
  }

  function handleUpdateProfile(updater: (current: PlayerProfile) => PlayerProfile) {
    setPlayerProfile((current) => {
      const next = updater(current);
      if (storeRef.current) {
        void storeRef.current
          .setPreference('player_profile_v1', JSON.stringify(next))
          .catch(() => undefined);
      }
      return next;
    });
  }

  function handleRemoveDisc(discId: string) {
    handleUpdateProfile((current) => ({
      ...current,
      bag: current.bag.filter((d) => d.id !== discId),
    }));
    setCaddyBook((current) => {
      const next = removeDiscFromCaddyBook(current, discId);
      if (storeRef.current) {
        void storeRef.current
          .setPreference('caddy_book_v1', JSON.stringify(next))
          .catch(() => undefined);
      }
      return next;
    });
  }

  function handleSaveCaddyEntry(
    courseId: string,
    holeId: string,
    targetKey: string,
    discIds: string[],
    note: string,
  ) {
    setCaddyBook((current) => {
      const next = upsertCaddyEntry(current, courseId, holeId, targetKey, discIds, note);
      if (storeRef.current) {
        void storeRef.current
          .setPreference('caddy_book_v1', JSON.stringify(next))
          .catch(() => undefined);
      }
      return next;
    });
  }

  function handleSaveCourse(course: Course, done: boolean) {
    void executeWrite({
      message: '',
      run: (store) => store.saveCourse(course),
      apply: () => {
        setCourses((prev) => [course, ...prev.filter((c) => c.id !== course.id)]);
        if (done) {
          setRoute({ name: 'courses' });
          scrollToTop();
        } else {
          setRoute({ name: 'courseEditor', course, isNew: false });
        }
      },
    });
  }

  function handleImportCourseBundle(course: Course, importedLayouts: PredefinedLayout[]) {
    void executeWrite({
      message: '',
      run: async (store) => {
        await store.saveCourse(course);
        for (const layout of importedLayouts) {
          await store.saveLayout(layout);
        }
      },
      apply: () => {
        setCourses((prev) => [course, ...prev.filter((c) => c.id !== course.id)]);
        if (importedLayouts.length > 0) {
          const importedIds = new Set(importedLayouts.map((l) => l.id));
          setLayouts((prev) => [
            ...importedLayouts,
            ...prev.filter((l) => !importedIds.has(l.id)),
          ]);
        }
        setRoute({ name: 'courses' });
        scrollToTop();
      },
    });
  }

  function handleDeleteCourse(courseId: string) {
    void executeWrite({
      message: '',
      run: (store) => store.deleteCourse(courseId),
      apply: () => {
        setCourses((prev) => prev.filter((c) => c.id !== courseId));
        setLayouts((prev) => prev.filter((l) => l.courseId !== courseId));
        setRoute({ name: 'courses' });
        scrollToTop();
      },
    });
  }

  function handleSaveLayout(layout: PredefinedLayout) {
    void executeWrite({
      message: '',
      run: (store) => store.saveLayout(layout),
      apply: () => {
        setLayouts((prev) => [layout, ...prev.filter((l) => l.id !== layout.id)]);
        setRoute({ name: 'courses' });
        scrollToTop();
      },
    });
  }

  function handleDeleteLayout(layoutId: string) {
    void executeWrite({
      message: '',
      run: (store) => store.deleteLayout(layoutId),
      apply: () => {
        setLayouts((prev) => prev.filter((l) => l.id !== layoutId));
        setRoute({ name: 'courses' });
        scrollToTop();
      },
    });
  }

  function handleDeleteRound(roundId: string) {
    void executeWrite({
      message: '',
      run: (store) => store.deleteRound(roundId),
      apply: () => {
        setFinishedRounds((prev) => prev.filter((r) => r.id !== roundId));
      },
    });
  }

  async function handleSessionChange(nextSession: AuthSession | null) {
    if (nextSession) {
      await sessionStorage.save(nextSession);
    } else {
      await sessionStorage.clear();
    }
    setSession(nextSession);
  }

  async function handleSyncPersonalBackup(): Promise<PersonalSyncResult> {
    if (!session) throw new Error('Sign in before syncing your personal backup.');
    const store = storeRef.current;
    if (!store) throw new Error('Local storage is not ready yet.');

    // Automatically refresh expired access tokens if needed.
    let activeSession = session;
    if (activeSession.expiresAt * 1000 < Date.now() + 60_000 && cloudClient.configured) {
      try {
        activeSession = await cloudClient.refreshSession(activeSession);
        await handleSessionChange(activeSession);
      } catch {
        /* Proceed with current token; server will report if re-sign-in is required. */
      }
    }

    const localPayload: PersonalBackupPayload = {
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      profile: playerProfile,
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
      scorecardLayout,
      appearance: { theme: preference, colorTheme },
    };

    const remote = await personalSyncClient.fetchBackup(activeSession);
    const { merged, stats } = mergePersonalBackups(localPayload, remote?.payload ?? null);

    // Persist merged collections locally first so offline state is immediately consistent.
    for (const course of merged.courses) {
      await store.saveCourse(course);
    }
    for (const layout of merged.layouts) {
      await store.saveLayout(layout);
    }
    for (const finished of merged.finishedRounds) {
      await store.saveRound(finished);
    }
    const prefWrites: Promise<void>[] = [
      store.setPreference('player_profile_v1', JSON.stringify(merged.profile)),
      store.setPreference('caddy_book_v1', JSON.stringify(merged.caddyBook)),
      store.setPreference('league_priority_holes', JSON.stringify(merged.savedPriorityHoles)),
      store.setPreference('bag_tag_league_v1', JSON.stringify(merged.bagTagState)),
      store.setPreference('league_templates_v1', JSON.stringify(merged.leagueTemplates ?? [])),
      store.setPreference('league_archive_v1', JSON.stringify(merged.leagueArchive ?? [])),
      store.setPreference(
        'league_ace_pot_v1',
        JSON.stringify(merged.acePot ?? createEmptyAcePotState()),
      ),
      store.setPreference(
        'league_seasons_v1',
        JSON.stringify(merged.seasonState ?? createEmptySeasonLeagueState()),
      ),
      store.setPreference(
        'putting_league_v1',
        JSON.stringify(merged.puttingState ?? createEmptyPuttingLeagueState()),
      ),
    ];
    if (merged.scorecardLayout) {
      prefWrites.push(
        store.setPreference('scorecard_layout_v1', JSON.stringify(merged.scorecardLayout)),
      );
    }
    if (merged.appearance) {
      prefWrites.push(store.setPreference('theme', merged.appearance.theme));
      prefWrites.push(store.setPreference('color_theme', merged.appearance.colorTheme));
    }
    await Promise.all(prefWrites);

    setCourses(merged.courses);
    setLayouts(merged.layouts);
    setFinishedRounds(merged.finishedRounds);
    setPlayerProfile(merged.profile);
    setCaddyBook(merged.caddyBook);
    setSavedPriorityHoles(merged.savedPriorityHoles);
    setBagTagState(merged.bagTagState);
    setLeagueTemplates(merged.leagueTemplates ?? []);
    setLeagueArchive(merged.leagueArchive ?? []);
    setAcePot(merged.acePot ?? createEmptyAcePotState());
    setSeasonState(merged.seasonState ?? createEmptySeasonLeagueState());
    setPuttingState(merged.puttingState ?? createEmptyPuttingLeagueState());
    if (merged.scorecardLayout) {
      setScorecardLayout(merged.scorecardLayout);
    }
    if (merged.appearance) {
      setPreference(merged.appearance.theme);
      setColorTheme(merged.appearance.colorTheme);
    }

    const saved = await personalSyncClient.saveBackup(activeSession, merged);
    const nextMeta: PersonalSyncMeta = {
      lastSyncedAt: saved.updatedAt,
      revision: saved.revision,
      userEmail: activeSession.user.email,
    };
    await store.setPreference('personal_sync_meta_v1', JSON.stringify(nextMeta));
    setPersonalSyncMeta(nextMeta);

    return {
      merged,
      stats,
      revision: saved.revision,
      updatedAt: saved.updatedAt,
      summary: formatPersonalSyncSummary(saved.revision, stats),
    };
  }

  async function handleDeleteCloudAccount(): Promise<void> {
    if (!session) throw new Error('Sign in before deleting your cloud account.');
    if (!cloudClient.deleteAccount) {
      throw new Error('Cloud account deletion is not supported in this build.');
    }
    let activeSession = session;
    if (activeSession.expiresAt * 1000 < Date.now() + 60_000 && cloudClient.configured) {
      try {
        activeSession = await cloudClient.refreshSession(activeSession);
        await handleSessionChange(activeSession);
      } catch {
        /* Proceed with current token; server will report if re-sign-in is required. */
      }
    }
    await cloudClient.deleteAccount(activeSession);
    if (storeRef.current) {
      await storeRef.current.setPreference('personal_sync_meta_v1', '').catch(() => undefined);
    }
    setPersonalSyncMeta(null);
    await handleSessionChange(null);
  }

  async function handleDownloadCourse(
    courseId: string,
  ): Promise<{ course: Course; layoutsNeedingRepair: number; downloadedLayoutsCount: number }> {
    const store = storeRef.current;
    if (!store) throw new Error('Local storage is not ready yet.');
    const downloaded = await cloudClient.downloadSharedCourse(courseId);
    await store.saveCourse(downloaded);
    setCourses((prev) => [downloaded, ...prev.filter((c) => c.id !== downloaded.id)]);

    let downloadedLayoutsCount = 0;
    let nextLayouts = layouts;
    if (cloudClient.listSharedCourseLayouts) {
      try {
        const remoteLayouts = await cloudClient.listSharedCourseLayouts(courseId);
        const validRemote = remoteLayouts.filter(
          (l) => !inspectLayoutAgainstCourse(l, downloaded).needsRepair,
        );
        if (validRemote.length > 0) {
          for (const rl of validRemote) {
            await store.saveLayout(rl);
          }
          const remoteIds = new Set(validRemote.map((l) => l.id));
          nextLayouts = [...validRemote, ...layouts.filter((l) => !remoteIds.has(l.id))];
          setLayouts(nextLayouts);
          downloadedLayoutsCount = validRemote.length;
        }
      } catch {
        /* Course download still succeeds cleanly even if shared layouts RPC is unavailable. */
      }
    }

    const layoutsNeedingRepair = nextLayouts
      .filter((l) => l.courseId === downloaded.id)
      .filter((l) => inspectLayoutAgainstCourse(l, downloaded).needsRepair).length;
    return { course: downloaded, layoutsNeedingRepair, downloadedLayoutsCount };
  }

  async function handlePublishCourseLayouts(course: Course, courseLayouts: PredefinedLayout[]) {
    if (!session || !cloudClient.publishSharedCourseLayout) {
      setRefreshNotice('Sign in to publish official layouts for your shared course.');
      return;
    }
    const valid = courseLayouts.filter(
      (l) => l.name.trim() && l.holes.length > 0 && !inspectLayoutAgainstCourse(l, course).needsRepair,
    );
    if (valid.length === 0) {
      setRefreshNotice('Repair or finish at least one layout before publishing.');
      return;
    }
    setRefreshNotice('');
    try {
      for (const layout of valid) {
        await cloudClient.publishSharedCourseLayout(session, layout);
      }
      setRefreshNotice(
        `Published ${valid.length} official ${valid.length === 1 ? 'layout' : 'layouts'} for ${course.name}.`,
      );
    } catch (error) {
      setRefreshNotice(`Could not publish layouts: ${(error as Error).message}`);
    }
  }

  async function handleRefreshFromHome(courseId: string) {
    setRefreshNotice('');
    try {
      const { course, layoutsNeedingRepair, downloadedLayoutsCount } =
        await handleDownloadCourse(courseId);
      const layoutPart =
        downloadedLayoutsCount > 0
          ? ` (+${downloadedLayoutsCount} official ${downloadedLayoutsCount === 1 ? 'layout' : 'layouts'})`
          : '';
      setRefreshNotice(
        layoutsNeedingRepair > 0
          ? `Updated ${course.name} to Rev ${course.revision}${layoutPart}. ${layoutsNeedingRepair} personal ${layoutsNeedingRepair === 1 ? 'layout needs' : 'layouts need'} repair.`
          : `Updated ${course.name} to Rev ${course.revision}${layoutPart}. Active and finished rounds kept their original snapshots.`,
      );
    } catch (error) {
      setRefreshNotice(`Could not update course: ${(error as Error).message}`);
    }
  }

  async function handlePublishCourse(course: Course): Promise<Course> {
    if (!session) throw new Error('Sign in before publishing a shared course.');
    const store = storeRef.current;
    if (!store) throw new Error('Local storage is not ready yet.');
    await store.saveCourse(course);
    setCourses((prev) => [course, ...prev.filter((c) => c.id !== course.id)]);
    const published = await cloudClient.publishSharedCourse(session, course);
    await store.saveCourse(published);
    setCourses((prev) => [published, ...prev.filter((c) => c.id !== published.id)]);
    return published;
  }

  const locked = busy || pending !== null;
  const showBottomTabs =
    route.name === 'home' ||
    route.name === 'courses' ||
    route.name === 'round' ||
    route.name === 'league' ||
    route.name === 'history' ||
    route.name === 'cloud' ||
    route.name === 'bag' ||
    route.name === 'settings';

  const saveProblem = pending ? (
    <View style={shared.errorBox} accessibilityLiveRegion="assertive">
      <Text style={shared.error}>
        Not saved ({pending.message}). Your last saved data is unchanged. Retry to keep this change.
      </Text>
      <Action label="Retry save" disabled={busy} onPress={() => void executeWrite(pending)} />
      <Action
        label="Discard unsaved change"
        variant="secondary"
        compact
        disabled={busy}
        onPress={() => setPending(null)}
      />
    </View>
  ) : null;

  if (!loaded) {
    return (
      <SafeAreaView style={shared.safe}>
        <StatusBar style={colors.isDark ? 'light' : 'dark'} />
        <View style={shared.center}>
          <BrandMark large />
          {loadError ? (
            <>
              <Text style={shared.error}>
                Could not open your saved scorecard ({loadError}). No saved data has been replaced.
              </Text>
              <Action
                label="Retry opening scorecard"
                onPress={() => {
                  setLoadError(null);
                  setLoadAttempt((value) => value + 1);
                }}
              />
            </>
          ) : (
            <>
              <ActivityIndicator color={colors.primary} />
              <Text style={shared.body}>Opening your scorecard…</Text>
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const isSettings = route.name === 'settings';

  return (
    <SafeAreaView style={[shared.safe, Platform.OS === 'web' && styles.webOuter]} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar style={colors.isDark ? 'light' : 'dark'} />
      <View
        style={[
          shared.flex,
          Platform.OS === 'web' && [
            styles.webPhoneFrame,
            { backgroundColor: colors.bg, borderColor: colors.border },
          ],
        ]}
      >

      {/* Crisp Fixed Top Bar */}
      <View style={shared.header}>
        <BrandMark
          disabled={locked}
          onPress={() => {
            setRoute({ name: 'home' });
            scrollToTop();
          }}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isSettings ? 'Close settings' : 'Open settings'}
          accessibilityState={{ selected: isSettings, disabled: locked }}
          disabled={locked}
          onPress={toggleSettings}
          style={({ pressed }) => [
            styles.settingsBtn,
            {
              backgroundColor: isSettings ? colors.secondaryBg : colors.surfaceAlt,
              borderColor: isSettings ? colors.primary : colors.border,
            },
            (locked || pressed) && shared.dim,
          ]}
        >
          <Text style={[styles.settingsBtnText, { color: isSettings ? colors.primary : colors.text }]}>
            ⚙ Settings
          </Text>
        </Pressable>
      </View>

      <KeyboardAvoidingView
        style={shared.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          onScroll={(event) => {
            scrollYRef.current = event.nativeEvent.contentOffset.y;
          }}
          onTouchEnd={() => {
            if (keyboardMetricsRef.current.height > 0) {
              setTimeout(() => scrollFieldAboveKeyboard(getActiveFocusedNode()), 90);
            }
          }}
          scrollEventThrottle={16}
          contentContainerStyle={[
            shared.page,
            keyboardHeight > 0 && { paddingBottom: keyboardHeight + 140 },
          ]}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
        >
          {route.name === 'home' && (
            <HomeScreen
              activeRound={activeRound}
              courses={courses}
              finishedRounds={finishedRounds}
              profile={playerProfile}
              locked={locked}
              onUpdateProfile={handleUpdateProfile}
              onOpenBag={openBagScreen}
              onResumeRound={() => {
                setRoute({ name: 'round' });
                scrollToTop();
              }}
              onStartRoundForCourse={(course) => {
                setRoute({ name: 'setup', course });
                scrollToTop();
              }}
              onOpenCaddyBook={(course) => {
                setRoute({ name: 'caddyBook', course });
                scrollToTop();
              }}
              onGoToCourses={() => {
                setRoute({ name: 'courses' });
                scrollToTop();
              }}
              onGoToLeague={() => {
                setRoute({ name: 'league' });
                scrollToTop();
              }}
            />
          )}

          {route.name === 'bag' && (
            <BagScreen
              profile={playerProfile}
              locked={locked}
              newId={newId}
              onUpdateProfile={handleUpdateProfile}
              onRemoveDisc={handleRemoveDisc}
              onFocusField={handleFocusField}
              onBack={closeBagScreen}
            />
          )}

          {route.name === 'courses' && (
            <CoursesScreen
              activeRound={activeRound}
              courses={courses}
              layouts={layouts}
              caddyBook={caddyBook}
              session={session}
              cloudConfigured={cloudClient.configured}
              refreshNotice={refreshNotice}
              locked={locked}
              newId={newId}
              onStartRoundForCourse={(course) => {
                setRoute({ name: 'setup', course });
                scrollToTop();
              }}
              onOpenCaddyBook={(course) => {
                setRoute({ name: 'caddyBook', course });
                scrollToTop();
              }}
              onCreateCourse={() => {
                setRoute({
                  name: 'courseEditor',
                  course: createCourseDraft('', 9, newId),
                  isNew: true,
                });
                scrollToTop();
              }}
              onImportCourse={(imported, importedLayouts) =>
                handleImportCourseBundle(imported, importedLayouts)
              }
              onEditCourse={(course) => {
                setRoute({
                  name: 'courseEditor',
                  course: cloneCourse(course),
                  isNew: false,
                });
                scrollToTop();
              }}
              onRefreshSharedCourse={(courseId) => void handleRefreshFromHome(courseId)}
              onDeleteCourse={handleDeleteCourse}
              onCreateLayout={(course) => {
                setRoute({
                  name: 'layoutEditor',
                  course,
                  layout: createLayoutFromCourse(course, '', 'first', newId),
                  isNew: true,
                });
                scrollToTop();
              }}
              onEditLayout={(course, layout) => {
                setRoute({
                  name: 'layoutEditor',
                  course,
                  layout: cloneLayout(layout),
                  isNew: false,
                });
                scrollToTop();
              }}
              onPublishCourseLayouts={handlePublishCourseLayouts}
            />
          )}

          {route.name === 'caddyBook' && (
            <CaddyBookScreen
              course={route.course}
              bag={playerProfile.bag}
              caddyBook={caddyBook}
              finishedRounds={finishedRounds}
              playerDisplayName={playerProfile.displayName}
              locked={locked}
              onSaveEntry={handleSaveCaddyEntry}
              onGoToBag={openBagScreen}
              onBack={() => navigateBackTo({ name: 'courses' })}
            />
          )}

          {route.name === 'setup' && (
            <RoundSetupScreen
              course={route.course}
              layouts={layouts.filter((l) => l.courseId === route.course.id)}
              recentPlayers={recentPlayers}
              defaultPlayerName={playerProfile.displayName}
              hasActiveRound={activeRound !== null}
              busy={busy}
              locked={locked}
              rng={rng}
              onStartMode={(payload, mode) => handleStartRound(route.course, payload, mode)}
              onStartLayout={(payload, layout) => handleStartLayoutRound(route.course, payload, layout)}
              onSavePreRolledLayout={(name, selections) => {
                const nextLayout = createLayoutFromSelections(route.course, name, selections, newId);
                void executeWrite({
                  message: '',
                  run: (store) => store.saveLayout(nextLayout),
                  apply: () => {
                    setLayouts((prev) => [nextLayout, ...prev.filter((l) => l.id !== nextLayout.id)]);
                  },
                });
              }}
              onRepairLayout={(layout) => {
                setRoute({
                  name: 'layoutEditor',
                  course: route.course,
                  layout: cloneLayout(layout),
                  isNew: false,
                });
                scrollToTop();
              }}
              onCancel={() => navigateBackTo({ name: 'courses' })}
            />
          )}

          {route.name === 'round' && activeRound && (() => {
            const activeLiveCode = activeRound.liveLeague?.eventCode;
            const activeLiveSnapshot = activeLiveCode
              ? (liveLeagueState.joined?.snapshot.eventCode === activeLiveCode
                  ? liveLeagueState.joined.snapshot
                  : null) ??
                (liveLeagueState.hosted?.snapshot.eventCode === activeLiveCode
                  ? liveLeagueState.hosted.snapshot
                  : null)
              : null;
            const activeLivePendingCount = activeLiveCode
              ? liveLeagueState.pendingSyncs.filter((item) => item.eventCode === activeLiveCode)
                  .length
              : 0;
            return (
              <ScorecardScreen
                round={activeRound}
                bag={playerProfile.bag}
                caddyBook={caddyBook}
                finishedRounds={finishedRounds}
                recentPlayers={recentPlayers}
                playerDisplayName={playerProfile.displayName}
                liveSnapshot={activeLiveSnapshot}
                livePendingCount={activeLivePendingCount}
                liveLastError={liveLeagueState.lastSyncError}
                liveSyncing={liveLeagueSyncing}
                layoutPrefs={scorecardLayout}
                onChangeLayoutPrefs={handleUpdateScorecardLayout}
                busy={busy}
                locked={locked}
                hasPending={pending !== null}
                saveProblem={saveProblem}
                newId={newId}
                rng={rng}
                onCommitRound={commitRound}
                onRememberPlayer={(name) => rememberPlayers([name])}
                onSaveCaddyEntry={handleSaveCaddyEntry}
                onRefreshLiveLeague={
                  activeLiveCode ? () => void handleRefreshLiveEvent(activeLiveCode) : undefined
                }
                onSyncLiveLeague={() => void flushLiveSyncQueue()}
                onFinishSuccess={() => {
                  setRoute({ name: 'history' });
                  scrollToTop();
                }}
                onBackHome={() => {
                  setRoute({ name: 'home' });
                  scrollToTop();
                }}
              />
            );
          })()}

          {route.name === 'courseEditor' && (
            <CourseEditorScreen
              key={route.course.id}
              initialCourse={route.course}
              isNew={route.isNew}
              newId={newId}
              busy={busy}
              locked={locked}
              cloudConfigured={cloudClient.configured}
              session={session}
              onSaveCourse={handleSaveCourse}
              onCheckDuplicates={(course) =>
                cloudClient.searchSharedCourses({ query: course.name, city: course.city })
              }
              onPublishCourse={handlePublishCourse}
              onDeleteCourse={route.isNew ? undefined : handleDeleteCourse}
              onStepChange={scrollToTop}
              onBack={() => navigateBackTo({ name: 'courses' })}
            />
          )}

          {route.name === 'layoutEditor' && (
            <LayoutEditorScreen
              key={route.layout.id}
              course={route.course}
              initialLayout={route.layout}
              isNew={route.isNew}
              newId={newId}
              rng={rng}
              busy={busy}
              locked={locked}
              onSaveLayout={handleSaveLayout}
              onDeleteLayout={route.isNew ? undefined : handleDeleteLayout}
              onBack={() => navigateBackTo({ name: 'courses' })}
            />
          )}

          {route.name === 'league' && (
            <LeagueScreen
              courses={courses}
              rounds={activeRound ? [activeRound, ...finishedRounds] : finishedRounds}
              recentPlayers={recentPlayers}
              savedPriorityHoles={savedPriorityHoles}
              leagueEvent={leagueEvent}
              bagTagState={bagTagState}
              leagueTemplates={leagueTemplates}
              leagueArchive={leagueArchive}
              acePot={acePot}
              seasonState={seasonState}
              puttingState={puttingState}
              liveLeagueState={liveLeagueState}
              liveConfigured={liveLeagueClient.configured}
              liveSyncing={liveLeagueSyncing}
              hasActiveRound={activeRound !== null}
              locked={locked}
              newId={newId}
              rng={rng}
              onUpdateLeagueEvent={handleUpdateLeagueEvent}
              onUpdateBagTagState={handleUpdateBagTagState}
              onUpdateAcePot={handleUpdateAcePot}
              onUpdateSeasonState={handleUpdateSeasonState}
              onUpdatePuttingState={handleUpdatePuttingState}
              onSaveLeagueTemplate={handleSaveLeagueTemplate}
              onDeleteLeagueTemplate={handleDeleteLeagueTemplate}
              onArchiveLeagueEvent={handleArchiveLeagueEvent}
              onDeleteArchivedLeagueEvent={handleDeleteArchivedLeagueEvent}
              onSavePriorityHoles={handleSavePriorityHoles}
              onStartCardRound={handleStartLeagueCardRound}
              onStartBagTagCardRound={handleStartBagTagCardRound}
              onPublishLiveEvent={handlePublishLiveEvent}
              onJoinLiveEvent={handleJoinLiveEvent}
              onClaimLiveCard={handleClaimLiveCard}
              onRefreshLiveEvent={handleRefreshLiveEvent}
              onSyncLiveLeague={flushLiveSyncQueue}
              onLeaveJoinedLiveEvent={() =>
                updateLiveLeagueState((curr) => ({ ...curr, joined: null }))
              }
              onSyncLiveConfirmedCtpWinners={handleSyncLiveConfirmedCtpWinners}
              onToggleLiveEventStatus={handleToggleLiveEventStatus}
              onReissueLiveCardCode={handleReissueLiveCardCode}
              onOverrideLiveCardScores={handleOverrideLiveCardScores}
            />
          )}

          {route.name === 'cloud' && (
            <CloudScreen
              cloud={cloudClient}
              session={session}
              downloadedCourses={courses}
              locked={locked}
              onOpenSettings={toggleSettings}
              onDownloadCourse={handleDownloadCourse}
            />
          )}

          {route.name === 'settings' && (() => {
            let caddyNoteCount = 0;
            for (const holes of Object.values(caddyBook)) {
              for (const targets of Object.values(holes)) {
                caddyNoteCount += Object.keys(targets).length;
              }
            }
            return (
              <SettingsScreen
                cloud={cloudClient}
                session={session}
                personalSyncConfigured={personalSyncClient.configured}
                personalSyncMeta={personalSyncMeta}
                locked={locked}
                courseCount={courses.length}
                layoutCount={layouts.length}
                finishedRoundCount={finishedRounds.length}
                discCount={playerProfile.bag.length}
                caddyNoteCount={caddyNoteCount}
                playerDisplayName={playerProfile.displayName}
                scorecardLayout={scorecardLayout}
                onUpdateDisplayName={(displayName) =>
                  handleUpdateProfile((current) => ({ ...current, displayName }))
                }
                onUpdateScorecardLayout={handleUpdateScorecardLayout}
                onOpenBag={openBagScreen}
                onSelectThemeMode={handleSelectThemeMode}
                onSelectColorTheme={handleSelectColorTheme}
                onSessionChange={handleSessionChange}
                onSyncPersonalBackup={handleSyncPersonalBackup}
                onDeleteCloudAccount={handleDeleteCloudAccount}
                onBack={toggleSettings}
              />
            );
          })()}

          {route.name === 'history' && (
            <HistoryScreen
              rounds={finishedRounds}
              playerDisplayName={playerProfile.displayName}
              locked={locked}
              onDeleteRound={handleDeleteRound}
            />
          )}

          {route.name !== 'round' && saveProblem}
        </ScrollView>
      </KeyboardAvoidingView>

      {showBottomTabs && keyboardHeight === 0 && activeRound && route.name !== 'round' && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Resume active round at ${activeRound.course.name}`}
          disabled={locked}
          onPress={() => {
            setRoute({ name: 'round' });
            scrollToTop();
          }}
          style={({ pressed }) => [
            styles.activeRoundBar,
            { backgroundColor: colors.heroBg, borderTopColor: colors.heroBorder },
            (locked || pressed) && shared.dim,
          ]}
        >
          <Text style={[styles.activeRoundDot, { color: colors.accent }]}>●</Text>
          <Text numberOfLines={1} style={[styles.activeRoundText, { color: colors.heroText }]}>
            {activeRound.course.name} · Hole{' '}
            {activeRound.holes[activeRound.currentHole]?.number ?? activeRound.currentHole + 1}/
            {activeRound.holes.length}
          </Text>
          <Text style={[styles.activeRoundCta, { color: colors.accent }]}>Resume →</Text>
        </Pressable>
      )}

      {showBottomTabs && keyboardHeight === 0 && (
        <BottomTabBar
          activeTab={
            route.name === 'settings' || route.name === 'bag'
              ? 'round'
              : (route.name as TabName | 'round')
          }
          finishedCount={finishedRounds.length}
          signedIn={session !== null}
          disabled={locked}
          onSelect={(tab) => {
            setRoute(
              tab === 'home'
                ? { name: 'home' }
                : tab === 'courses'
                  ? { name: 'courses' }
                  : tab === 'league'
                    ? { name: 'league' }
                    : tab === 'history'
                      ? { name: 'history' }
                      : { name: 'cloud' },
            );
            scrollToTop();
          }}
        />
      )}
      </View>
    </SafeAreaView>
  );
}

export function ScorecardApp(props: Props) {
  const [preference, setPreference] = useState<ThemePreference>('system');
  const [colorTheme, setColorTheme] = useState<ColorThemeId>('forest');
  return (
    <ThemeProvider
      preference={preference}
      setPreference={setPreference}
      colorTheme={colorTheme}
      setColorTheme={setColorTheme}
    >
      <ScorecardShell
        {...props}
        onLoadedTheme={setPreference}
        onLoadedColorTheme={setColorTheme}
      />
    </ThemeProvider>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ScorecardApp />
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  webOuter: { alignItems: 'center' },
  webPhoneFrame: {
    width: '100%',
    maxWidth: 460,
    borderLeftWidth: 1,
    borderRightWidth: 1,
  },
  brandLockup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  brandPressed: { opacity: 0.72 },
  brandIconWrap: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1.5,
    overflow: 'hidden',
    backgroundColor: '#163F2D',
  },
  brandIconWrapLarge: {
    width: 48,
    height: 48,
    borderRadius: 14,
  },
  brandIcon: { width: '100%', height: '100%' },
  brandIconLarge: { width: '100%', height: '100%' },
  brandTextWrap: { gap: 2 },
  brandWordmark: {
    fontSize: 19,
    fontWeight: '900',
    fontStyle: 'italic',
    letterSpacing: -0.4,
    lineHeight: 20,
  },
  brandWordmarkLarge: {
    fontSize: 26,
    lineHeight: 28,
  },
  brandSubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  brandSwoopPrimary: { width: 16, height: 2.5, borderRadius: 99 },
  brandSwoopAccent: { width: 8, height: 2.5, borderRadius: 99 },
  brandTagline: {
    fontSize: 8.5,
    fontWeight: '800',
    letterSpacing: 1.8,
    marginLeft: 2,
  },
  settingsBtn: {
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  settingsBtnText: { fontSize: 12, fontWeight: '700' },
  activeRoundBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderTopWidth: 1,
  },
  activeRoundDot: { fontSize: 10 },
  activeRoundText: { flex: 1, fontSize: 13, fontWeight: '700' },
  activeRoundCta: { fontSize: 12, fontWeight: '800' },
});
