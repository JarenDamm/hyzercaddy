import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react-native';
import { ScorecardApp } from '../App';
import { createRound, moveToHole, setScore, type Round } from '../src/round';

jest.mock('../src/deviceStore', () => ({ openRoundStore: jest.fn() }));
// Load inside the hoisted factory, after Jest has initialized the mock module.
// eslint-disable-next-line @typescript-eslint/no-require-imports
jest.mock('react-native-safe-area-context', () => require('react-native-safe-area-context/jest/mock').default);

test('two guests score independently, validate input, and resume the persisted hole', async () => {
  let saved: Round | null = null;
  let id = 0;
  const store = { load: jest.fn(async () => saved), save: jest.fn(async (round: Round) => { saved = round; }) };
  const openStore = async () => store;
  await render(<ScorecardApp openStore={openStore} newId={() => String(++id)} />);
  await fireEvent.changeText(await screen.findByLabelText('Player 1 name'), 'Alex');
  await fireEvent.press(screen.getByLabelText('Add player'));
  await fireEvent.changeText(screen.getByLabelText('Player 2 name'), 'Taylor');
  await fireEvent.press(screen.getByLabelText('Start sample round'));
  await fireEvent.press(await screen.findByLabelText('Edit Alex score, hole 1, unplayed'));
  await fireEvent.changeText(screen.getByLabelText('Total strokes'), '0');
  await fireEvent.press(screen.getByLabelText('Save score'));
  expect(screen.getByRole('alert')).toHaveTextContent(/positive whole number/);
  expect(store.save).toHaveBeenCalledTimes(1);
  await fireEvent.changeText(screen.getByLabelText('Total strokes'), '4');
  await fireEvent.press(screen.getByLabelText('Save score'));
  expect(await screen.findByLabelText('Edit Alex score, hole 1, 4 strokes')).toBeVisible();
  expect(screen.getByLabelText('Edit Taylor score, hole 1, unplayed')).toBeVisible();
  await fireEvent.press(screen.getByLabelText('Next hole'));
  await waitFor(() => expect(saved?.currentHole).toBe(1));
  await screen.unmount();
  await render(<ScorecardApp openStore={openStore} />);
  expect(await screen.findByLabelText('Edit Alex score, hole 2, unplayed')).toBeVisible();
  expect(screen.getByText(/4 strokes/)).toBeVisible();
});

test('failed save can retry without losing the last committed score', async () => {
  let id = 0;
  let saved = createRound(['Alex'], () => String(++id));
  const store = { load: async () => saved, save: jest.fn(async (round: Round) => { saved = round; }) };
  store.save.mockRejectedValueOnce(new Error('full'));
  await render(<ScorecardApp openStore={async () => store} />);
  await fireEvent.press(await screen.findByLabelText('Edit Alex score, hole 1, unplayed'));
  await fireEvent.changeText(screen.getByLabelText('Total strokes'), '3');
  await fireEvent.press(screen.getByLabelText('Save score'));
  expect(await screen.findByLabelText('Retry save')).toBeVisible();
  expect(saved.holes[0]!.scores[saved.players[0]!.id]).toBeNull();
  expect(screen.getByLabelText('Save score')).toBeDisabled();
  await fireEvent.press(screen.getByLabelText('Retry save'));
  expect(await screen.findByLabelText('Edit Alex score, hole 1, 3 strokes')).toBeVisible();
});

test('load failure never offers to overwrite saved data', async () => {
  const save = jest.fn();
  await render(<ScorecardApp openStore={async () => ({ load: async () => { throw new Error('corrupt'); }, save })} />);
  expect(await screen.findByLabelText('Retry opening scorecard')).toBeVisible();
  expect(screen.queryByLabelText('Start sample round')).toBeNull();
  expect(save).not.toHaveBeenCalled();
});

test('failed first-round creation can retry without changing player identities', async () => {
  let saved: Round | null = null;
  let id = 0;
  const store = { load: async () => saved, save: jest.fn(async (round: Round) => { saved = round; }) };
  store.save.mockRejectedValueOnce(new Error('disk full'));
  const openStore = async () => store;
  await render(<ScorecardApp openStore={openStore} newId={() => String(++id)} />);
  await fireEvent.changeText(await screen.findByLabelText('Player 1 name'), 'Alex');
  await fireEvent.press(screen.getByLabelText('Start sample round'));
  expect(await screen.findByLabelText('Retry save')).toBeVisible();
  expect(saved).toBeNull();
  expect(screen.getByLabelText('Add player')).toBeDisabled();
  expect(screen.getByLabelText('Player 1 name')).toHaveProp('editable', false);
  const attempted = store.save.mock.calls[0]![0];
  await fireEvent.press(screen.getByLabelText('Retry save'));
  expect(await screen.findByLabelText('Edit Alex score, hole 1, unplayed')).toBeVisible();
  expect(store.save.mock.calls[1]![0]).toEqual(attempted);
  await screen.unmount();
  await render(<ScorecardApp openStore={openStore} />);
  expect(await screen.findByLabelText('Edit Alex score, hole 1, unplayed')).toBeVisible();
});

test('failed navigation keeps the saved hole and supports discard followed by retry', async () => {
  let id = 0;
  const round = createRound(['Alex'], () => String(++id));
  let saved = setScore(round, 0, round.players[0]!.id, 4);
  const store = { load: async () => saved, save: jest.fn(async (round: Round) => { saved = round; }) };
  const openStore = async () => store;
  await render(<ScorecardApp openStore={openStore} />);
  store.save.mockRejectedValueOnce(new Error('disk full'));
  await fireEvent.press(await screen.findByLabelText('Next hole'));
  expect(await screen.findByLabelText('Discard unsaved change')).toBeVisible();
  expect(saved.currentHole).toBe(0);
  expect(screen.getByLabelText('Next hole')).toBeDisabled();
  expect(screen.getByLabelText('Edit Alex score, hole 1, 4 strokes')).toBeDisabled();
  await fireEvent.press(screen.getByLabelText('Discard unsaved change'));
  expect(screen.getByLabelText('Edit Alex score, hole 1, 4 strokes')).toBeEnabled();
  expect(store.save).toHaveBeenCalledTimes(1);
  store.save.mockRejectedValueOnce(new Error('disk full again'));
  await fireEvent.press(screen.getByLabelText('Next hole'));
  await fireEvent.press(await screen.findByLabelText('Retry save'));
  expect(await screen.findByLabelText('Edit Alex score, hole 2, unplayed')).toBeVisible();
  await screen.unmount();
  await render(<ScorecardApp openStore={openStore} />);
  expect(await screen.findByLabelText('Edit Alex score, hole 2, unplayed')).toBeVisible();
  expect(screen.getByText(/4 strokes/)).toBeVisible();
});

test('a pending score save blocks additional edits and does not report success early', async () => {
  let id = 0;
  let saved = createRound(['Alex'], () => String(++id));
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const store = { load: async () => saved, save: jest.fn(async (round: Round) => { await gate; saved = round; }) };
  await render(<ScorecardApp openStore={async () => store} />);
  await fireEvent.press(await screen.findByLabelText('Edit Alex score, hole 1, unplayed'));
  await fireEvent.changeText(screen.getByLabelText('Total strokes'), '4');
  await fireEvent.press(screen.getByLabelText('Save score'));
  expect(screen.queryByText('Saved on this device')).toBeNull();
  expect(screen.getByLabelText('Total strokes')).toHaveProp('editable', false);
  expect(screen.getByLabelText('Skip hole')).toBeDisabled();
  expect(screen.getByLabelText('Clear score')).toBeDisabled();
  expect(screen.getByLabelText('Cancel')).toBeDisabled();
  expect(saved.holes[0]!.scores[saved.players[0]!.id]).toBeNull();
  await fireEvent.press(screen.getByLabelText('Skip hole'));
  expect(store.save).toHaveBeenCalledTimes(1);
  release();
  expect(await screen.findByLabelText('Edit Alex score, hole 1, 4 strokes')).toBeVisible();
  expect(screen.getByText('Saved on this device')).toBeVisible();
});

test('retrying a load failure restores the existing round without writing', async () => {
  let id = 0;
  const saved = moveToHole(createRound(['Alex'], () => String(++id)), 1);
  const load = jest.fn(async () => saved).mockRejectedValueOnce(new Error('temporarily unavailable'));
  const save = jest.fn();
  const openStore = async () => ({ load, save });
  await render(<ScorecardApp openStore={openStore} />);
  await fireEvent.press(await screen.findByLabelText('Retry opening scorecard'));
  expect(await screen.findByLabelText('Edit Alex score, hole 2, unplayed')).toBeVisible();
  expect(load).toHaveBeenCalledTimes(2);
  expect(save).not.toHaveBeenCalled();
});
