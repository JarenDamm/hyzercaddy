import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, ScrollView, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { randomUUID } from 'expo-crypto';
import { cloneCourse, createCourseDraft, type Course } from './src/course';
import { openAppStore } from './src/deviceStore';
import { cloneLayout, createLayoutFromCourse, type PredefinedLayout } from './src/layout';
import { createRoundFromCourse, createRoundFromLayout, type Round, type RoundMode } from './src/round';
import type { AppStore } from './src/storage';
import { CourseEditorScreen } from './src/ui/CourseEditorScreen';
import { HistoryScreen } from './src/ui/HistoryScreen';
import { HomeScreen } from './src/ui/HomeScreen';
import { LayoutEditorScreen } from './src/ui/LayoutEditorScreen';
import { RoundSetupScreen } from './src/ui/RoundSetupScreen';
import { ScorecardScreen } from './src/ui/ScorecardScreen';
import { Action, colors, sharedStyles } from './src/ui/theme';

type Route =
  | { name: 'home' }
  | { name: 'round' }
  | { name: 'setup'; course: Course }
  | { name: 'courseEditor'; course: Course; isNew: boolean }
  | { name: 'layoutEditor'; course: Course; layout: PredefinedLayout; isNew: boolean }
  | { name: 'history' };

type PendingWrite = {
  run: (store: AppStore) => Promise<void>;
  apply: () => void;
  message: string;
};

type Props = {
  openStore?: () => Promise<AppStore>;
  newId?: () => string;
  rng?: () => number;
};

export function ScorecardApp({
  openStore = openAppStore,
  newId = randomUUID,
  rng = Math.random,
}: Props) {
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  const [activeRound, setActiveRound] = useState<Round | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [layouts, setLayouts] = useState<PredefinedLayout[]>([]);
  const [finishedRounds, setFinishedRounds] = useState<Round[]>([]);
  const [route, setRoute] = useState<Route>({ name: 'home' });

  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<PendingWrite | null>(null);

  const storeRef = useRef<AppStore | null>(null);
  const writing = useRef(false);

  useEffect(() => {
    let live = true;
    openStore()
      .then(async (opened) => {
        const [savedRound, savedCourses, savedLayouts, savedHistory] = await Promise.all([
          opened.loadActiveRound(),
          opened.listCourses(),
          opened.listLayouts(),
          opened.listFinishedRounds(),
        ]);
        if (!live) return;
        storeRef.current = opened;
        setActiveRound(savedRound);
        setCourses(savedCourses);
        setLayouts(savedLayouts);
        setFinishedRounds(savedHistory);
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
  }, [openStore, loadAttempt]);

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

  function handleStartRound(course: Course, names: string[], mode: RoundMode) {
    const nextRound = createRoundFromCourse({ course, names, mode, newId });
    commitRound(nextRound, () => setRoute({ name: 'round' }));
  }

  function handleStartLayoutRound(course: Course, names: string[], layout: PredefinedLayout) {
    const nextRound = createRoundFromLayout({ course, layout, names, newId });
    commitRound(nextRound, () => setRoute({ name: 'round' }));
  }

  function handleSaveCourse(course: Course, done: boolean) {
    void executeWrite({
      message: '',
      run: (store) => store.saveCourse(course),
      apply: () => {
        setCourses((prev) => [course, ...prev.filter((c) => c.id !== course.id)]);
        if (done) {
          setRoute({ name: 'home' });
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
        setRoute({ name: 'home' });
      },
    });
  }

  function handleSaveLayout(layout: PredefinedLayout) {
    void executeWrite({
      message: '',
      run: (store) => store.saveLayout(layout),
      apply: () => {
        setLayouts((prev) => [layout, ...prev.filter((l) => l.id !== layout.id)]);
        setRoute({ name: 'home' });
      },
    });
  }

  function handleDeleteLayout(layoutId: string) {
    void executeWrite({
      message: '',
      run: (store) => store.deleteLayout(layoutId),
      apply: () => {
        setLayouts((prev) => prev.filter((l) => l.id !== layoutId));
        setRoute({ name: 'home' });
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

  const locked = busy || pending !== null;

  const saveProblem = pending ? (
    <View style={sharedStyles.errorBox} accessibilityLiveRegion="assertive">
      <Text style={sharedStyles.error}>
        Not saved ({pending.message}). Your last saved data is unchanged. Retry to keep this change.
      </Text>
      <Action label="Retry save" disabled={busy} onPress={() => void executeWrite(pending)} />
      <Action
        label="Discard unsaved change"
        variant="secondary"
        disabled={busy}
        onPress={() => setPending(null)}
      />
    </View>
  ) : null;

  if (!loaded) {
    return (
      <SafeAreaView style={sharedStyles.safe}>
        <View style={sharedStyles.center}>
          <Text style={sharedStyles.brand}>HyzerCaddy</Text>
          {loadError ? (
            <>
              <Text style={sharedStyles.error}>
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
              <ActivityIndicator color={colors.forest} />
              <Text style={sharedStyles.body}>Opening your scorecard…</Text>
            </>
          )}
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={sharedStyles.safe}>
      <StatusBar style="dark" />
      <KeyboardAvoidingView
        style={sharedStyles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView contentContainerStyle={sharedStyles.page} keyboardShouldPersistTaps="handled">
          <View style={sharedStyles.header}>
            <Text style={sharedStyles.brand}>
              HyzerCaddy<Text style={sharedStyles.brandDot}> ●</Text>
            </Text>
            <Text style={sharedStyles.badge}>OFFLINE PLAY</Text>
          </View>

          {route.name === 'home' && (
            <HomeScreen
              activeRound={activeRound}
              courses={courses}
              layouts={layouts}
              finishedCount={finishedRounds.length}
              locked={locked}
              onResumeRound={() => setRoute({ name: 'round' })}
              onStartRoundForCourse={(course) => setRoute({ name: 'setup', course })}
              onCreateCourse={() =>
                setRoute({
                  name: 'courseEditor',
                  course: createCourseDraft('', 9, newId),
                  isNew: true,
                })
              }
              onEditCourse={(course) =>
                setRoute({
                  name: 'courseEditor',
                  course: cloneCourse(course),
                  isNew: false,
                })
              }
              onCreateLayout={(course) =>
                setRoute({
                  name: 'layoutEditor',
                  course,
                  layout: createLayoutFromCourse(course, '', 'first', newId),
                  isNew: true,
                })
              }
              onEditLayout={(course, layout) =>
                setRoute({
                  name: 'layoutEditor',
                  course,
                  layout: cloneLayout(layout),
                  isNew: false,
                })
              }
              onOpenHistory={() => setRoute({ name: 'history' })}
            />
          )}

          {route.name === 'setup' && (
            <RoundSetupScreen
              course={route.course}
              layouts={layouts.filter((l) => l.courseId === route.course.id)}
              hasActiveRound={activeRound !== null}
              busy={busy}
              locked={locked}
              onStartMode={(names, mode) => handleStartRound(route.course, names, mode)}
              onStartLayout={(names, layout) => handleStartLayoutRound(route.course, names, layout)}
              onRepairLayout={(layout) =>
                setRoute({
                  name: 'layoutEditor',
                  course: route.course,
                  layout: cloneLayout(layout),
                  isNew: false,
                })
              }
              onCancel={() => setRoute({ name: 'home' })}
            />
          )}

          {route.name === 'round' && activeRound && (
            <ScorecardScreen
              round={activeRound}
              busy={busy}
              locked={locked}
              hasPending={pending !== null}
              saveProblem={saveProblem}
              rng={rng}
              onCommitRound={commitRound}
              onFinishSuccess={() => setRoute({ name: 'history' })}
              onBackHome={() => setRoute({ name: 'home' })}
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
              onSaveCourse={handleSaveCourse}
              onDeleteCourse={route.isNew ? undefined : handleDeleteCourse}
              onBack={() => setRoute({ name: 'home' })}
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
              onBack={() => setRoute({ name: 'home' })}
            />
          )}

          {route.name === 'history' && (
            <HistoryScreen
              rounds={finishedRounds}
              locked={locked}
              onDeleteRound={handleDeleteRound}
              onBack={() => setRoute({ name: 'home' })}
            />
          )}

          {route.name !== 'round' && saveProblem}

          <Text style={sharedStyles.footer}>YOUR ROUND. YOUR PACE.</Text>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider>
      <ScorecardApp />
    </SafeAreaProvider>
  );
}
