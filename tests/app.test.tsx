import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { ScorecardApp } from '../App';
import { sampleCourse, type Course } from '../src/course';
import { createLayoutFromCourse, type PredefinedLayout } from '../src/layout';
import { createRound, moveToHole, setScore, type Round } from '../src/round';
import type { AppStore } from '../src/storage';

jest.mock('../src/deviceStore', () => ({ openAppStore: jest.fn() }));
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
    }),
    listLayouts: jest.fn(async () => layouts),
    saveLayout: jest.fn(async (layout: PredefinedLayout) => {
      layouts = [layout, ...layouts.filter((l) => l.id !== layout.id)];
    }),
    deleteLayout: jest.fn(async (id: string) => {
      layouts = layouts.filter((l) => l.id !== id);
    }),
  };

  return store;
}

test('two guests randomize a hole, use inline + modal scoring, validate input, and resume offline', async () => {
  const store = memoryStore();
  let id = 0;
  const openStore = async () => store;

  await render(<ScorecardApp openStore={openStore} newId={() => String(++id)} rng={() => 0.99} />);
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

test('create a local course, finish a round, and review it in Round History', async () => {
  const store = memoryStore();
  let id = 0;
  const openStore = async () => store;

  await render(<ScorecardApp openStore={openStore} newId={() => String(++id)} rng={() => 0} />);
  await fireEvent.press(await screen.findByLabelText('New course'));
  await fireEvent.changeText(await screen.findByLabelText('Course name'), 'Willow Creek');
  await fireEvent.changeText(screen.getByLabelText('Custom hole count'), '2');
  await fireEvent.press(screen.getByLabelText('Set count'));
  await fireEvent.press(screen.getByLabelText('Preset: Short/Long'));
  await fireEvent.press(screen.getByLabelText('Next hole'));
  await fireEvent.press(screen.getByLabelText('Copy Hole 1'));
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
