import React from 'react';
import { BackHandler, Share } from 'react-native';
import { act, render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { ScorecardApp } from '../App';
import type { CloudClient, CourseReport } from '../src/cloud';
import type { LiveLeagueClient, LiveLeagueEventSnapshot } from '../src/liveLeague';
import type { PersonalBackupPayload, PersonalSyncClient } from '../src/personalSync';
import { createEmptyBagTagState } from '../src/bagTags';
import { cloneCourse, sampleCourse, type Course } from '../src/course';
import { encodeCourseTransfer } from '../src/courseTransfer';
import { createLayoutFromCourse, type PredefinedLayout } from '../src/layout';
import { createRound, finishRound, moveToHole, setScore, type Round } from '../src/round';
import type { AuthSession, SessionStorage } from '../src/secureSession';
import type { AppStore } from '../src/storage';

jest.mock('../src/deviceStore', () => ({ openAppStore: jest.fn() }));
jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
  deleteItemAsync: jest.fn(async () => undefined),
}));
jest.mock('expo-camera', () => ({
  CameraView: () => null,
  useCameraPermissions: () => [{ granted: false }, jest.fn(async () => ({ granted: false }))],
}));
// Load inside the hoisted factory, after Jest has initialized the mock module.
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

function memoryStore(initial?: {
  active?: Round | null;
  courses?: Course[];
  layouts?: PredefinedLayout[];
  finished?: Round[];
}) {
  let active: Round | null = initial?.active ?? null;
  let courses: Course[] = initial?.courses ? [...initial.courses] : [];
  let layouts: PredefinedLayout[] = initial?.layouts ? [...initial.layouts] : [];
  let finished: Round[] = initial?.finished ? [...initial.finished] : [];
  const prefs = new Map<string, string>();

  const store: AppStore & {
    getActive: () => Round | null;
    getCourses: () => Course[];
    getLayouts: () => PredefinedLayout[];
    getFinished: () => Round[];
  } = {
    getActive: () => active,
    getCourses: () => courses,
    getLayouts: () => layouts,
    getFinished: () => finished,
    loadActiveRound: jest.fn(async () => active),
    saveRound: jest.fn(async (round: Round) => {
      if (round.status === 'finished') {
        active = null;
        finished = [round, ...finished.filter((r) => r.id !== round.id)];
      } else {
        active = round;
      }
    }),
    listFinishedRounds: jest.fn(async () => finished),
    deleteRound: jest.fn(async (id: string) => {
      finished = finished.filter((r) => r.id !== id);
    }),
    listCourses: jest.fn(async () => courses),
    saveCourse: jest.fn(async (course: Course) => {
      courses = [course, ...courses.filter((c) => c.id !== course.id)];
    }),
    deleteCourse: jest.fn(async (id: string) => {
      courses = courses.filter((c) => c.id !== id);
      layouts = layouts.filter((l) => l.courseId !== id);
    }),
    listLayouts: jest.fn(async () => layouts),
    saveLayout: jest.fn(async (layout: PredefinedLayout) => {
      layouts = [layout, ...layouts.filter((l) => l.id !== layout.id)];
    }),
    deleteLayout: jest.fn(async (id: string) => {
      layouts = layouts.filter((l) => l.id !== id);
    }),
    getPreference: jest.fn(async (key: string) => prefs.get(key) ?? null),
    setPreference: jest.fn(async (key: string, value: string) => {
      prefs.set(key, value);
    }),
  };

  return store;
}

test('two guests randomize a hole, use inline + modal scoring, validate input, and resume offline', async () => {
  const store = memoryStore();
  let id = 0;
  const openStore = async () => store;

  await render(<ScorecardApp openStore={openStore} newId={() => String(++id)} rng={() => 0.99} />);
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('Play course'));
  await fireEvent.changeText(await screen.findByLabelText('Player 1 name'), 'Alex');
  await fireEvent.press(screen.getByLabelText('Add player'));
  await fireEvent.changeText(screen.getByLabelText('Player 2 name'), 'Taylor');
  await fireEvent.press(screen.getByLabelText('Start randomized round'));

  // Hole 1 starts undrawn in randomized mode; draw picks Long -> Long (Par 4 override).
  await fireEvent.press(await screen.findByLabelText('Randomize hole'));
  expect(await screen.findByText('PAR 4')).toBeVisible();
  expect(screen.getByLabelText('Reroll hole')).toBeVisible();

  // Inline 1-tap quick par sets Alex to 4 strokes and locks reroll.
  await fireEvent.press(screen.getByLabelText('Quick par for Alex, currently unplayed'));
  expect(await screen.findByLabelText('Edit Alex score, hole 1, 4 strokes')).toBeVisible();
  expect(screen.queryByLabelText('Reroll hole')).toBeNull();

  // Modal rejects invalid strokes and saves valid score for Taylor.
  await fireEvent.press(screen.getByLabelText('Edit Taylor score, hole 1, unplayed'));
  await fireEvent.changeText(screen.getByLabelText('Total strokes'), '0');
  await fireEvent.press(screen.getByLabelText('Save score'));
  expect(screen.getByRole('alert')).toHaveTextContent(/positive whole number/);
  await fireEvent.changeText(screen.getByLabelText('Total strokes'), '3');
  await fireEvent.press(screen.getByLabelText('Save score'));
  expect(await screen.findByLabelText('Edit Taylor score, hole 1, 3 strokes')).toBeVisible();

  // Navigate to Hole 2 and verify offline resume retains state.
  await fireEvent.press(screen.getByLabelText('Next hole'));
  await waitFor(() => expect(store.getActive()?.currentHole).toBe(1));
  await screen.unmount();
  await render(<ScorecardApp openStore={openStore} rng={() => 0} />);
  expect(await screen.findByLabelText('Edit Alex score, hole 2, unplayed')).toBeVisible();
  expect(screen.getByText(/4 strokes/)).toBeVisible();
});

test('create a local course via 3-step wizard, finish a round, and review it in Round History', async () => {
  const store = memoryStore();
  let id = 0;
  const openStore = async () => store;

  await render(<ScorecardApp openStore={openStore} newId={() => String(++id)} rng={() => 0} />);
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('+ New course'));

  // Step 1: Course info & hole count (no hole editor clutter shown here).
  expect(screen.queryByLabelText('Preset: Short/Long')).toBeNull();
  await fireEvent.changeText(await screen.findByLabelText('Course name'), 'Willow Creek');
  await fireEvent.changeText(screen.getByLabelText('Custom hole count'), '2');
  await fireEvent.press(screen.getByLabelText('Set count'));
  await fireEvent.press(screen.getByLabelText('Next: Configure holes'));

  // Step 2: Focused per-hole configuration (no course name clutter shown here).
  expect(screen.queryByLabelText('Course name')).toBeNull();
  await fireEvent.press(await screen.findByLabelText('Preset: Short/Long'));
  await fireEvent.press(screen.getByLabelText('Next hole'));
  await fireEvent.press(await screen.findByLabelText('Copy Hole 1'));
  await fireEvent.press(screen.getByLabelText('Review & save'));

  // Step 3: Review checklist & Save course.
  expect(await screen.findByText('Hole checklist')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Save course'));

  // Newly created course appears on Home as ready and playable.
  expect(await screen.findByText('Willow Creek')).toBeVisible();
  const playButtons = screen.getAllByLabelText('Play course');
  // Index 0 is Practice Pines, index 1 is Willow Creek.
  await fireEvent.press(playButtons[1]!);
  await fireEvent.changeText(await screen.findByLabelText('Player 1 name'), 'Sam');
  await fireEvent.press(screen.getByLabelText('Fixed layout'));
  await fireEvent.press(screen.getByLabelText('Start fixed round'));

  // Quick-score Hole 1 via inline + button (Par 3 -> 4), then finish incomplete round.
  await fireEvent.press(await screen.findByLabelText('Increase Sam strokes'));
  expect(await screen.findByLabelText('Edit Sam score, hole 1, 4 strokes')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Finish round'));
  await fireEvent.press(await screen.findByLabelText('Confirm finish round'));

  // Redirects to Round History showing the archived incomplete scorecard.
  expect(await screen.findByText('Round history')).toBeVisible();
  expect(screen.getByText('INCOMPLETE')).toBeVisible();
  expect(screen.getByText('Willow Creek')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('View saved scorecard for Willow Creek'));
  expect(await screen.findByText('Final totals')).toBeVisible();
  expect(screen.getByText('4 (+1)')).toBeVisible();
});

test('failed save can retry without losing the last committed score', async () => {
  let id = 0;
  const saved = createRound(['Alex'], () => String(++id));
  const store = memoryStore({ active: saved });
  (store.saveRound as jest.Mock).mockRejectedValueOnce(new Error('disk full'));

  await render(<ScorecardApp openStore={async () => store} />);
  await fireEvent.press(await screen.findByLabelText('Edit Alex score, hole 1, unplayed'));
  await fireEvent.changeText(screen.getByLabelText('Total strokes'), '3');
  await fireEvent.press(screen.getByLabelText('Save score'));
  expect(await screen.findByLabelText('Retry save')).toBeVisible();
  expect(store.getActive()!.holes[0]!.scores[saved.players[0]!.id]).toBeNull();
  expect(screen.getByLabelText('Save score')).toBeDisabled();
  await fireEvent.press(screen.getByLabelText('Retry save'));
  expect(await screen.findByLabelText('Edit Alex score, hole 1, 3 strokes')).toBeVisible();
});

test('load failure never offers to overwrite saved data', async () => {
  const store = memoryStore();
  (store.loadActiveRound as jest.Mock).mockRejectedValueOnce(new Error('corrupt'));
  await render(<ScorecardApp openStore={async () => store} />);
  expect(await screen.findByLabelText('Retry opening scorecard')).toBeVisible();
  expect(screen.queryByLabelText('Play course')).toBeNull();
  expect(store.saveRound).not.toHaveBeenCalled();
});

test('failed first-round creation can retry without changing player identities', async () => {
  const store = memoryStore();
  let id = 0;
  (store.saveRound as jest.Mock).mockRejectedValueOnce(new Error('disk full'));
  const openStore = async () => store;

  await render(<ScorecardApp openStore={openStore} newId={() => String(++id)} />);
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('Play course'));
  await fireEvent.changeText(await screen.findByLabelText('Player 1 name'), 'Alex');
  await fireEvent.press(screen.getByLabelText('Start randomized round'));
  expect(await screen.findByLabelText('Retry save')).toBeVisible();
  expect(store.getActive()).toBeNull();
  expect(screen.getByLabelText('Add player')).toBeDisabled();
  expect(screen.getByLabelText('Player 1 name')).toHaveProp('editable', false);
  const attempted = (store.saveRound as jest.Mock).mock.calls[0]![0];
  await fireEvent.press(screen.getByLabelText('Retry save'));
  expect(await screen.findByLabelText('Edit Alex score, hole 1, unplayed')).toBeVisible();
  expect((store.saveRound as jest.Mock).mock.calls[1]![0]).toEqual(attempted);
});

test('failed navigation keeps the saved hole and supports discard followed by retry', async () => {
  let id = 0;
  const round = createRound(['Alex'], () => String(++id));
  const saved = setScore(round, 0, round.players[0]!.id, 4);
  const store = memoryStore({ active: saved });
  const openStore = async () => store;

  await render(<ScorecardApp openStore={openStore} />);
  (store.saveRound as jest.Mock).mockRejectedValueOnce(new Error('disk full'));
  await fireEvent.press(await screen.findByLabelText('Next hole'));
  expect(await screen.findByLabelText('Discard unsaved change')).toBeVisible();
  expect(store.getActive()!.currentHole).toBe(0);
  expect(screen.getByLabelText('Next hole')).toBeDisabled();
  expect(screen.getByLabelText('Edit Alex score, hole 1, 4 strokes')).toBeDisabled();
  await fireEvent.press(screen.getByLabelText('Discard unsaved change'));
  expect(screen.getByLabelText('Edit Alex score, hole 1, 4 strokes')).toBeEnabled();
  expect(store.saveRound).toHaveBeenCalledTimes(1);
  (store.saveRound as jest.Mock).mockRejectedValueOnce(new Error('disk full again'));
  await fireEvent.press(screen.getByLabelText('Next hole'));
  await fireEvent.press(await screen.findByLabelText('Retry save'));
  expect(await screen.findByLabelText('Edit Alex score, hole 2, unplayed')).toBeVisible();
});

test('a pending score save blocks additional edits and does not report success early', async () => {
  let id = 0;
  const saved = createRound(['Alex'], () => String(++id));
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const store = memoryStore({ active: saved });
  const origSave = store.saveRound;
  store.saveRound = jest.fn(async (round: Round) => {
    await gate;
    await origSave(round);
  });

  await render(<ScorecardApp openStore={async () => store} />);
  await fireEvent.press(await screen.findByLabelText('Edit Alex score, hole 1, unplayed'));
  await fireEvent.changeText(screen.getByLabelText('Total strokes'), '4');
  await fireEvent.press(screen.getByLabelText('Save score'));
  expect(screen.queryByText('Saved on this device')).toBeNull();
  expect(screen.getByLabelText('Total strokes')).toHaveProp('editable', false);
  expect(screen.getByLabelText('Skip hole')).toBeDisabled();
  expect(screen.getByLabelText('Clear score')).toBeDisabled();
  expect(screen.getByLabelText('Cancel')).toBeDisabled();
  expect(store.getActive()!.holes[0]!.scores[saved.players[0]!.id]).toBeNull();
  await fireEvent.press(screen.getByLabelText('Skip hole'));
  expect(store.saveRound).toHaveBeenCalledTimes(1);
  release();
  expect(await screen.findByLabelText('Edit Alex score, hole 1, 4 strokes')).toBeVisible();
  expect(screen.getByText('Saved on this device')).toBeVisible();
});

test('retrying a load failure restores the existing round without writing', async () => {
  let id = 0;
  const saved = moveToHole(createRound(['Alex'], () => String(++id)), 1);
  const store = memoryStore({ active: saved });
  (store.loadActiveRound as jest.Mock).mockRejectedValueOnce(new Error('temporarily unavailable'));

  await render(<ScorecardApp openStore={async () => store} />);
  await fireEvent.press(await screen.findByLabelText('Retry opening scorecard'));
  expect(await screen.findByLabelText('Edit Alex score, hole 2, unplayed')).toBeVisible();
  expect(store.loadActiveRound).toHaveBeenCalledTimes(2);
  expect(store.saveRound).not.toHaveBeenCalled();
});

test('create a personal layout, start a round from it, and substitute an empty basket with par adjustment', async () => {
  const store = memoryStore();
  let id = 0;
  const openStore = async () => store;

  await render(<ScorecardApp openStore={openStore} newId={() => String(++id)} />);
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('New layout for Practice Pines'));
  await fireEvent.changeText(await screen.findByLabelText('Layout name'), 'Shorts Quick');
  await fireEvent.press(screen.getByLabelText('Save layout'));

  // Start round using the saved personal layout.
  await fireEvent.press(await screen.findByLabelText('Play course'));
  await fireEvent.press(await screen.findByLabelText('Shorts Quick'));
  await fireEvent.changeText(screen.getByLabelText('Player 1 name'), 'Jordan');
  await fireEvent.press(screen.getByLabelText('Start Shorts Quick'));

  // Substitute empty Short basket with Long and adjust par from 3 -> 4.
  await fireEvent.press(await screen.findByLabelText('Basket empty? Substitute'));
  await fireEvent.press(screen.getByLabelText('Substitute basket Long'));
  await fireEvent.press(screen.getByLabelText('Increase substitution par'));
  await fireEvent.press(screen.getByLabelText('Apply substitution'));

  expect(await screen.findByText(/SUBSTITUTED FOR EMPTY SHORT/i)).toBeVisible();
  expect(screen.getByText('PAR 4')).toBeVisible();

  // Score par (4) and finish round; confirm history displays the substitution.
  await fireEvent.press(screen.getByLabelText('Quick par for Jordan, currently unplayed'));
  await fireEvent.press(await screen.findByLabelText('Finish round'));
  await fireEvent.press(await screen.findByLabelText('Confirm finish round'));
  await fireEvent.press(await screen.findByLabelText('View saved scorecard for Practice Pines'));
  expect(await screen.findByText(/Short → Long \(substituted for Short\)/)).toBeVisible();
});

test('broken layout blocks starting until repaired in the Layout Editor', async () => {
  let id = 0;
  const brokenLayout = createLayoutFromCourse(sampleCourse, 'Broken Layout', 'first', () => String(++id));
  brokenLayout.holes[0]!.basketId = 'removed-basket-id';
  const store = memoryStore({ layouts: [brokenLayout] });

  await render(<ScorecardApp openStore={async () => store} newId={() => String(++id)} />);
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('Play course'));
  await fireEvent.press(await screen.findByLabelText('Broken Layout (Needs repair)'));
  expect(await screen.findByLabelText('Repair layout')).toBeVisible();
  expect(screen.getByLabelText('Start Broken Layout')).toBeDisabled();

  // Open repair editor, choose a valid basket for Hole 1, and save.
  await fireEvent.press(screen.getByLabelText('Repair layout'));
  await fireEvent.press(await screen.findByLabelText('Hole 1 Basket Long'));
  await fireEvent.press(screen.getByLabelText('Save layout'));

  // Now the repaired layout starts cleanly.
  await fireEvent.press(await screen.findByLabelText('Play course'));
  await fireEvent.press(await screen.findByLabelText('Broken Layout'));
  await fireEvent.changeText(screen.getByLabelText('Player 1 name'), 'Alex');
  await fireEvent.press(screen.getByLabelText('Start Broken Layout'));
  expect(await screen.findByLabelText('Edit Alex score, hole 1, unplayed')).toBeVisible();
});

test('cloud OTP sign-in, shared course download/refresh flags broken layout, reports resolve, and sign-out preserves local data', async () => {
  let id = 0;
  const nextId = () => `c-${++id}`;

  const sharedCourseV1: Course = {
    ...cloneCourse(sampleCourse),
    id: 'shared-course-1',
    name: 'Riverbend Disc Golf',
    city: 'Des Moines',
    region: 'IA',
    sample: undefined,
    origin: 'shared',
    creatorId: 'user-creator',
    revision: 1,
  };
  const sharedCourseV2: Course = {
    ...cloneCourse(sharedCourseV1),
    revision: 2,
    holes: sharedCourseV1.holes.map((h, idx) =>
      idx === 0 ? { ...h, baskets: [h.baskets[0]!] } : h,
    ),
  };

  // Pre-existing personal layout referencing the Long basket on Hole 1 (which V2 removes!).
  const layout = createLayoutFromCourse(sharedCourseV1, 'Long Pins', 'last', nextId);
  const store = memoryStore({ layouts: [layout] });

  let savedSession: AuthSession | null = null;
  const sessionStorage: SessionStorage = {
    load: jest.fn(async () => savedSession),
    save: jest.fn(async (s) => {
      savedSession = s;
    }),
    clear: jest.fn(async () => {
      savedSession = null;
    }),
  };

  let downloadCount = 0;
  let reports: CourseReport[] = [];
  const cloud: CloudClient = {
    configured: true,
    requestEmailOtp: jest.fn(async () => undefined),
    verifyEmailOtp: jest.fn(async (email) => ({
      accessToken: 'tok',
      refreshToken: 'ref',
      expiresAt: 1999999999,
      user: { id: 'user-creator', email },
    })),
    refreshSession: jest.fn(async (s) => s),
    signOut: jest.fn(async () => undefined),
    searchSharedCourses: jest.fn(async () => [
      {
        id: sharedCourseV1.id,
        creatorId: 'user-creator',
        name: sharedCourseV1.name,
        city: 'Des Moines',
        region: 'IA',
        country: 'US',
        locationNote: '',
        revision: downloadCount === 0 ? 1 : 2,
        intendedHoleCount: 3,
        updatedAt: '2026-12-02T16:00:00.000Z',
      },
    ]),
    downloadSharedCourse: jest.fn(async () => (++downloadCount === 1 ? sharedCourseV1 : sharedCourseV2)),
    publishSharedCourse: jest.fn(async (_s, c) => ({ ...c, origin: 'shared' as const, creatorId: 'user-creator' })),
    submitCourseReport: jest.fn(async (s, input) => {
      const rep: CourseReport = {
        id: 'rep-1',
        courseId: input.courseId,
        courseName: sharedCourseV1.name,
        holeNumber: input.holeNumber,
        reporterId: s.user.id,
        note: input.note,
        status: 'open',
        createdAt: '2026-12-02T16:10:00.000Z',
        resolvedAt: null,
      };
      reports = [rep];
      return rep;
    }),
    listCreatorReports: jest.fn(async () => reports),
    resolveCourseReport: jest.fn(async (_s, reportId) => {
      const updated: CourseReport = {
        ...reports[0]!,
        id: reportId,
        status: 'resolved',
        resolvedAt: '2026-12-02T16:12:00.000Z',
      };
      reports = [updated];
      return updated;
    }),
  };

  await render(
    <ScorecardApp
      openStore={async () => store}
      cloudClient={cloud}
      sessionStorage={sessionStorage}
      newId={nextId}
    />,
  );

  // Open Settings & sign in via Email OTP, then return to Shared Courses.
  await fireEvent.press(await screen.findByLabelText('Open settings'));
  await fireEvent.changeText(await screen.findByLabelText('Account email'), 'creator@example.com');
  await fireEvent.press(screen.getByLabelText('Send sign-in code'));
  await fireEvent.changeText(await screen.findByLabelText('One-time sign-in code'), '654321');
  await fireEvent.press(screen.getByLabelText('Verify & sign in'));
  expect(await screen.findByText(/Signed in as creator@example.com/)).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Shared courses & sign-in'));

  // Search and download Rev 1 for offline play.
  await fireEvent.press(screen.getByLabelText('Search shared courses'));
  await fireEvent.press(await screen.findByLabelText('Save Riverbend Disc Golf for offline play'));
  expect(await screen.findByText(/Saved Riverbend Disc Golf \(Rev 1\)/)).toBeVisible();

  // Refresh to Rev 2 (which removes Long basket) -> alerts that 1 personal layout needs repair!
  await fireEvent.press(await screen.findByLabelText('Update Riverbend Disc Golf'));
  expect(await screen.findByText(/1 personal layout needs repair/i)).toBeVisible();

  // Submit a correction report, then resolve it in Creator Inbox.
  await fireEvent.press(screen.getByLabelText('Report error'));
  await fireEvent.press(await screen.findByLabelText('Report Riverbend Disc Golf'));
  await fireEvent.changeText(screen.getByLabelText('Report hole number'), '1');
  await fireEvent.changeText(screen.getByLabelText('Correction report note'), 'Long sleeve removed');
  await fireEvent.press(screen.getByLabelText('Submit correction report'));
  expect(await screen.findByText(/Correction report sent/i)).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Creator inbox'));
  await fireEvent.press(await screen.findByLabelText('Resolve report rep-1'));
  expect(await screen.findByText('RESOLVED')).toBeVisible();

  // Sign out via Settings clears session without touching local courses or layouts.
  await fireEvent.press(screen.getByLabelText('Manage account in settings'));
  await fireEvent.press(await screen.findByLabelText('Sign out'));
  expect(await screen.findByText(/local courses, layouts, and rounds remain/i)).toBeVisible();
  expect(savedSession).toBeNull();
  expect(store.getCourses()).toHaveLength(1);
  expect(store.getLayouts()).toHaveLength(1);
});

test('dark mode and color theme preferences persist across app restart via Settings', async () => {
  const store = memoryStore();
  const openStore = async () => store;

  await render(<ScorecardApp openStore={openStore} />);
  await fireEvent.press(await screen.findByLabelText('Open settings'));
  await fireEvent.press(await screen.findByLabelText('Dark'));
  expect(store.setPreference).toHaveBeenCalledWith('theme', 'dark');

  await fireEvent.press(screen.getByLabelText('Color theme Ocean'));
  expect(store.setPreference).toHaveBeenCalledWith('color_theme', 'ocean');

  await screen.unmount();
  await render(<ScorecardApp openStore={openStore} />);
  await fireEvent.press(await screen.findByLabelText('Open settings'));
  expect(await screen.findByLabelText('Dark')).toHaveProp(
    'accessibilityState',
    expect.objectContaining({ selected: true }),
  );
  expect(screen.getByLabelText('Color theme Ocean')).toHaveProp(
    'accessibilityState',
    expect.objectContaining({ selected: true }),
  );
});

test('full scorecard grid jumps directly to any hole, shares summary, and remembers recent players', async () => {
  const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
  const store = memoryStore();
  let id = 0;
  const openStore = async () => store;

  await render(<ScorecardApp openStore={openStore} newId={() => String(++id)} />);
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('Play course'));
  await fireEvent.press(screen.getByLabelText('Fixed layout'));
  await fireEvent.changeText(screen.getByLabelText('Player 1 name'), 'Alex');
  await fireEvent.press(screen.getByLabelText('Start fixed round'));

  // Open full scorecard grid, share summary, and jump straight to Hole 3.
  await fireEvent.press(await screen.findByLabelText('Full grid'));
  await fireEvent.press(await screen.findByLabelText('Share scorecard'));
  expect(shareSpy).toHaveBeenCalledWith(
    expect.objectContaining({ message: expect.stringContaining('HyzerCaddy — Practice Pines') }),
  );
  await fireEvent.press(screen.getByLabelText('Jump to hole 3'));
  await waitFor(() => expect(store.getActive()?.currentHole).toBe(2));

  // Finish round, start a new round, and confirm Alex appears as a 1-tap recent player chip.
  await fireEvent.press(screen.getByLabelText('Finish round'));
  await fireEvent.press(await screen.findByLabelText('Confirm finish round'));
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('Play course'));
  await fireEvent.press(await screen.findByLabelText('Quick add Alex'));
  expect(screen.getByLabelText('Player 1 name')).toHaveProp('value', 'Alex');

  shareSpy.mockRestore();
});

test('group can manually override the randomizer tee and basket before scoring', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => String(++id)} rng={() => 0} />);
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('Play course'));
  await fireEvent.changeText(await screen.findByLabelText('Player 1 name'), 'Alex');
  await fireEvent.press(screen.getByLabelText('Start randomized round'));

  // Randomize Hole 1 -> draws Short -> Short (Par 3).
  await fireEvent.press(await screen.findByLabelText('Randomize hole'));
  expect(await screen.findByText('PAR 3')).toBeVisible();

  // Group decides to play Long tee to Long basket instead.
  await fireEvent.press(screen.getByLabelText('Pick manually'));
  await fireEvent.press(await screen.findByLabelText('Manual tee Long'));
  await fireEvent.press(screen.getByLabelText('Manual basket Long'));
  await fireEvent.press(screen.getByLabelText('Apply manual selection'));

  expect(await screen.findByText(/MANUAL SELECTION/i)).toBeVisible();
  expect(screen.getByText('PAR 4')).toBeVisible();

  // Scoring locks manual override until cleared.
  await fireEvent.press(screen.getByLabelText('Quick par for Alex, currently unplayed'));
  expect(screen.queryByLabelText('Pick manually')).toBeNull();
});

test('doubles setup supports randomizing odd rosters with solo rule choice and creating manual teams', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => String(++id)} rng={() => 0.99} />);
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('Play course'));
  await fireEvent.press(await screen.findByLabelText('Doubles'));
  await fireEvent.press(screen.getByLabelText('Fixed layout'));

  await fireEvent.changeText(screen.getByLabelText('Player 1 name'), 'Alex');
  await fireEvent.changeText(screen.getByLabelText('Player 2 name'), 'Taylor');
  await fireEvent.press(screen.getByLabelText('Add player'));
  await fireEvent.changeText(screen.getByLabelText('Player 3 name'), 'Sam');

  // Randomize teams (3 players -> 1 pair + 1 random solo).
  await fireEvent.press(screen.getByLabelText('Draw random teams'));
  await fireEvent.press(await screen.findByLabelText('2 throws / lie'));
  await fireEvent.press(screen.getByLabelText('Start doubles fixed round'));

  expect(await screen.findByText(/DOUBLES · FIXED/i)).toBeVisible();
  expect(screen.getByText(/Solo \(2 throws \/ lie\)/)).toBeVisible();

  // Finish round and verify individual roster names were saved to recent crew, then test manual team creation.
  await fireEvent.press(screen.getByLabelText('Finish round'));
  await fireEvent.press(await screen.findByLabelText('Confirm finish round'));
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('Play course'));
  await fireEvent.press(await screen.findByLabelText('Doubles'));
  await fireEvent.press(screen.getByLabelText('Fixed layout'));

  await fireEvent.press(await screen.findByLabelText('Quick add Alex'));
  await fireEvent.press(screen.getByLabelText('Quick add Taylor'));
  await fireEvent.press(screen.getByLabelText('Quick add Sam'));
  await fireEvent.press(screen.getByLabelText('Create teams'));

  await fireEvent.press(await screen.findByLabelText('Assign Alex'));
  await fireEvent.press(screen.getByLabelText('Assign Taylor'));
  await fireEvent.press(screen.getByLabelText('Select Team 2'));
  await fireEvent.press(screen.getByLabelText('Assign Sam'));
  await fireEvent.press(screen.getByLabelText('Start doubles fixed round'));

  expect(await screen.findByText('Alex & Taylor')).toBeVisible();
  expect(screen.getByText('Sam')).toBeVisible();
});

test('course wizard shows per-combination par controls directly and copies them to next hole', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => String(++id)} rng={() => 0.99} />);
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('+ New course'));
  await fireEvent.changeText(await screen.findByLabelText('Course name'), 'Timber Trail');
  await fireEvent.changeText(screen.getByLabelText('Custom hole count'), '2');
  await fireEvent.press(screen.getByLabelText('Set count'));
  await fireEvent.press(screen.getByLabelText('Next: Configure holes'));

  // Preset Short/Long immediately reveals per-combination par controls (no toggle required).
  await fireEvent.press(await screen.findByLabelText('Preset: Short/Long'));
  await fireEvent.press(await screen.findByLabelText('Increase par for Short to Long')); // 3 -> 4
  await fireEvent.press(screen.getByLabelText('Increase par for Long to Long')); // 3 -> 4
  await fireEvent.press(screen.getByLabelText('Increase par for Long to Long')); // 4 -> 5

  // Copy Hole 1 onto Hole 2 preserves remapped combo pars.
  await fireEvent.press(screen.getByLabelText('Next hole'));
  await fireEvent.press(await screen.findByLabelText('Copy Hole 1'));
  await fireEvent.press(screen.getByLabelText('Review & save'));

  expect(await screen.findAllByText(/Par 3–5/)).toHaveLength(2);
  await fireEvent.press(screen.getByLabelText('Save course'));

  // Start randomized round on Timber Trail (rng = 0.99 picks Long -> Long = Par 5).
  const playButtons = await screen.findAllByLabelText('Play course');
  await fireEvent.press(playButtons[1]!);
  await fireEvent.changeText(await screen.findByLabelText('Player 1 name'), 'Alex');
  await fireEvent.press(screen.getByLabelText('Start randomized round'));
  await fireEvent.press(await screen.findByLabelText('Randomize hole'));
  expect(await screen.findByText('PAR 5')).toBeVisible();
});

test('courses can be deleted directly from Home (removing associated layouts) or from Edit Step 1', async () => {
  const customA = cloneCourse(sampleCourse);
  customA.id = 'custom-a';
  customA.name = 'Cedar Flats';
  delete customA.sample;

  const customB = cloneCourse(sampleCourse);
  customB.id = 'custom-b';
  customB.name = 'Birch Hollow';
  delete customB.sample;

  const layoutA = createLayoutFromCourse(customA, 'Shorts', 'first', () => 'layout-a');
  const store = memoryStore({ courses: [customA, customB], layouts: [layoutA] });

  await render(<ScorecardApp openStore={async () => store} />);
  await fireEvent.press(await screen.findByLabelText('Courses'));

  // Delete Cedar Flats directly from Courses with confirmation (mentions its 1 saved layout).
  expect(await screen.findByText('Cedar Flats')).toBeVisible();
  expect(screen.queryByLabelText(`Delete ${sampleCourse.name}`)).toBeNull();
  await fireEvent.press(screen.getByLabelText('Delete Cedar Flats'));
  expect(await screen.findByText(/1 saved layout will also be removed/)).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Confirm delete Cedar Flats'));

  await waitFor(() => expect(screen.queryByText('Cedar Flats')).toBeNull());
  expect(store.getCourses().map((c) => c.id)).toEqual(['custom-b']);
  expect(store.getLayouts()).toEqual([]);

  // Delete Birch Hollow from Edit Step 1 without navigating to Step 3.
  await fireEvent.press(screen.getByLabelText('Edit Birch Hollow'));
  await fireEvent.press(await screen.findByLabelText('Delete course'));
  await fireEvent.press(await screen.findByLabelText('Confirm delete'));

  await waitFor(() => expect(screen.queryByText('Birch Hollow')).toBeNull());
  expect(store.getCourses()).toEqual([]);
});

test('course setup saves separate OB definition and play procedure and shows both on the scorecard', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => String(++id)} />);
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('+ New course'));
  await fireEvent.changeText(await screen.findByLabelText('Course name'), 'River Bend');
  await fireEvent.changeText(screen.getByLabelText('Custom hole count'), '1');
  await fireEvent.press(screen.getByLabelText('Set count'));
  await fireEvent.press(screen.getByLabelText('Next: Configure holes'));

  await fireEvent.press(await screen.findByLabelText('Preset: Single'));
  await fireEvent.changeText(
    screen.getByLabelText('Hole 1 OB definition'),
    'Creek and beyond on left; road right.',
  );
  await fireEvent.changeText(
    screen.getByLabelText('Hole 1 play procedure'),
    'If never in bounds, proceed to short tee or drop zone.',
  );
  await fireEvent.press(screen.getByLabelText('Review & save'));
  await fireEvent.press(await screen.findByLabelText('Save course'));

  const playButtons = await screen.findAllByLabelText('Play course');
  await fireEvent.press(playButtons[1]!);
  await fireEvent.changeText(await screen.findByLabelText('Player 1 name'), 'Alex');
  await fireEvent.press(screen.getByLabelText('Start randomized round'));

  expect(await screen.findByText('OB DEFINITION')).toBeVisible();
  expect(screen.getByText('Creek and beyond on left; road right.')).toBeVisible();
  expect(screen.getByText('PLAY PROCEDURE')).toBeVisible();
  expect(screen.getByText('If never in bounds, proceed to short tee or drop zone.')).toBeVisible();
});

test('shotgun starting hole wraps cleanly, shows honors tee order, and displays round stats in history', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => String(++id)} />);
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('Play course'));
  await fireEvent.press(await screen.findByLabelText('Fixed layout'));
  await fireEvent.press(screen.getByLabelText('Start on hole 3'));
  await fireEvent.changeText(screen.getByLabelText('Player 1 name'), 'Alex');
  await fireEvent.press(screen.getByLabelText('Add player'));
  await fireEvent.changeText(screen.getByLabelText('Player 2 name'), 'Taylor');
  await fireEvent.press(screen.getByLabelText('Start fixed round'));

  // Starts on Hole 3 (Home basket) with shotgun indicator.
  expect(await screen.findByText('Home basket')).toBeVisible();
  expect(screen.getByText(/Shotgun start H3 · Hole 1 of 3/)).toBeVisible();
  expect(screen.getByText('TEE ORDER')).toBeVisible();

  // Taylor birdies (2), Alex bogeys (4) on Hole 3 (Par 3).
  await fireEvent.press(screen.getByLabelText('Increase Alex strokes'));
  await fireEvent.press(screen.getByLabelText('Decrease Taylor strokes'));

  // Next hole wraps around to Hole 1 (Pine tunnel) and gives Taylor honors (BOX).
  await fireEvent.press(screen.getByLabelText('Next hole'));
  expect(await screen.findByText('Pine tunnel')).toBeVisible();
  expect(screen.getByText(/Shotgun start H3 · Hole 2 of 3/)).toBeVisible();
  expect(screen.getByText('TEE ORDER (HONORS)')).toBeVisible();
  expect(screen.getByText('1. Taylor  ·  2. Alex')).toBeVisible();

  // Finish round and verify birdie/bogey stat pills appear on the saved scorecard.
  await fireEvent.press(screen.getByLabelText('Finish round'));
  await fireEvent.press(await screen.findByLabelText('Confirm finish round'));
  await fireEvent.press(await screen.findByLabelText(/View saved scorecard for Practice Pines/));

  expect(await screen.findByText('1 Birdie')).toBeVisible();
  expect(screen.getByText('1 Bogey')).toBeVisible();
});

test('league tab splits Player and Director views, tracks CTP flag reports in-round, and confirms winners', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => String(++id)} rng={() => 0.99} />);
  await fireEvent.press(await screen.findByLabelText('League'));

  // Lands on calm Player view first before a draw exists.
  expect(await screen.findByText('No league draw active yet')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Open Director setup'));
  expect(await screen.findByText('Director Console')).toBeVisible();

  // Director designates Hole 2 as a CTP prize hole.
  await fireEvent.press(screen.getByLabelText('Toggle CTP hole 2'));

  // Check in 9 players (5 teams -> 2 cards on Practice Pines 3h).
  const players = ['Alex', 'Taylor', 'Sam', 'Jordan', 'Casey', 'Pat', 'Riley', 'Morgan', 'Drew'];
  for (const name of players) {
    await fireEvent.changeText(screen.getByLabelText('Check-in player name'), name);
    await fireEvent.press(screen.getByLabelText('Add player to league check-in'));
  }

  // Mark buy-in and paid for first player.
  await fireEvent.changeText(screen.getByLabelText('Buy-in amount'), '5');
  const unpaidChips = screen.getAllByLabelText('Unpaid');
  await fireEvent.press(unpaidChips[0]!);
  expect(await screen.findByText('1/9 paid ($5 pot)')).toBeVisible();

  // Run master randomize and toggle solo option.
  await fireEvent.press(screen.getByLabelText('Master randomize teams & cards'));
  expect(await screen.findByText('SHOTGUN DRAW READY')).toBeVisible();
  expect(screen.getByText('2 cards · 5 teams')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('2 throws / lie'));

  // Switch to Player view, verify CTP hole and launch Hole 2 scorecard.
  await fireEvent.press(screen.getByLabelText('Player'));
  expect(await screen.findByText('CTP H2')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Start Hole 2 scorecard'));

  // Launches directly into doubles shotgun round starting on Hole 2 (Meadow bend) with CTP banner.
  expect(await screen.findByText('Meadow bend')).toBeVisible();
  expect(screen.getByText(/Shotgun start H2 · Hole 1 of 3/)).toBeVisible();
  expect(screen.getByText(/DOUBLES · RANDOMIZED/)).toBeVisible();
  expect(screen.getByText('⚑ CTP PRIZE HOLE')).toBeVisible();

  // Log individual CTP flag claim on Hole 2 (uses individual player names even in doubles).
  const firstIndividual = store.getActive()!.players[0]!.members![0]!;
  await fireEvent.press(screen.getByLabelText(`Report CTP flag for ${firstIndividual}`));
  expect(await screen.findByText(`Flag: ${firstIndividual}`)).toBeVisible();

  // Return to League -> Director view and confirm the CTP winner.
  await fireEvent.press(screen.getByLabelText('League'));
  await fireEvent.press(await screen.findByLabelText('Director'));
  await fireEvent.press(
    await screen.findByLabelText(`Confirm Hole 2 CTP winner ${firstIndividual}`),
  );
  expect(
    await screen.findByText(`CONFIRMED: ${firstIndividual.toUpperCase()}`),
  ).toBeVisible();

  // Switch back to Player view and verify confirmed winner is visible to everyone.
  await fireEvent.press(screen.getByLabelText('Player'));
  expect(await screen.findByText(`Confirmed winner: ${firstIndividual}`)).toBeVisible();
});

test('Home profile and disc bag integrate with per-combo Caddy Book on courses and live scorecard', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => String(++id)} rng={() => 0.99} />);

  // Set player profile name on Home -> locks input after saving; verify it can be updated in Settings.
  await fireEvent.changeText(await screen.findByLabelText('Player profile name'), 'Jaren');
  await fireEvent.press(screen.getByLabelText('Save player profile name'));
  expect(screen.queryByLabelText('Player profile name')).toBeNull();
  expect(await screen.findByText('Welcome back, Jaren')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Open settings'));
  expect(await screen.findByLabelText('Settings player profile name')).toBeVisible();
  await fireEvent.changeText(screen.getByLabelText('Settings player profile name'), 'Jaren D');
  await fireEvent.press(screen.getByLabelText('Save settings player name'));
  expect(await screen.findByText('Saved player name "Jaren D".')).toBeVisible();
  await fireEvent.changeText(screen.getByLabelText('Settings player profile name'), 'Jaren');
  await fireEvent.press(screen.getByLabelText('Save settings player name'));
  // Open dedicated My Disc Bag screen from Settings -> returns cleanly to Settings -> Done returns to Home.
  await fireEvent.press(screen.getByLabelText('Manage disc bag from settings'));
  expect(await screen.findByText('My Disc Bag (0)')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Done'));
  expect(await screen.findByText('Settings')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Done'));

  // Open My Disc Bag from Home summary card -> add Destroyer & Zone with flight numbers.
  await fireEvent.press(await screen.findByLabelText('Manage disc bag'));
  await fireEvent.press(await screen.findByLabelText('+ Add disc'));
  await fireEvent.changeText(screen.getByLabelText('Disc name'), 'Destroyer');
  await fireEvent.changeText(screen.getByLabelText('Disc brand or plastic'), 'Innova Star');
  await fireEvent.press(screen.getByLabelText('Distance'));
  expect(screen.queryByLabelText('Disc speed')).toBeNull();
  await fireEvent.press(screen.getByLabelText('Include flight numbers'));
  expect(screen.getByLabelText('Disc speed').props.keyboardType).toBe('decimal-pad');
  await fireEvent.changeText(screen.getByLabelText('Disc speed'), '12');
  await fireEvent.changeText(screen.getByLabelText('Disc glide'), '5');
  await fireEvent.changeText(screen.getByLabelText('Disc turn'), '1');
  await fireEvent.press(screen.getByLabelText('Flip turn sign negative or positive'));
  await fireEvent.changeText(screen.getByLabelText('Disc fade'), '3');
  await fireEvent.press(screen.getByLabelText('Add to bag'));

  await fireEvent.press(screen.getByLabelText('+ Add disc'));
  await fireEvent.changeText(screen.getByLabelText('Disc name'), 'Zone');
  await fireEvent.press(screen.getByLabelText('Putter'));
  await fireEvent.press(screen.getByLabelText('Include flight numbers'));
  await fireEvent.changeText(screen.getByLabelText('Disc speed'), '4');
  await fireEvent.changeText(screen.getByLabelText('Disc glide'), '3');
  await fireEvent.changeText(screen.getByLabelText('Disc turn'), '0');
  await fireEvent.changeText(screen.getByLabelText('Disc fade'), '3');
  await fireEvent.press(screen.getByLabelText('Add to bag'));

  expect(await screen.findByText('My Disc Bag (2)')).toBeVisible();
  expect(screen.getByText('12 | 5 | -1 | 3')).toBeVisible();

  // Verify 2-step delete confirmation protects against accidental disc removal.
  await fireEvent.press(screen.getByLabelText('Edit disc Destroyer'));
  await fireEvent.press(screen.getByLabelText('Remove disc from bag'));
  expect(await screen.findByLabelText('Confirm remove')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Keep disc'));
  await fireEvent.press(screen.getByLabelText('Cancel'));
  expect(await screen.findByText('My Disc Bag (2)')).toBeVisible();

  // Return to Home -> compact summary shows disc count & category breakdown without inline editor.
  await fireEvent.press(screen.getByLabelText('Done'));
  expect(await screen.findByText('My Disc Bag (2)')).toBeVisible();
  expect(screen.getByText('1 Putter · 1 Distance')).toBeVisible();
  expect(screen.queryByLabelText('+ Add disc')).toBeNull();

  // Open Practice Pines Caddy Book from Home shortcut and save separate plans for Long->Long vs Short->Short.
  await fireEvent.press(screen.getByLabelText('Open Caddy book for Practice Pines'));
  await fireEvent.press(await screen.findByLabelText('Caddy combo Long → Long'));
  await fireEvent.press(screen.getByLabelText('Select disc Destroyer for hole 1'));
  await fireEvent.changeText(
    screen.getByLabelText('Personal caddy note for hole 1'),
    'Hyzer flip right of pine.',
  );

  await fireEvent.press(screen.getByLabelText('Caddy combo Short → Short'));
  await fireEvent.press(screen.getByLabelText('Select disc Zone for hole 1'));
  await fireEvent.changeText(
    screen.getByLabelText('Personal caddy note for hole 1'),
    'Forehand approach.',
  );

  // Back to Courses -> Play Practice Pines; Player 1 auto-fills with "Jaren".
  await fireEvent.press(screen.getByLabelText('Back to courses'));
  expect(await screen.findByText('Caddy (1h)')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Play course'));
  expect(await screen.findByLabelText('Player 1 name')).toHaveProp('value', 'Jaren');
  await fireEvent.press(screen.getByLabelText('Start randomized round'));

  // Randomize Hole 1 (rng = 0.99 picks Long -> Long): displays Destroyer + Long->Long note.
  await fireEvent.press(await screen.findByLabelText('Randomize hole'));
  expect(await screen.findByText('MY CADDY BOOK · LONG → LONG')).toBeVisible();
  expect(screen.getByText('Destroyer (12 | 5 | -1 | 3)')).toBeVisible();
  expect(screen.getByText('Hyzer flip right of pine.')).toBeVisible();

  // Switch manually to Short -> Short: Caddy Book switches dynamically to Zone + Short->Short note.
  await fireEvent.press(screen.getByLabelText('Pick manually'));
  await fireEvent.press(screen.getByLabelText('Manual tee Short'));
  await fireEvent.press(screen.getByLabelText('Manual basket Short'));
  await fireEvent.press(screen.getByLabelText('Apply manual selection'));

  expect(await screen.findByText('MY CADDY BOOK · SHORT → SHORT')).toBeVisible();
  expect(screen.getByText('Zone (4 | 3 | 0 | 3)')).toBeVisible();
  expect(screen.getByText('Forehand approach.')).toBeVisible();
});

test('courses can be shared as an offline QR code and imported via course code onto another device', async () => {
  const store = memoryStore();
  let id = 0;

  // Prepare an encoded course from another device.
  const sourceCourse = cloneCourse(sampleCourse);
  sourceCourse.name = 'Cedar Creek Transfer';
  delete sourceCourse.sample;
  const { code } = encodeCourseTransfer(sourceCourse);

  await render(<ScorecardApp openStore={async () => store} newId={() => String(++id)} />);
  await fireEvent.press(await screen.findByLabelText('Courses'));

  // Open Share / QR modal for Practice Pines and confirm QR code renders cleanly.
  await fireEvent.press(await screen.findByLabelText('Share Practice Pines via QR or code'));
  expect(await screen.findByLabelText('Course QR code')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Close'));

  // Import Cedar Creek Transfer via Paste code (works identically to scanning the QR).
  await fireEvent.press(screen.getByLabelText('Import course'));
  await fireEvent.press(await screen.findByLabelText('Paste code'));
  await fireEvent.changeText(await screen.findByLabelText('Course share code'), code);
  await fireEvent.press(screen.getByLabelText('Preview course'));
  expect(await screen.findByText('Cedar Creek Transfer')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Save imported course'));

  // Imported course is persisted locally and visible on Courses.
  await waitFor(() =>
    expect(store.getCourses().map((c) => c.name)).toContain('Cedar Creek Transfer'),
  );
  expect(await screen.findByText('Cedar Creek Transfer')).toBeVisible();
});

test('bag tag league issues tags, previews and publishes cards, and applies tie-broken tag swaps', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => String(++id)} />);
  await fireEvent.press(await screen.findByLabelText('League'));
  await fireEvent.press(await screen.findByLabelText('Bag Tags'));
  await fireEvent.press(await screen.findByLabelText('Open Director bag tag setup'));

  // Issue tags 4, 5, 18, 20.
  for (const [name, tag] of [
    ['Alex', '4'],
    ['Taylor', '5'],
    ['Sam', '18'],
    ['Jordan', '20'],
  ] as const) {
    await fireEvent.changeText(screen.getByLabelText('New bag tag player name'), name);
    await fireEvent.changeText(screen.getByLabelText('Issued tag number'), tag);
    await fireEvent.press(screen.getByLabelText('Issue bag tag'));
  }

  // Check in all 4 with physical tags and generate cards.
  for (const name of ['Alex', 'Taylor', 'Sam', 'Jordan']) {
    await fireEvent.press(screen.getByLabelText(`Check in ${name} with tag`));
  }
  await fireEvent.press(screen.getByLabelText('Generate bag tag cards'));
  expect(await screen.findByText('CARD PREVIEW · NOT PUBLISHED')).toBeVisible();

  // Unpublished preview is hidden from Player view until Director publishes.
  await fireEvent.press(screen.getByLabelText('Player'));
  expect(await screen.findByText('No published bag tag cards yet')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Director'));
  await fireEvent.press(await screen.findByLabelText('Publish assignments'));
  expect(await screen.findByText('PUBLISHED TO PLAYERS')).toBeVisible();

  // Enter CONTEXT.md tie-break scores: Taylor (#5)=52, Jordan (#20)=52, Alex (#4)=55, Sam (#18)=55.
  await fireEvent.changeText(screen.getByLabelText('Round score for Alex'), '55');
  await fireEvent.changeText(screen.getByLabelText('Round score for Taylor'), '52');
  await fireEvent.changeText(screen.getByLabelText('Round score for Sam'), '55');
  await fireEvent.changeText(screen.getByLabelText('Round score for Jordan'), '52');

  expect(await screen.findByText('#5 → #4')).toBeVisible();
  expect(screen.getByText('#20 → #5')).toBeVisible();
  expect(screen.getByText('#4 → #18')).toBeVisible();
  expect(screen.getByText('#18 → #20')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Apply tag swaps & save history'));
  expect(await screen.findByText(/Applied 4 tag updates/)).toBeVisible();

  // Switch to Player view and verify Tag History reflects the swap.
  await fireEvent.press(screen.getByLabelText('Player'));
  expect(await screen.findByText('Taylor (52): #5 → #4')).toBeVisible();
  expect(screen.getByText('Jordan (52): #20 → #5')).toBeVisible();
});

test('scorekeeper claims live card, toggles My Card | League Scores preserving hole, and syncs queued offline scores', async () => {
  const store = memoryStore();
  let id = 0;
  let online = false;

  const baseSnapshot: LiveLeagueEventSnapshot = {
    id: 'evt-live-1',
    eventCode: 'HZ7K2M',
    format: 'doubles',
    title: 'Pine Ridge Doubles',
    courseId: sampleCourse.id,
    courseName: sampleCourse.name,
    courseSnapshot: sampleCourse,
    roundMode: 'fixed',
    ctpHoleIndices: [1],
    confirmedCtpWinners: {},
    status: 'live',
    updatedAt: new Date().toISOString(),
    fetchedAt: new Date().toISOString(),
    cards: [
      {
        id: 'card-1',
        cardIndex: 0,
        startingHoleIndex: 0,
        startingHoleNumber: 1,
        participants: [{ name: 'Alex & Taylor', members: ['Alex', 'Taylor'] }],
        scores: [
          {
            participantName: 'Alex & Taylor',
            strokes: 2,
            relativePar: -1,
            holesCompleted: 1,
            totalHoles: sampleCourse.holes.length,
            finished: false,
          },
        ],
        submissionVersion: 1,
        lastSubmittedAt: new Date().toISOString(),
      },
      {
        id: 'card-2',
        cardIndex: 1,
        startingHoleIndex: 1,
        startingHoleNumber: 2,
        participants: [{ name: 'Sam & Jordan', members: ['Sam', 'Jordan'] }],
        scores: [],
        submissionVersion: 0,
        lastSubmittedAt: null,
      },
    ],
    ctpReports: [],
  };

  let serverSnapshot = baseSnapshot;

  const liveClient: LiveLeagueClient = {
    configured: true,
    publishEvent: jest.fn(),
    getEvent: jest.fn(async () => {
      if (!online) throw new Error('Offline — showing cached league scores.');
      return { ...serverSnapshot, fetchedAt: new Date().toISOString() };
    }),
    claimCard: jest.fn(async (eventCode, scorekeeperCode) => {
      if (eventCode !== 'HZ7K2M' || scorekeeperCode !== 'K9P4') {
        throw new Error('Invalid code');
      }
      return {
        cardId: 'card-2',
        cardIndex: 1,
        startingHoleNumber: 2,
        snapshot: { ...serverSnapshot, fetchedAt: new Date().toISOString() },
      };
    }),
    submitCardProgress: jest.fn(async (input) => {
      if (!online) {
        throw new Error('Offline — saved locally and will sync when connectivity returns.');
      }
      serverSnapshot = {
        ...serverSnapshot,
        updatedAt: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
        cards: serverSnapshot.cards.map((card) =>
          card.id === input.cardId
            ? {
                ...card,
                scores: input.scores,
                submissionVersion: input.clientVersion,
                lastSubmittedAt: new Date().toISOString(),
              }
            : card,
        ),
      };
      return serverSnapshot;
    }),
    updateDirectorState: jest.fn(async () => serverSnapshot),
    reissueCardCode: jest.fn(async () => ({
      cardId: 'card-2',
      scorekeeperCode: 'Z8M2',
      snapshot: serverSnapshot,
    })),
    directorOverrideCardScores: jest.fn(async () => serverSnapshot),
  };

  await render(
    <ScorecardApp
      openStore={async () => store}
      liveLeagueClient={liveClient}
      newId={() => String(++id)}
    />,
  );

  // Join & claim Card 2 (Starting Hole 2) from League Player view without signing in.
  await fireEvent.press(await screen.findByLabelText('League'));
  await fireEvent.changeText(await screen.findByLabelText('Live event code'), 'hz7k2m');
  await fireEvent.changeText(screen.getByLabelText('Card scorekeeper code'), 'k9p4');
  await fireEvent.press(screen.getByLabelText('Claim and score live card'));

  // Launches scorecard on Hole 2 with My Card | League Scores toggle.
  expect(await screen.findByText(/Hole 2/)).toBeVisible();
  expect(screen.getByLabelText('My Card')).toBeVisible();
  expect(screen.getByLabelText('League Scores')).toBeVisible();

  // Record birdie on Hole 2 while offline -> stays queued locally.
  await fireEvent.press(screen.getByLabelText('Decrease Sam & Jordan strokes'));
  expect(await screen.findByLabelText(/Edit Sam & Jordan score, hole 2, \d+ strokes/)).toBeVisible();

  // Toggle to League Scores while offline -> shows provisional standings + OFFLINE · CACHED + UNSYNCED + Sync now.
  await fireEvent.press(screen.getByLabelText('League Scores'));
  expect(await screen.findByText('OFFLINE · CACHED')).toBeVisible();
  expect(screen.getByText('Alex & Taylor')).toBeVisible();
  expect(screen.getByText('Sam & Jordan')).toBeVisible();
  expect(screen.getByText('UNSYNCED')).toBeVisible();
  expect(screen.getByLabelText('Sync now (1)')).toBeVisible();

  // Toggle back to My Card -> Hole 2 and entered score are completely preserved.
  await fireEvent.press(screen.getByLabelText('My Card'));
  expect(await screen.findByLabelText(/Edit Sam & Jordan score, hole 2, \d+ strokes/)).toBeVisible();

  // Reconnect and open League Scores -> auto-flushes queued offline sync and transitions to LIVE cleanly.
  online = true;
  await fireEvent.press(screen.getByLabelText('League Scores'));
  expect(await screen.findByText('LIVE')).toBeVisible();
  expect(screen.queryByText('UNSYNCED')).toBeNull();
  expect(liveClient.submitCardProgress).toHaveBeenCalled();
});

test('signed-in user syncs and merges personal cloud backup across devices from Settings', async () => {
  const store = memoryStore();
  let id = 0;

  const remoteCourse = cloneCourse(sampleCourse);
  delete remoteCourse.sample;
  remoteCourse.id = 'remote-course-1';
  remoteCourse.name = 'Cedar Creek';

  const remotePayload: PersonalBackupPayload = {
    schemaVersion: 1,
    exportedAt: '2026-12-07T11:00:00.000Z',
    profile: {
      displayName: 'Jaren',
      bag: [
        {
          id: 'disc-cloud-1',
          name: 'Envy',
          brand: 'Axiom',
          category: 'putter',
          speed: 3,
          glide: 3,
          turn: 0,
          fade: 2,
          color: '#3B82F6',
        },
      ],
    },
    caddyBook: {
      'remote-course-1': {
        'hole-1': {
          default: {
            discIds: ['disc-cloud-1'],
            note: 'Straight putter shot at the pin',
            updatedAt: '2026-12-07T11:00:00.000Z',
          },
        },
      },
    },
    courses: [remoteCourse],
    layouts: [],
    finishedRounds: [],
    savedPriorityHoles: { 'remote-course-1': [0, 2] },
    bagTagState: createEmptyBagTagState(),
  };

  const savedPayloads: PersonalBackupPayload[] = [];
  const syncClient: PersonalSyncClient = {
    configured: true,
    fetchBackup: jest.fn(async () => ({
      revision: 1,
      updatedAt: '2026-12-07T11:00:00.000Z',
      payload: remotePayload,
    })),
    saveBackup: jest.fn(async (_session, payload) => {
      savedPayloads.push(payload);
      return {
        revision: 2,
        updatedAt: '2026-12-07T12:00:00.000Z',
        payload,
      };
    }),
  };

  const signedInSession: AuthSession = {
    accessToken: 'tok-123',
    refreshToken: 'ref-123',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    user: { id: 'user-1', email: 'jaren@example.com' },
  };
  const sessionStorage: SessionStorage = {
    load: jest.fn(async () => signedInSession),
    save: jest.fn(async () => undefined),
    clear: jest.fn(async () => undefined),
  };

  await render(
    <ScorecardApp
      openStore={async () => store}
      personalSyncClient={syncClient}
      sessionStorage={sessionStorage}
      newId={() => String(++id)}
    />,
  );

  // Open Settings and trigger 1-tap Sync & back up now.
  await fireEvent.press(await screen.findByLabelText('Open settings'));
  await fireEvent.press(await screen.findByLabelText('Sync and back up personal data'));

  expect(await screen.findByText(/Synced \(Rev 2\)/)).toBeVisible();
  expect(screen.getByText(/1 course/)).toBeVisible();
  expect(screen.getByText(/1 disc/)).toBeVisible();
  expect(screen.getByText(/1 saved caddy note/)).toBeVisible();

  // Verify course was saved locally and merged payload was pushed back to cloud.
  expect(store.getCourses().some((c) => c.name === 'Cedar Creek')).toBe(true);
  expect(savedPayloads[0]?.profile.bag.map((d) => d.name)).toEqual(['Envy']);
});

test('shows personal hole and course analytics in Caddy Book and live Scorecard', async () => {
  let id = 0;
  const newId = () => `stat-${++id}`;
  let past = createRound(['Jaren'], newId, new Date('2026-12-01T10:00:00.000Z'));
  past = setScore(past, 0, past.players[0]!.id, 2); // Birdie on Hole 1 (-1)
  past = setScore(past, 1, past.players[0]!.id, 5); // Bogey on Hole 2 (+1)
  past = setScore(past, 2, past.players[0]!.id, 3); // Par on Hole 3 (E)
  const finishedPast = finishRound(past, new Date('2026-12-01T11:00:00.000Z'));

  const store = memoryStore({ finished: [finishedPast] });
  await render(<ScorecardApp openStore={async () => store} newId={newId} />);

  // Open Courses -> Caddy Book for Practice Pines and verify Course Stats + Hole 1 History.
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('Caddy book for Practice Pines'));
  expect(await screen.findByText('YOUR COURSE STATS · SINGLES')).toBeVisible();
  expect(screen.getByText('Easiest: Hole 1 (-1.0)')).toBeVisible();
  expect(screen.getByText('Toughest: Hole 2 (+1.0)')).toBeVisible();
  expect(screen.getByText('100%')).toBeVisible();

  // Start a new fixed round and verify Hole 1 history appears right inside the live Scorecard.
  await fireEvent.press(screen.getByLabelText('Back to courses'));
  await fireEvent.press(await screen.findByLabelText('Play course'));
  await fireEvent.changeText(await screen.findByLabelText('Player 1 name'), 'Jaren');
  await fireEvent.press(screen.getByLabelText('Start randomized round'));

  expect(await screen.findByText('Avg 2.0 (-1.0) · Best 2 · 100% Birdie+')).toBeVisible();
});

test('imports a course along with bundled predefined layouts from an HC1 code', async () => {
  let id = 0;
  const newId = () => `bnd-${++id}`;
  const sourceCourse = cloneCourse(sampleCourse);
  delete sourceCourse.sample;
  sourceCourse.id = 'src-course-1';
  sourceCourse.name = 'River Bend';
  const leagueLayout = createLayoutFromCourse(sourceCourse, 'League Main', 'last', newId);
  const { code } = encodeCourseTransfer(sourceCourse, [leagueLayout]);

  const store = memoryStore();
  await render(<ScorecardApp openStore={async () => store} newId={newId} />);

  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('Import course'));
  const pasteTab = screen.queryByLabelText('Paste code');
  if (pasteTab) {
    await fireEvent.press(pasteTab);
  }
  await fireEvent.changeText(await screen.findByLabelText('Course share code'), code);
  await fireEvent.press(screen.getByLabelText('Preview course'));

  expect(await screen.findByText('River Bend')).toBeVisible();
  expect(screen.getByText('Includes 1 layout: League Main')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Save imported course'));
  await waitFor(() => {
    expect(store.getCourses().some((c) => c.name === 'River Bend')).toBe(true);
    expect(store.getLayouts().some((l) => l.name === 'League Main')).toBe(true);
  });
});

test('director saves reusable league template, archives completed doubles night, and hides pot from player archive', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => `lg-${++id}`} rng={() => 0.25} />);

  await fireEvent.press(await screen.findByLabelText('League'));
  await fireEvent.press(await screen.findByLabelText('Director'));

  // Configure buy-in $5 and CTP Hole 2, then save reusable template.
  await fireEvent.press(await screen.findByLabelText('Toggle CTP hole 2'));
  await fireEvent.changeText(screen.getByLabelText('Buy-in amount'), '5');
  await fireEvent.changeText(screen.getByLabelText('League template name'), 'Thursday Doubles');
  await fireEvent.press(screen.getByLabelText('Save league template'));
  expect(await screen.findByText('Thursday Doubles')).toBeVisible();

  // Change tonight's buy-in to $10, then reload template -> restores $5 cleanly.
  await fireEvent.changeText(screen.getByLabelText('Buy-in amount'), '10');
  await fireEvent.press(screen.getByLabelText('Load league template Thursday Doubles'));
  expect(screen.getByLabelText('Buy-in amount').props.value).toBe('5');

  // Check in 4 players, mark 3 paid ($15 pot), run draw, confirm CTP winner, and archive.
  for (const name of ['Alex', 'Taylor', 'Sam', 'Jordan']) {
    await fireEvent.changeText(screen.getByLabelText('Check-in player name'), name);
    await fireEvent.press(screen.getByLabelText('Add player to league check-in'));
  }
  const unpaidButtons = screen.getAllByLabelText('Unpaid');
  await fireEvent.press(unpaidButtons[0]!);
  await fireEvent.press(unpaidButtons[1]!);
  await fireEvent.press(unpaidButtons[2]!);

  await fireEvent.press(screen.getByLabelText('Master randomize teams & cards'));
  await fireEvent.press(await screen.findByLabelText('Confirm Hole 2 CTP winner Taylor'));
  await fireEvent.press(screen.getByLabelText('Archive league event'));

  // Director archive shows $15 pot and CTP winner.
  expect(await screen.findByText(/Past Doubles & CTP nights \(1\)/)).toBeVisible();
  expect(screen.getByText(/3\/4 paid \(\$15 pot\)/)).toBeVisible();
  expect(screen.getByText(/CTP winners: H2 Taylor/)).toBeVisible();

  // Player archive shows event and CTP winner without private buy-in/pot details.
  await fireEvent.press(screen.getByLabelText('Player'));
  expect(await screen.findByText('League archive (1)')).toBeVisible();
  expect(screen.getByText(/CTP winners: H2 Taylor/)).toBeVisible();
  expect(screen.queryByText(/\$15 pot/)).toBeNull();
});

test('director manages live controls (reissue code, score override, finalize) and scorekeeper joins via HCL1 QR', async () => {
  const store = memoryStore();
  let id = 0;

  let liveSnapshot: LiveLeagueEventSnapshot = {
    id: 'evt-ctrl-1',
    eventCode: 'HZ9M4T',
    format: 'doubles',
    title: 'Practice Pines Doubles',
    courseId: sampleCourse.id,
    courseName: sampleCourse.name,
    courseSnapshot: sampleCourse,
    roundMode: 'fixed',
    ctpHoleIndices: [],
    confirmedCtpWinners: {},
    status: 'live',
    updatedAt: new Date().toISOString(),
    fetchedAt: new Date().toISOString(),
    cards: [
      {
        id: 'card-h1',
        cardIndex: 0,
        startingHoleIndex: 0,
        startingHoleNumber: 1,
        participants: [{ name: 'Alex & Taylor', members: ['Alex', 'Taylor'] }],
        scores: [],
        submissionVersion: 0,
        lastSubmittedAt: null,
      },
    ],
    ctpReports: [],
  };

  let activeCode = 'K9P4';

  const liveClient: LiveLeagueClient = {
    configured: true,
    publishEvent: jest.fn(async () => ({
      snapshot: liveSnapshot,
      directorSecret: 'dir-sec',
      cardCodes: { 'card-h1': activeCode },
    })),
    getEvent: jest.fn(async () => liveSnapshot),
    claimCard: jest.fn(async (eventCode, scorekeeperCode) => {
      if (eventCode !== 'HZ9M4T' || scorekeeperCode !== activeCode) {
        throw new Error('Invalid or revoked code');
      }
      return {
        cardId: 'card-h1',
        cardIndex: 0,
        startingHoleNumber: 1,
        snapshot: liveSnapshot,
      };
    }),
    submitCardProgress: jest.fn(async () => liveSnapshot),
    updateDirectorState: jest.fn(async (input) => {
      liveSnapshot = {
        ...liveSnapshot,
        status: input.status ?? liveSnapshot.status,
        updatedAt: new Date().toISOString(),
        fetchedAt: new Date().toISOString(),
      };
      return liveSnapshot;
    }),
    reissueCardCode: jest.fn(async () => {
      activeCode = 'Z8M2';
      return { cardId: 'card-h1', scorekeeperCode: activeCode, snapshot: liveSnapshot };
    }),
    directorOverrideCardScores: jest.fn(async (input) => {
      liveSnapshot = {
        ...liveSnapshot,
        cards: liveSnapshot.cards.map((c) =>
          c.id === input.cardId ? { ...c, scores: input.scores, submissionVersion: c.submissionVersion + 1 } : c,
        ),
      };
      return liveSnapshot;
    }),
  };

  await render(
    <ScorecardApp
      openStore={async () => store}
      liveLeagueClient={liveClient}
      newId={() => `ctrl-${++id}`}
      rng={() => 0.1}
    />,
  );

  await fireEvent.press(await screen.findByLabelText('League'));
  await fireEvent.press(await screen.findByLabelText('Director'));

  // Check in 2 players, run draw, Go Live.
  for (const name of ['Alex', 'Taylor']) {
    await fireEvent.changeText(screen.getByLabelText('Check-in player name'), name);
    await fireEvent.press(screen.getByLabelText('Add player to league check-in'));
  }
  await fireEvent.press(screen.getByLabelText('Master randomize teams & cards'));
  await fireEvent.press(await screen.findByLabelText('Go live with doubles event'));

  expect(await screen.findByText('Hole 1 · Code K9P4')).toBeVisible();

  // Reissue card code -> updates to Z8M2 immediately.
  await fireEvent.press(screen.getByLabelText('Reissue Hole 1 scorekeeper code'));
  expect(await screen.findByText('Hole 1 · Code Z8M2')).toBeVisible();

  // Director score override.
  await fireEvent.press(screen.getByLabelText('Edit Hole 1 live scores'));
  await fireEvent.changeText(screen.getByLabelText('Director override strokes for Alex & Taylor'), '9');
  await fireEvent.changeText(screen.getByLabelText('Director override relative par for Alex & Taylor'), '-1');
  await fireEvent.press(screen.getByLabelText('Save director score correction for Hole 1'));
  expect(await screen.findByText(/Saved director score correction for Hole 1/)).toBeVisible();

  // Finalize live event.
  await fireEvent.press(screen.getByLabelText('Finalize live league event'));
  expect(await screen.findByText('FINALIZED')).toBeVisible();

  // Player scans/pastes Card QR (HCL1:HZ9M4T:Z8M2) -> claims & launches Hole 1 scorecard directly!
  await fireEvent.press(screen.getByLabelText('Player'));
  await fireEvent.press(await screen.findByLabelText('Scan live league QR code'));
  const pasteTab = screen.queryByLabelText('Paste QR code');
  if (pasteTab) {
    await fireEvent.press(pasteTab);
  }
  await fireEvent.changeText(await screen.findByLabelText('Live league QR code'), 'HCL1:HZ9M4T:Z8M2');
  await fireEvent.press(screen.getByLabelText('Join from QR code'));

  expect(await screen.findByLabelText('My Card')).toBeVisible();
  expect(screen.getByLabelText('League Scores')).toBeVisible();
});

test('history screen filters by course and format, displays score trend, and exports CSV', async () => {
  let id = 0;
  const newId = () => `hf-${++id}`;

  const courseB = cloneCourse(sampleCourse);
  delete courseB.sample;
  courseB.id = 'oak-hill';
  courseB.name = 'Oak Hill';

  let r1 = createRound(['Jaren'], newId, new Date('2026-12-01T10:00:00.000Z'));
  r1 = setScore(r1, 0, r1.players[0]!.id, 4);
  const f1 = finishRound(r1, new Date('2026-12-01T11:00:00.000Z'));

  let r2 = createRound(['Jaren'], newId, new Date('2026-12-05T10:00:00.000Z'));
  r2 = setScore(r2, 0, r2.players[0]!.id, 2);
  const f2 = finishRound(r2, new Date('2026-12-05T11:00:00.000Z'));

  let r3 = createRound(['Alex'], newId, new Date('2026-12-06T10:00:00.000Z'));
  r3 = { ...r3, course: { id: courseB.id, name: courseB.name, revision: 1 }, format: 'doubles' };
  r3 = setScore(r3, 0, r3.players[0]!.id, 3);
  const f3 = finishRound(r3, new Date('2026-12-06T11:00:00.000Z'));

  const shareSpy = jest.spyOn(Share, 'share').mockResolvedValue({ action: 'sharedAction' });
  const store = memoryStore({ finished: [f3, f2, f1] });
  await render(<ScorecardApp openStore={async () => store} newId={newId} />);

  await fireEvent.press(await screen.findByLabelText('Round history (3)'));
  expect(await screen.findByText(/SCORE TREND/)).toBeVisible();

  // Filter by Oak Hill course -> only Oak Hill remains.
  await fireEvent.press(screen.getByLabelText('Filter history course Oak Hill'));
  expect(screen.queryByLabelText('View saved scorecard for Practice Pines')).toBeNull();
  expect(screen.getByLabelText('View saved scorecard for Oak Hill')).toBeVisible();

  // Export CSV triggers Share with CSV header.
  await fireEvent.press(screen.getByLabelText('Export round history CSV'));
  expect(shareSpy).toHaveBeenCalledWith(
    expect.objectContaining({
      message: expect.stringContaining('Date,Course,Format,Mode,Player'),
    }),
  );
  shareSpy.mockRestore();
});

test('plays a live Skins side game with carry-over and tracks League Ace Pot payout', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => `sg-${++id}`} />);

  // Start a 2-player fixed round with $5/skin Skins side game.
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('Play course'));
  await fireEvent.press(await screen.findByLabelText('Fixed layout'));
  await fireEvent.press(screen.getByLabelText('Skins'));
  await fireEvent.changeText(await screen.findByLabelText('Skin value'), '5');
  await fireEvent.changeText(screen.getByLabelText('Player 1 name'), 'Alex');
  await fireEvent.press(screen.getByLabelText('Add player'));
  await fireEvent.changeText(screen.getByLabelText('Player 2 name'), 'Taylor');
  await fireEvent.press(screen.getByLabelText('Start fixed round'));

  // Hole 1: both shoot Par -> pushed (2 skins on the line!).
  await fireEvent.press(await screen.findByLabelText('Quick par for Alex, currently unplayed'));
  await fireEvent.press(screen.getByLabelText('Quick par for Taylor, currently unplayed'));
  expect(await screen.findByText(/2 skins on the line \(1 pushed\)/)).toBeVisible();

  // Hole 2: Alex shoots Birdie, Taylor shoots Par -> Alex wins 2 skins ($10).
  await fireEvent.press(screen.getByLabelText('Next hole'));
  await fireEvent.press(await screen.findByLabelText('Decrease Alex strokes'));
  await fireEvent.press(screen.getByLabelText('Quick par for Taylor, currently unplayed'));
  expect(await screen.findByText(/Alex: 2 \(\$10\)/)).toBeVisible();

  // Open League -> Director, add $5 to Ace Pot, record Ace payout for Alex.
  await fireEvent.press(screen.getByLabelText('League'));
  await fireEvent.press(await screen.findByLabelText('Director'));
  await fireEvent.press(await screen.findByLabelText('Add 5 to Ace Pot'));
  expect(await screen.findByText('$5')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Record Ace payout'));
  await fireEvent.changeText(await screen.findByLabelText('Ace winner name'), 'Alex');
  await fireEvent.changeText(screen.getByLabelText('Ace hole number'), '3');
  await fireEvent.press(screen.getByLabelText('Confirm Ace pot payout'));

  expect((await screen.findAllByText(/Alex hit an Ace on Hole 3/)).length).toBeGreaterThanOrEqual(1);
  expect(screen.getByText('$0')).toBeVisible();
});

test('director randomly assigns a Bonus Ace Hole shown to players and on the live scorecard', async () => {
  const store = memoryStore();
  let id = 0;

  // rng=0 draws Hole 1 (index 0) as the Bonus Ace Hole.
  await render(<ScorecardApp openStore={async () => store} newId={() => `ba-${++id}`} rng={() => 0} />);

  await fireEvent.press(await screen.findByLabelText('League'));
  await fireEvent.press(await screen.findByLabelText('Director'));

  await fireEvent.press(await screen.findByLabelText('Add 5 to Ace Pot'));
  await fireEvent.press(screen.getByLabelText('Add 5 to Bonus Ace Pot'));
  await fireEvent.press(screen.getByLabelText('Randomize bonus ace hole'));

  expect(await screen.findByText('Hole 1 · +$5 bonus')).toBeVisible();

  // Check in 2 players, run draw, and verify Player view displays the Bonus Ace Hole banner.
  for (const name of ['Alex', 'Taylor']) {
    await fireEvent.changeText(screen.getByLabelText('Check-in player name'), name);
    await fireEvent.press(screen.getByLabelText('Add player to league check-in'));
  }
  await fireEvent.press(screen.getByLabelText('Master randomize teams & cards'));

  await fireEvent.press(screen.getByLabelText('Player'));
  expect(await screen.findByText('★ BONUS ACE HOLE · HOLE 1')).toBeVisible();

  // Launch Hole 1 scorecard and verify live ★ BONUS ACE POT HOLE banner appears.
  await fireEvent.press(screen.getByLabelText('Start Hole 1 scorecard'));
  expect(await screen.findByText('★ BONUS ACE POT HOLE')).toBeVisible();
});

test('creator publishes official course layouts and downloading a shared course pulls its layouts automatically', async () => {
  let id = 0;
  const newId = () => `cl-${++id}`;
  const sharedCourse = cloneCourse(sampleCourse);
  delete sharedCourse.sample;
  sharedCourse.id = 'shared-course-9';
  sharedCourse.name = 'Pine Crest';
  sharedCourse.origin = 'shared';
  sharedCourse.creatorId = 'creator-1';

  const officialLayout = createLayoutFromCourse(sharedCourse, 'Tournament Longs', 'last', newId);

  const cloud: CloudClient = {
    configured: true,
    requestEmailOtp: jest.fn(),
    verifyEmailOtp: jest.fn(),
    refreshSession: jest.fn(),
    signOut: jest.fn(),
    searchSharedCourses: jest.fn(async () => [
      {
        id: sharedCourse.id,
        creatorId: 'creator-1',
        name: sharedCourse.name,
        city: 'Austin',
        region: 'TX',
        country: 'US',
        locationNote: '',
        revision: 1,
        intendedHoleCount: 3,
        updatedAt: sharedCourse.updatedAt,
      },
    ]),
    downloadSharedCourse: jest.fn(async () => sharedCourse),
    publishSharedCourse: jest.fn(async () => sharedCourse),
    submitCourseReport: jest.fn(),
    listCreatorReports: jest.fn(async () => []),
    resolveCourseReport: jest.fn(),
    listSharedCourseLayouts: jest.fn(async () => [officialLayout]),
    publishSharedCourseLayout: jest.fn(async (_session, layout) => layout),
  };

  const creatorSession: AuthSession = {
    accessToken: 'tok',
    refreshToken: 'ref',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    user: { id: 'creator-1', email: 'creator@example.com' },
  };
  const sessionStorage: SessionStorage = {
    load: jest.fn(async () => creatorSession),
    save: jest.fn(async () => undefined),
    clear: jest.fn(async () => undefined),
  };

  const store = memoryStore();
  await render(
    <ScorecardApp
      openStore={async () => store}
      cloudClient={cloud}
      sessionStorage={sessionStorage}
      newId={newId}
    />,
  );

  // Download shared course from Cloud -> automatically downloads + saves its official layout!
  await fireEvent.press(await screen.findByLabelText('Shared courses & sign-in'));
  await fireEvent.press(await screen.findByLabelText('Search shared courses'));
  await fireEvent.press(await screen.findByLabelText('Save Pine Crest for offline play'));
  expect(
    await screen.findByText(/Saved Pine Crest \(Rev 1\) \+ 1 official layout for full offline play/),
  ).toBeVisible();

  // Go to Courses -> creator sees Publish layouts action and can publish official layouts cleanly.
  await fireEvent.press(screen.getByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('Publish official layouts for Pine Crest'));
  expect(await screen.findByText('Published 1 official layout for Pine Crest.')).toBeVisible();
  expect(cloud.publishSharedCourseLayout).toHaveBeenCalledTimes(1);
});

test('tracks optional Fairway, C1/C2 putt, and OB stats on scorecard and displays them in History & Caddy Book', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => `ts-ui-${++id}`} />);

  // Start a fixed round without stats enabled initially -> verify stat chips are hidden cleanly.
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('Play course'));
  await fireEvent.press(await screen.findByLabelText('Fixed layout'));
  await fireEvent.changeText(screen.getByLabelText('Player 1 name'), 'Jaren');
  await fireEvent.press(screen.getByLabelText('Start fixed round'));

  expect(screen.queryByLabelText(/Fairway for Jaren/)).toBeNull();

  // Toggle Stats on mid-round and log Fairway hit, C1 made, OB +1, and Par on Hole 1.
  await fireEvent.press(await screen.findByLabelText('Toggle throw and putting stats'));
  await fireEvent.press(await screen.findByLabelText('Quick par for Jaren, currently unplayed'));
  await fireEvent.press(screen.getByLabelText('Fairway for Jaren, unset'));
  await fireEvent.press(screen.getByLabelText('Circle 1 putt for Jaren, unset'));
  await fireEvent.press(screen.getByLabelText('OB penalties for Jaren, 0'));

  expect(await screen.findByLabelText('Fairway for Jaren, hit')).toBeVisible();
  expect(screen.getByLabelText('Circle 1 putt for Jaren, made')).toBeVisible();
  expect(screen.getByLabelText('OB penalties for Jaren, 1')).toBeVisible();

  // Finish round and open saved scorecard in Round History.
  await fireEvent.press(screen.getByLabelText('Finish round'));
  await fireEvent.press(await screen.findByLabelText('Confirm finish round'));
  await fireEvent.press(await screen.findByLabelText('View saved scorecard for Practice Pines'));

  expect(await screen.findByText('FWY 100% (1/1)')).toBeVisible();
  expect(screen.getByText('C1 100% (1/1)')).toBeVisible();
  expect(screen.getByText('OB 1')).toBeVisible();
  expect(screen.getByText(/FWY ✓ C1 ✓ OB \+1/)).toBeVisible();

  // Check Caddy Book course summary shows the tracked course stats too.
  await fireEvent.press(screen.getByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('Caddy book for Practice Pines'));
  expect(await screen.findByText('FWY 100% (1/1)')).toBeVisible();
  expect(screen.getByText('C1 100% (1/1)')).toBeVisible();
  expect(screen.getByText('OB 1')).toBeVisible();
});

test('director creates a league season, loads checked-in players, records a week, and players view standings', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => `sn-ui-${++id}`} />);

  // Check in Alex and Taylor on League -> Director first so Load tonight's league pulls them.
  await fireEvent.press(await screen.findByLabelText('League'));
  await fireEvent.press(await screen.findByLabelText('Director'));
  for (const name of ['Alex', 'Taylor']) {
    await fireEvent.changeText(screen.getByLabelText('Check-in player name'), name);
    await fireEvent.press(screen.getByLabelText('Add player to league check-in'));
  }

  // Switch to Season mode, create season, and load tonight's checked-in players.
  await fireEvent.press(screen.getByLabelText('Season'));
  await fireEvent.changeText(await screen.findByLabelText('New season name'), '2026 Club Series');
  await fireEvent.press(screen.getByLabelText('Create league season'));
  expect(await screen.findByText('2026 Club Series (0 players)')).toBeVisible();

  await fireEvent.press(screen.getByLabelText("Load players from tonight's league"));
  await fireEvent.changeText(await screen.findByLabelText('Week score for Alex'), '48');
  await fireEvent.changeText(screen.getByLabelText('Week score for Taylor'), '51');
  await fireEvent.press(screen.getByLabelText('Toggle CTP bonus for Taylor'));
  await fireEvent.press(screen.getByLabelText('Save week to season standings'));

  // Default rules: 2 attend + 10 for 1st = 12 pts (Alex); 2 attend + 7 for 2nd + 1 CTP = 10 pts (Taylor).
  expect(await screen.findByText('12 pts')).toBeVisible();
  expect(screen.getByText('10 pts')).toBeVisible();

  // Switch to Player view and confirm standings leaderboard is visible cleanly.
  await fireEvent.press(screen.getByLabelText('Player'));
  expect(await screen.findByText('SEASON LEADERBOARD')).toBeVisible();
  expect(screen.getByText('2026 Club Series (2 players)')).toBeVisible();
  expect(screen.getByText('12 pts')).toBeVisible();
});

test('auto-calculates player handicaps from finished rounds and ranks season week by Net score', async () => {
  let id = 0;
  const newId = () => `hc-ui-${++id}`;

  // Seed one finished singles round for Alex (+5 -> 80% = +4 HCP) and Taylor (E -> 0 HCP).
  let past = createRound(['Alex', 'Taylor'], newId, new Date('2026-12-01T10:00:00.000Z'));
  const alexId = past.players[0]!.id;
  const taylorId = past.players[1]!.id;
  past = setScore(past, 0, alexId, 5);
  past = setScore(past, 1, alexId, 5);
  past = setScore(past, 2, alexId, 5); // 15 vs par 10 => +5 => HCP +4
  past = setScore(past, 0, taylorId, 3);
  past = setScore(past, 1, taylorId, 4);
  past = setScore(past, 2, taylorId, 3); // 10 vs par 10 => E => HCP 0
  const finishedPast = finishRound(past, new Date('2026-12-01T11:00:00.000Z'));

  const store = memoryStore({ finished: [finishedPast] });
  await render(<ScorecardApp openStore={async () => store} newId={newId} />);

  await fireEvent.press(await screen.findByLabelText('League'));
  await fireEvent.press(await screen.findByLabelText('Director'));
  await fireEvent.press(screen.getByLabelText('Season'));

  // Verify auto-calculated Handicap Sheet displays HCP +4 for Alex and HCP 0 for Taylor.
  expect(await screen.findByText('HCP +4')).toBeVisible();
  expect(screen.getByText('HCP 0')).toBeVisible();

  // Create season, enable Net HCP scoring, add Alex & Taylor (HCP auto-fills!), and save week.
  await fireEvent.changeText(screen.getByLabelText('New season name'), 'Handicap League');
  await fireEvent.press(screen.getByLabelText('Create league season'));

  await fireEvent.press(await screen.findByLabelText('Edit season point rules'));
  await fireEvent.press(screen.getByLabelText('Toggle handicap net scoring for season'));
  await fireEvent.press(screen.getByLabelText('Save season point rules'));

  for (const name of ['Alex', 'Taylor']) {
    await fireEvent.changeText(screen.getByLabelText('Add season week player'), name);
    await fireEvent.press(screen.getByLabelText('Add player to season week'));
  }

  // Alex shoots 53 gross (HCP 4 -> Net 49), Taylor shoots 50 gross (HCP 0 -> Net 50) -> Alex wins 1st (12 pts)!
  await fireEvent.changeText(await screen.findByLabelText('Week score for Alex'), '53');
  await fireEvent.changeText(screen.getByLabelText('Week score for Taylor'), '50');
  expect(await screen.findByText(/#1 · Net 49 · \+12 pts/)).toBeVisible();
  expect(screen.getByText(/#2 · Net 50 · \+9 pts/)).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Save week to season standings'));
  expect(await screen.findByText('12 pts')).toBeVisible();
  expect(screen.getByText('9 pts')).toBeVisible();
});

test('adds a latecomer with skipped prior holes, renames, and drops a player mid-round on the scorecard', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => `mr-ui-${++id}`} />);

  // Start a 2-player fixed round (Alex, Taylor), score Hole 1, and move to Hole 2.
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('Play course'));
  await fireEvent.press(await screen.findByLabelText('Fixed layout'));
  await fireEvent.changeText(screen.getByLabelText('Player 1 name'), 'Alex');
  await fireEvent.press(screen.getByLabelText('Add player'));
  await fireEvent.changeText(screen.getByLabelText('Player 2 name'), 'Taylor');
  await fireEvent.press(screen.getByLabelText('Start fixed round'));

  await fireEvent.press(await screen.findByLabelText('Quick par for Alex, currently unplayed'));
  await fireEvent.press(screen.getByLabelText('Next hole'));

  // Open Manage card players modal on Hole 2 -> add latecomer Sam (prior hole auto-skipped), rename Taylor -> Tay, remove Alex.
  await fireEvent.press(await screen.findByLabelText('Manage card players'));
  await fireEvent.changeText(await screen.findByLabelText('Latecomer player name'), 'Sam');
  await fireEvent.press(screen.getByLabelText('Add player mid-round'));

  await fireEvent.press(await screen.findByLabelText('Start renaming Taylor'));
  await fireEvent.changeText(await screen.findByLabelText('Rename Taylor'), 'Tay');
  await fireEvent.press(screen.getByLabelText('Save rename for Taylor'));

  await fireEvent.press(await screen.findByLabelText('Remove Alex from round'));
  await fireEvent.press(screen.getByLabelText('Close manage card players'));

  // Scorecard now shows Tay and Sam (with 1 skipped hole for Sam), and Alex is gone.
  expect(await screen.findByLabelText('Edit Tay score, hole 2, unplayed')).toBeVisible();
  expect(screen.getByLabelText('Edit Sam score, hole 2, unplayed')).toBeVisible();
  expect(screen.getByText(/1 skipped/)).toBeVisible();
  expect(screen.queryByLabelText(/Edit Alex score/)).toBeNull();
});

test('director sets up a seeded single-elim 1v1 putting bracket, logs frames, crowns champion, and hides buy-in from players', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => `pl-ui-${++id}`} />);

  await fireEvent.press(await screen.findByLabelText('League'));
  await fireEvent.press(await screen.findByLabelText('Director'));
  await fireEvent.press(screen.getByLabelText('Putting'));

  // Configure Single Elim, Seeded, First to 11, $5 buy-in, check in 2 players.
  await fireEvent.press(await screen.findByLabelText('Single Elim'));
  await fireEvent.press(screen.getByLabelText('Seeded order'));
  await fireEvent.press(screen.getByLabelText('Set putting target 11 points'));
  await fireEvent.changeText(screen.getByLabelText('Putting league buy-in'), '5');

  for (const name of ['Alex', 'Taylor']) {
    await fireEvent.changeText(screen.getByLabelText('Putting player name'), name);
    await fireEvent.press(screen.getByLabelText('Add player to putting league'));
  }
  await fireEvent.press(screen.getByLabelText('Toggle paid for Alex'));
  await fireEvent.press(screen.getByLabelText('Toggle paid for Taylor'));
  expect(await screen.findByText('2/2 paid ($10 pot)')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Generate putting bracket'));
  expect(await screen.findByText('CHAMPIONSHIP FINAL')).toBeVisible();

  // Score a frame (Alex makes 2 -> +3 pts, Taylor makes 1 -> +1 pt), then advance Alex as Champion.
  await fireEvent.press(screen.getByLabelText('Score Championship Final'));
  await fireEvent.press(await screen.findByLabelText('Alex made 2'));
  await fireEvent.press(screen.getByLabelText('Taylor made 1'));
  await fireEvent.press(screen.getByLabelText('Log putting frame for Championship Final'));
  expect(await screen.findByText('FRAME 1')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Advance Alex in Championship Final'));
  expect(await screen.findByText('★ PUTTING LEAGUE CHAMPION')).toBeVisible();

  // Archive night -> Director sees pot on the archived night, Player archive hides private pot.
  await fireEvent.press(screen.getByLabelText('Archive completed putting bracket'));
  expect(await screen.findByText(/Champion: Alex .* 2\/2 paid \(\$10 pot\)/)).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Player'));
  expect(await screen.findByText('Past putting nights (1)')).toBeVisible();
  expect(screen.getByText(/Champion: Alex/)).toBeVisible();
  expect(screen.queryByText(/\$10 pot/)).toBeNull();
});

test('edits hole distance and elevation in Course Editor and displays them on Scorecard and Caddy Book', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => `de-ui-${++id}`} />);

  // Create a 1-hole course in meters with 95 m Downhill.
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('+ New course'));
  await fireEvent.changeText(await screen.findByLabelText('Course name'), 'Ridgeway Park');
  await fireEvent.press(screen.getByLabelText('Meters (m)'));
  await fireEvent.changeText(screen.getByLabelText('Custom hole count'), '1');
  await fireEvent.press(screen.getByLabelText('Set count'));
  await fireEvent.press(screen.getByLabelText('Next: Configure holes'));

  await fireEvent.changeText(await screen.findByLabelText('Hole 1 default distance'), '95');
  await fireEvent.press(screen.getByLabelText('Hole 1 elevation downhill'));
  await fireEvent.press(screen.getByLabelText('Preset: Single'));
  await fireEvent.press(screen.getByLabelText('Review & save'));
  await fireEvent.press(await screen.findByLabelText('Save course'));

  // Open Caddy Book -> confirms Par 3 · 95 m · ↘ Downhill.
  await fireEvent.press(await screen.findByLabelText('Caddy book for Ridgeway Park'));
  expect(await screen.findByText('Par 3 · 95 m · ↘ Downhill')).toBeVisible();

  // Start a fixed round -> Scorecard target card displays 95 m · ↘ Downhill.
  await fireEvent.press(screen.getByLabelText('Back to courses'));
  const playButtons = await screen.findAllByLabelText('Play course');
  await fireEvent.press(playButtons[playButtons.length - 1]!);
  await fireEvent.press(await screen.findByLabelText('Fixed layout'));
  await fireEvent.changeText(screen.getByLabelText('Player 1 name'), 'Jaren');
  await fireEvent.press(screen.getByLabelText('Start fixed round'));

  expect(await screen.findByText('95 m · ↘ Downhill')).toBeVisible();
});

test('Scorecard shows ghost Par preview on unplayed holes and supports 1-tap Rest Par', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => `gp-${++id}`} />);

  await fireEvent.press(await screen.findByLabelText('Play Practice Pines'));
  await fireEvent.press(await screen.findByLabelText('Fixed layout'));
  await fireEvent.changeText(screen.getByLabelText('Player 1 name'), 'Alex');
  await fireEvent.press(screen.getByLabelText('Add player'));
  await fireEvent.changeText(screen.getByLabelText('Player 2 name'), 'Taylor');
  await fireEvent.press(screen.getByLabelText('Start fixed round'));

  // Both players start unplayed with ghost Par preview and "All Par" chip visible.
  expect(await screen.findAllByText('PAR')).toHaveLength(2);
  expect(screen.getByText('All Par')).toBeVisible();

  // Score Alex with minus -> Birdie (2). Header chip updates to "Rest Par".
  await fireEvent.press(screen.getByLabelText('Decrease Alex strokes'));
  expect(await screen.findByText('Rest Par')).toBeVisible();
  expect(screen.getAllByText('PAR')).toHaveLength(1);

  // Tap Rest Par -> Taylor receives Par (3), Alex keeps 2, and chip hides.
  await fireEvent.press(screen.getByLabelText('Set all unscored players to par'));
  expect(screen.queryByLabelText('Set all unscored players to par')).toBeNull();
  expect(screen.queryByText('PAR')).toBeNull();
  expect(await screen.findByText('-1')).toBeVisible();
  expect(screen.getByText('E')).toBeVisible();
});

test('customizes scorecard layout presets, card visibility, collapsible bars, and card order with persistence', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => `sl-${++id}`} />);

  await fireEvent.press(await screen.findByLabelText('Play Practice Pines'));
  await fireEvent.press(await screen.findByLabelText('Fixed layout'));
  await fireEvent.changeText(screen.getByLabelText('Player 1 name'), 'Alex');
  await fireEvent.press(screen.getByLabelText('Add player'));
  await fireEvent.changeText(screen.getByLabelText('Player 2 name'), 'Taylor');
  await fireEvent.press(screen.getByLabelText('Start fixed round'));

  // Default Score First shows Hole Rules, Caddy note chip, and Tee Order.
  expect(await screen.findByText('PLAY PROCEDURE')).toBeVisible();
  expect(screen.getByText('TEE ORDER')).toBeVisible();

  // Open Layout modal and choose "Scores at Top" preset.
  await fireEvent.press(screen.getByLabelText('Customize scorecard layout'));
  await fireEvent.press(await screen.findByLabelText('Layout preset Scores at Top'));
  await fireEvent.press(screen.getByLabelText('Done'));

  // Compact target bar & collapsed rules/caddy bars now appear instead of full cards.
  expect(await screen.findByLabelText('Expand hole target Short to Short')).toBeVisible();
  expect(screen.getByLabelText('Expand hole rules and OB')).toBeVisible();
  expect(screen.getByLabelText('Expand My Caddy Book')).toBeVisible();
  expect(screen.queryByText('PLAY PROCEDURE')).toBeNull();

  // Tap collapsed Hole Rules bar to peek inline without changing saved preference.
  await fireEvent.press(screen.getByLabelText('Expand hole rules and OB'));
  expect(await screen.findByText('PLAY PROCEDURE')).toBeVisible();

  // Open Layout modal again -> hide Caddy Book & Tee Order, then persist check.
  await fireEvent.press(screen.getByLabelText('Customize scorecard layout'));
  await fireEvent.press(await screen.findByLabelText('My Caddy Book: Hide'));
  await fireEvent.press(screen.getByLabelText('Toggle tee order honors bar'));
  await fireEvent.press(screen.getByLabelText('Done'));

  expect(screen.queryByLabelText('Expand My Caddy Book')).toBeNull();
  expect(screen.queryByText('TEE ORDER')).toBeNull();

  // Confirm layout preference persisted and shows in Settings.
  await waitFor(async () => {
    const raw = await store.getPreference('scorecard_layout_v1');
    expect(raw).toContain('"caddyBook":"hide"');
    expect(raw).toContain('"showTeeOrder":false');
    expect(raw).toContain('"order":["scores"');
  });

  await fireEvent.press(screen.getByLabelText('Open settings'));
  expect(await screen.findByText('Scoring screen layout')).toBeVisible();
  expect(screen.getByText(/Custom · Scorecard first · 2 hidden/)).toBeVisible();
});

test('Settings supports 2-step in-app cloud account deletion while preserving local offline data', async () => {
  const store = memoryStore();
  let storedSession: AuthSession | null = {
    accessToken: 'tok-del',
    refreshToken: 'ref-del',
    expiresAt: Math.floor(Date.now() / 1000) + 3600,
    user: { id: 'u-del', email: 'player@example.com' },
  };
  const sessionStorage: SessionStorage = {
    load: jest.fn(async () => storedSession),
    save: jest.fn(async (s: AuthSession) => {
      storedSession = s;
    }),
    clear: jest.fn(async () => {
      storedSession = null;
    }),
  };
  const deleteAccount = jest.fn(async () => undefined);
  const cloudClient: CloudClient = {
    configured: true,
    requestEmailOtp: jest.fn(async () => undefined),
    verifyEmailOtp: jest.fn(async () => storedSession!),
    refreshSession: jest.fn(async (s) => s),
    signOut: jest.fn(async () => undefined),
    deleteAccount,
    searchSharedCourses: jest.fn(async () => []),
    downloadSharedCourse: jest.fn(async () => sampleCourse),
    publishSharedCourse: jest.fn(async (_s, c) => c),
    submitCourseReport: jest.fn(async () => ({
      id: 'r1',
      courseId: sampleCourse.id,
      holeNumber: null,
      reporterId: 'u-del',
      note: 'n',
      status: 'open' as const,
      createdAt: new Date().toISOString(),
      resolvedAt: null,
    })),
    listCreatorReports: jest.fn(async () => []),
    resolveCourseReport: jest.fn(async () => ({
      id: 'r1',
      courseId: sampleCourse.id,
      holeNumber: null,
      reporterId: 'u-del',
      note: 'n',
      status: 'resolved' as const,
      createdAt: new Date().toISOString(),
      resolvedAt: new Date().toISOString(),
    })),
  };

  await render(
    <ScorecardApp
      openStore={async () => store}
      cloudClient={cloudClient}
      sessionStorage={sessionStorage}
    />,
  );

  await fireEvent.press(await screen.findByLabelText('Open settings'));
  expect(await screen.findByText('Signed in as player@example.com')).toBeVisible();

  // First tap reveals confirmation; Cancel keeps account signed in.
  await fireEvent.press(screen.getByLabelText('Delete cloud account'));
  expect(await screen.findByLabelText('Confirm delete cloud account')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Cancel delete cloud account'));
  expect(deleteAccount).not.toHaveBeenCalled();

  // Confirm permanently deletes cloud account and clears session without wiping local data.
  await fireEvent.press(screen.getByLabelText('Delete cloud account'));
  await fireEvent.press(await screen.findByLabelText('Confirm delete cloud account'));

  await waitFor(() => expect(deleteAccount).toHaveBeenCalledTimes(1));
  expect(await screen.findByText(/Cloud account and cloud backup permanently deleted/i)).toBeVisible();
  expect(storedSession).toBeNull();
});

test('marks tee-to-basket combinations unplayable in Course Editor and enforces them in Caddy Book and Scorecard', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => `up-ui-${++id}`} />);

  // Create a 1-hole course with Short/Long tees & Short/Long baskets; disable Short->Long and Long->Short.
  await fireEvent.press(await screen.findByLabelText('Courses'));
  await fireEvent.press(await screen.findByLabelText('+ New course'));
  await fireEvent.changeText(await screen.findByLabelText('Course name'), 'Split Fairway Park');
  await fireEvent.changeText(screen.getByLabelText('Custom hole count'), '1');
  await fireEvent.press(screen.getByLabelText('Set count'));
  await fireEvent.press(screen.getByLabelText('Next: Configure holes'));

  await fireEvent.press(await screen.findByLabelText('Preset: Short/Long'));
  expect(await screen.findByText('4/4 playable')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Toggle playability for Short to Long'));
  await fireEvent.press(screen.getByLabelText('Toggle playability for Long to Short'));
  expect(await screen.findByText('2/4 playable')).toBeVisible();

  await fireEvent.press(screen.getByLabelText('Review & save'));
  await fireEvent.press(screen.getByLabelText('Save course'));

  // Caddy Book only shows the 2 playable combinations (Short -> Short & Long -> Long).
  await fireEvent.press(await screen.findByLabelText('Caddy book for Split Fairway Park'));
  expect(await screen.findByLabelText('Caddy combo Short → Short')).toBeVisible();
  expect(screen.getByLabelText('Caddy combo Long → Long')).toBeVisible();
  expect(screen.queryByLabelText('Caddy combo Short → Long')).toBeNull();
  expect(screen.queryByLabelText('Caddy combo Long → Short')).toBeNull();

  // Start a Fixed round -> opens on Short -> Short; Manual picker disables Short->Long and auto-switches basket when choosing Long tee.
  await fireEvent.press(screen.getByLabelText('Back to courses'));
  const playButtons = await screen.findAllByLabelText('Play course');
  await fireEvent.press(playButtons[playButtons.length - 1]!);
  await fireEvent.press(await screen.findByLabelText('Fixed layout'));
  await fireEvent.changeText(screen.getByLabelText('Player 1 name'), 'Jaren');
  await fireEvent.press(screen.getByLabelText('Start fixed round'));

  await fireEvent.press(await screen.findByLabelText('Pick manually'));
  expect(await screen.findByLabelText('Manual basket Long (unplayable)')).toBeDisabled();
  await fireEvent.press(screen.getByLabelText('Manual tee Long'));
  expect(await screen.findByLabelText('Manual basket Short (unplayable)')).toBeDisabled();
  await fireEvent.press(screen.getByLabelText('Apply manual selection'));
  expect(await screen.findByLabelText('Target Long to Long, tap to pick manually')).toBeVisible();
});

test('pre-rolls a full random layout with shareable multi-card code, saves it as a layout, and allows in-round rerolls', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => `pr-ui-${++id}`} rng={() => 0.5} />);

  await fireEvent.press(await screen.findByLabelText('Play Practice Pines'));
  await fireEvent.press(await screen.findByLabelText('Pre-roll all'));

  // Enter another card's shared code offline and apply it.
  await fireEvent.changeText(await screen.findByLabelText('Shared random layout code'), 'k7m3p9');
  await fireEvent.press(screen.getByLabelText('Apply shared random layout code'));
  expect(await screen.findByText('SHARED LAYOUT CODE · #K7M3P9')).toBeVisible();

  // Save the pre-rolled layout directly to the course for reuse.
  await fireEvent.press(screen.getByLabelText('Save pre-rolled layout to course'));
  await waitFor(() => expect(store.getLayouts().map((l) => l.name)).toContain('Random #K7M3P9'));

  // Start the pre-rolled round -> Scorecard opens with Hole 1 already drawn and Reroll hole available.
  await fireEvent.changeText(screen.getByLabelText('Player 1 name'), 'Jaren');
  await fireEvent.press(screen.getByLabelText('Start pre-rolled round'));

  expect(await screen.findByText('RANDOM #K7M3P9 · PRACTICE PINES')).toBeVisible();
  expect(screen.getByLabelText('Reroll hole')).toBeVisible();
  expect(screen.getByLabelText('Pick manually')).toBeVisible();
});

test('entering a locked -L layout code locks the round so separate cards cannot reroll or change holes', async () => {
  const store = memoryStore();
  let id = 0;

  await render(<ScorecardApp openStore={async () => store} newId={() => `lk-ui-${++id}`} rng={() => 0.5} />);

  await fireEvent.press(await screen.findByLabelText('Play Practice Pines'));
  await fireEvent.press(await screen.findByLabelText('Pre-roll all'));

  // Entering Card 1's locked "-L" code automatically turns Lock layout ON and hides per-hole reroll buttons.
  await fireEvent.changeText(await screen.findByLabelText('Shared random layout code'), 'K7M3P9-L');
  await fireEvent.press(screen.getByLabelText('Apply shared random layout code'));
  expect(await screen.findByText('SHARED LAYOUT CODE · #K7M3P9-L')).toBeVisible();
  expect(screen.queryByLabelText('Reroll pre-rolled hole 1')).toBeNull();

  // Start round -> Scorecard locks out Reroll hole and Pick manually.
  await fireEvent.changeText(screen.getByLabelText('Player 1 name'), 'Jaren');
  await fireEvent.press(screen.getByLabelText('Start pre-rolled round'));

  expect(await screen.findByText('RANDOM #K7M3P9 🔒 · PRACTICE PINES')).toBeVisible();
  expect(screen.getByText('🔒 LAYOUT LOCKED · SAME TARGETS FOR ALL CARDS')).toBeVisible();
  expect(screen.queryByLabelText('Reroll hole')).toBeNull();
  expect(screen.queryByLabelText('Pick manually')).toBeNull();
});

test('Android hardware back button steps back through screens and only exits on Home', async () => {
  let backCallback: (() => boolean | null | undefined) | null = null;
  const spy = jest.spyOn(BackHandler, 'addEventListener').mockImplementation((eventName, handler) => {
    if (eventName === 'hardwareBackPress') {
      backCallback = () => handler(undefined as never);
    }
    return { remove: jest.fn() };
  });

  try {
    const store = memoryStore();
    await render(<ScorecardApp openStore={async () => store} />);
    await screen.findByText('Quick play & planning');

    // Navigate Home -> Courses -> Caddy Book -> Settings -> My Disc Bag.
    await fireEvent.press(screen.getByLabelText('Courses'));
    expect(await screen.findByLabelText('+ New course')).toBeVisible();

    await fireEvent.press(screen.getByLabelText('Caddy book for Practice Pines'));
    expect(await screen.findByText('Tee → Basket combo')).toBeVisible();

    await fireEvent.press(screen.getByLabelText('Open settings'));
    expect(await screen.findByText('Scoring screen layout')).toBeVisible();

    await fireEvent.press(screen.getByLabelText('Manage disc bag from settings'));
    expect(await screen.findByText('My Disc Bag (0)')).toBeVisible();

    // Back 1: My Disc Bag -> Settings.
    let handled: boolean | null | undefined;
    await act(async () => {
      handled = backCallback?.();
    });
    expect(handled).toBe(true);
    expect(await screen.findByText('Scoring screen layout')).toBeVisible();

    // Back 2: Settings -> Caddy Book.
    await act(async () => {
      handled = backCallback?.();
    });
    expect(handled).toBe(true);
    expect(await screen.findByText('Tee → Basket combo')).toBeVisible();

    // Back 3: Caddy Book -> Courses.
    await act(async () => {
      handled = backCallback?.();
    });
    expect(handled).toBe(true);
    expect(await screen.findByLabelText('+ New course')).toBeVisible();

    // Back 4: Courses -> Home.
    await act(async () => {
      handled = backCallback?.();
    });
    expect(handled).toBe(true);
    expect(await screen.findByText('Quick play & planning')).toBeVisible();

    // Back 5 on Home: returns false so Android exits/minimizes normally.
    await act(async () => {
      handled = backCallback?.();
    });
    expect(handled).toBe(false);
  } finally {
    spy.mockRestore();
  }
});
