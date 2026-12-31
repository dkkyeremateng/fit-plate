// Workouts made for someone, and changing them by hand.
import { account, card, expect, openRow, openTrain, question, says, tap, test } from '../fitplate.js';

test('making workouts, and going back to the standard ones', async ({ ama, open }) => {
  const page = await openTrain(open, ama), sheet = page.getByRole('dialog');
  await page.getByRole('button', { name: /^Build my own plan/ }).click();
  await sheet.getByRole('group', { name: 'Minutes a workout, after warm-up' }).getByRole('button', { name: '30' }).click();
  await tap(page, 'Make my workouts');
  await expect(page.getByRole('heading', { name: 'Your new workouts' })).toBeVisible();
  await expect(sheet.getByRole('button', { name: /^Raised Push-Up/ })).toBeVisible(); // chest work in both workouts
  const first = await sheet.locator('.ex-row').allInnerTexts();
  await tap(page, 'Try another');
  await expect.poll(() => sheet.locator('.ex-row').allInnerTexts()).not.toEqual(first);
  expect((await ama.api('GET', '/v1/training/plan')).source).toBe('standard'); // nothing changes before a yes
  await tap(page, 'Use these workouts');
  await says(page, 'Your new workouts are ready');
  await expect(page.getByRole('button', { name: /^Your plan/ })).toContainText('up to 30 min');
  await page.getByRole('button', { name: /^Your plan/ }).click();
  await tap(page, 'Go back to the standard workouts');
  await question(page).getByRole('button', { name: 'Go back' }).click();
  await says(page, 'The standard workouts are back');
});

test('lifting experience is in your plan, and saved as you tap', async ({ ama, open }) => {
  const page = await open(ama), sheet = page.getByRole('dialog');
  const exercises = async () => (await ama.api('GET', '/v1/training')).workouts.map(w => w.exercises.map(e => [e.exercise_id, e.sets]));
  const saved = async () => (await ama.api('GET', '/v1/me')).experience;
  const was = await exercises(), next = await saved() === 'some' ? 'Regular' : 'Some';
  await account(page);
  await expect(sheet.getByRole('heading', { name: 'Your training and food' })).toBeVisible();
  await expect(sheet.getByRole('group', { name: 'Lifting experience' })).toBeHidden();
  await openRow(page, 'Your plan');
  const level = page.getByRole('group', { name: 'Lifting experience' }).getByRole('button', { name: next });
  await expect(level).toHaveAttribute('aria-pressed', 'false');
  await level.click();
  await expect(level).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(saved).toBe(next.toLowerCase());
  expect(await exercises()).toEqual(was); // only the person changed
  expect((await ama.api('GET', '/v1/training/plan')).source).toBe('standard');
  await page.reload();
  await account(page);
  await openRow(page, 'Your plan');
  await expect(level).toHaveAttribute('aria-pressed', 'true');
});

test('changing the exercises by hand', async ({ ama, open }) => {
  const page = await openTrain(open, ama), sheet = page.getByRole('dialog');
  await tap(page, 'Change exercises');
  const save = sheet.getByRole('button', { name: 'Save changes' });
  await expect(sheet.getByText(/^About \d+ of \d+ min/)).toBeVisible();
  await expect(save).toBeDisabled();
  await tap(page, 'Fewer sets of Dumbbell Floor Press');
  await expect(save).toBeEnabled();
  await save.click();
  await expect(sheet).toBeHidden();
  const plan = await ama.api('GET', '/v1/training/plan');
  expect(plan.source).toBe('rules');
  const floor = (await ama.api('GET', '/v1/training')).workouts[0].exercises.find(e => e.exercise_id === 'floor_press');
  expect(floor.sets).toBe(2);
});

test('never showing an exercise again', async ({ ama, open }) => {
  const page = await openTrain(open, ama);
  await page.getByRole('button', { name: /^Dumbbell Goblet Squat/ }).click();
  await tap(page, 'Never show me this');
  await question(page).getByRole('button', { name: 'Never show it' }).click();
  await says(page, 'takes its place');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: /^Dumbbell Goblet Squat/ })).toBeHidden();
  await expect(card(page, 'This week')).toBeVisible();
});
