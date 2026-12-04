import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  type ImageSourcePropType,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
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
  type RoundMode,
} from './src/round';
import {
  deviceSessionStorage,
  type AuthSession,
  type SessionStorage,
} from './src/secureSession';
import type { AppStore } from './src/storage';
import {
  createEmptyProfile,
  parseCaddyBook,
  parsePlayerProfile,
  removeDiscFromCaddyBook,
  upsertCaddyEntry,
  type CaddyBook,
  type PlayerProfile,
} from './src/caddy';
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
  parseLeagueEventState,
  type LeagueCard,
  type LeagueEventState,
} from './src/league';
import { ScorecardScreen } from './src/ui/ScorecardScreen';
import {
  Action,
  COLOR_THEMES,
  makeSharedStyles,
  parseColorTheme,
  ThemeProvider,
  useKeyboardHeight,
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
  | { name: 'history' };

type PendingWrite = {
  run: (store: AppStore) => Promise<void>;
  apply: () => void;
  message: string;
};

type Props = {
  openStore?: () => Promise<AppStore>;
  cloudClient?: CloudClient;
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
  sessionStorage = deviceSessionStorage,
  newId = randomUUID,
  rng = Math.random,
  onLoadedTheme,
  onLoadedColorTheme,
}: Props & {
  onLoadedTheme: (pref: ThemePreference) => void;
  onLoadedColorTheme: (id: ColorThemeId) => void;
}) {
  const { colors, preference, setPreference, cyclePreference, colorTheme, setColorTheme } = useTheme();
  const shared = useMemo(() => makeSharedStyles(colors), [colors]);
  const keyboardHeight = useKeyboardHeight();
  const [showColorPicker, setShowColorPicker] = useState(false);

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
  const [playerProfile, setPlayerProfile] = useState<PlayerProfile>(() => createEmptyProfile());
  const [caddyBook, setCaddyBook] = useState<CaddyBook>({});
  const [session, setSession] = useState<AuthSession | null>(null);
  const [refreshNotice, setRefreshNotice] = useState('');
  const [route, setRoute] = useState<Route>({ name: 'home' });

  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingWrite | null>(null);

  const storeRef = useRef<AppStore | null>(null);
  const scrollRef = useRef<ScrollView | null>(null);
  const writing = useRef(false);

  function scrollToTop() {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }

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
          savedProfile,
          savedCaddyBook,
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
          opened.getPreference('player_profile_v1').catch(() => null),
          opened.getPreference('caddy_book_v1').catch(() => null),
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
        setPlayerProfile(parsePlayerProfile(savedProfile));
        setCaddyBook(parseCaddyBook(savedCaddyBook));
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

  function handleCycleTheme() {
    const next: ThemePreference =
      preference === 'system' ? 'dark' : preference === 'dark' ? 'light' : 'system';
    cyclePreference();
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

  function commitRound(next: Round, onSuccess?: () => void) {
    void executeWrite({
      message: '',
      run: (store) => store.saveRound(next),
      apply: () => {
        if (next.status === 'finished') {
          setActiveRound(null);
          setFinishedRounds((prev) => [next, ...prev.filter((r) => r.id !== next.id)]);
        } else {
          setActiveRound(next);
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
  ) {
    const nextRound = createRoundFromCourse({
      course,
      names: payload.names,
      format: payload.format,
      teams: payload.teams,
      startingHole: payload.startingHole,
      ctpHoleIndices,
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
      newId,
    });
    commitRound(nextRound, () => {
      rememberPlayers(extractRosterNames(nextRound));
      setRoute({ name: 'round' });
      scrollToTop();
    });
  }

  function handleStartLeagueCardRound(
    course: Course,
    card: LeagueCard,
    mode: RoundMode,
    ctpHoleIndices: number[],
  ) {
    const names = card.teams.flatMap((t) => t.members);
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
    );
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

  async function handleDownloadCourse(
    courseId: string,
  ): Promise<{ course: Course; layoutsNeedingRepair: number }> {
    const store = storeRef.current;
    if (!store) throw new Error('Local storage is not ready yet.');
    const downloaded = await cloudClient.downloadSharedCourse(courseId);
    await store.saveCourse(downloaded);
    setCourses((prev) => [downloaded, ...prev.filter((c) => c.id !== downloaded.id)]);
    const layoutsNeedingRepair = layouts
      .filter((l) => l.courseId === downloaded.id)
      .filter((l) => inspectLayoutAgainstCourse(l, downloaded).needsRepair).length;
    return { course: downloaded, layoutsNeedingRepair };
  }

  async function handleRefreshFromHome(courseId: string) {
    setRefreshNotice('');
    try {
      const { course, layoutsNeedingRepair } = await handleDownloadCourse(courseId);
      setRefreshNotice(
        layoutsNeedingRepair > 0
          ? `Updated ${course.name} to Rev ${course.revision}. ${layoutsNeedingRepair} personal ${layoutsNeedingRepair === 1 ? 'layout needs' : 'layouts need'} repair.`
          : `Updated ${course.name} to Rev ${course.revision}. Active and finished rounds kept their original snapshots.`,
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
    route.name === 'cloud';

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

  const themeBadge =
    preference === 'dark' ? '☾ Dark' : preference === 'light' ? '☀ Light' : '◐ Auto';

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
        <View style={styles.headerControls}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Choose color theme, currently ${colorTheme}`}
            onPress={() => setShowColorPicker((v) => !v)}
            style={({ pressed }) => [
              styles.colorBtn,
              {
                backgroundColor: showColorPicker ? colors.secondaryBg : colors.surfaceAlt,
                borderColor: showColorPicker ? colors.primary : colors.border,
              },
              pressed && shared.dim,
            ]}
          >
            <View style={[styles.colorDot, { backgroundColor: colors.primary }]} />
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Switch theme, currently ${preference}`}
            onPress={handleCycleTheme}
            style={({ pressed }) => [
              styles.themeBtn,
              { backgroundColor: colors.surfaceAlt, borderColor: colors.border },
              pressed && shared.dim,
            ]}
          >
            <Text style={[styles.themeBtnText, { color: colors.text }]}>{themeBadge}</Text>
          </Pressable>
        </View>
      </View>

      {showColorPicker && (
        <View
          style={[
            styles.colorPickerBar,
            { backgroundColor: colors.surface, borderBottomColor: colors.border },
          ]}
        >
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.colorPickerList}
          >
            {COLOR_THEMES.map((item) => {
              const active = item.id === colorTheme;
              return (
                <Pressable
                  key={item.id}
                  accessibilityRole="button"
                  accessibilityLabel={`Color theme ${item.name}`}
                  accessibilityState={{ selected: active }}
                  onPress={() => handleSelectColorTheme(item.id)}
                  style={[
                    styles.palettePill,
                    {
                      backgroundColor: active ? colors.secondaryBg : colors.surfaceAlt,
                      borderColor: active ? colors.primary : colors.border,
                    },
                  ]}
                >
                  <View style={[styles.colorDot, { backgroundColor: item.swatch }]} />
                  <Text
                    style={[
                      styles.palettePillText,
                      { color: active ? colors.primary : colors.text },
                    ]}
                  >
                    {item.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      )}

      <KeyboardAvoidingView
        style={shared.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            shared.page,
            keyboardHeight > 0 && { paddingBottom: keyboardHeight + 48 },
          ]}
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
              newId={newId}
              onUpdateProfile={handleUpdateProfile}
              onRemoveDisc={handleRemoveDisc}
              onSelectThemeMode={handleSelectThemeMode}
              onSelectColorTheme={handleSelectColorTheme}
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
            />
          )}

          {route.name === 'caddyBook' && (
            <CaddyBookScreen
              course={route.course}
              bag={playerProfile.bag}
              caddyBook={caddyBook}
              locked={locked}
              onSaveEntry={handleSaveCaddyEntry}
              onGoToBag={() => {
                setRoute({ name: 'home' });
                scrollToTop();
              }}
              onBack={() => {
                setRoute({ name: 'courses' });
                scrollToTop();
              }}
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
              onRepairLayout={(layout) => {
                setRoute({
                  name: 'layoutEditor',
                  course: route.course,
                  layout: cloneLayout(layout),
                  isNew: false,
                });
                scrollToTop();
              }}
              onCancel={() => {
                setRoute({ name: 'courses' });
                scrollToTop();
              }}
            />
          )}

          {route.name === 'round' && activeRound && (
            <ScorecardScreen
              round={activeRound}
              bag={playerProfile.bag}
              caddyBook={caddyBook}
              busy={busy}
              locked={locked}
              hasPending={pending !== null}
              saveProblem={saveProblem}
              newId={newId}
              rng={rng}
              onCommitRound={commitRound}
              onSaveCaddyEntry={handleSaveCaddyEntry}
              onFinishSuccess={() => {
                setRoute({ name: 'history' });
                scrollToTop();
              }}
              onBackHome={() => {
                setRoute({ name: 'home' });
                scrollToTop();
              }}
            />
          )}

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
              onBack={() => {
                setRoute({ name: 'courses' });
                scrollToTop();
              }}
            />
          )}

          {route.name === 'layoutEditor' && (
            <LayoutEditorScreen
              key={route.layout.id}
              course={route.course}
              initialLayout={route.layout}
              isNew={route.isNew}
              newId={newId}
              busy={busy}
              locked={locked}
              onSaveLayout={handleSaveLayout}
              onDeleteLayout={route.isNew ? undefined : handleDeleteLayout}
              onBack={() => {
                setRoute({ name: 'courses' });
                scrollToTop();
              }}
            />
          )}

          {route.name === 'league' && (
            <LeagueScreen
              courses={courses}
              rounds={activeRound ? [activeRound, ...finishedRounds] : finishedRounds}
              recentPlayers={recentPlayers}
              savedPriorityHoles={savedPriorityHoles}
              leagueEvent={leagueEvent}
              hasActiveRound={activeRound !== null}
              locked={locked}
              newId={newId}
              rng={rng}
              onUpdateLeagueEvent={handleUpdateLeagueEvent}
              onSavePriorityHoles={handleSavePriorityHoles}
              onStartCardRound={handleStartLeagueCardRound}
            />
          )}

          {route.name === 'cloud' && (
            <CloudScreen
              cloud={cloudClient}
              session={session}
              downloadedCourses={courses}
              locked={locked}
              onSessionChange={handleSessionChange}
              onDownloadCourse={handleDownloadCourse}
            />
          )}

          {route.name === 'history' && (
            <HistoryScreen
              rounds={finishedRounds}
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
          activeTab={route.name as TabName | 'round'}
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
  headerControls: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  colorBtn: {
    width: 32,
    height: 30,
    borderRadius: 999,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorDot: { width: 13, height: 13, borderRadius: 999 },
  colorPickerBar: { borderBottomWidth: 1, paddingVertical: 8, paddingHorizontal: 14 },
  colorPickerList: { gap: 8, alignItems: 'center' },
  palettePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1.5,
  },
  palettePillText: { fontSize: 12, fontWeight: '700' },
  themeBtn: {
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  themeBtnText: { fontSize: 12, fontWeight: '700' },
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
