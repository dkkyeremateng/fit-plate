// A workout logged by hand, and what comes of it.
import { card, dock, everySet, expect, next, question, says, tab, tap, test } from '../fitplate.js';

test('logging a whole workout by hand', async ({ ama, open }) => {
  await ama.did(3, 'A', { goblet_squat: [9, 11, 10] });
  const page = await open(ama);
  await page.getByRole('button', { name: /^Do .* instead$/ }).click(); // the other workout was next
  await tap(page, 'Start workout');
  await expect(page.getByRole('heading', { name: 'Dumbbell Goblet Squat', level: 2 })).toBeVisible();
  await expect(page.getByText('Last time: 9 kg × 11, 11, 11')).toBeVisible();
  // They change the weight and reps of the first set.
  await tap(page, 'More weight');
  await tap(page, 'More reps');
  await next(page, 'Set 1 done');
  await expect(page.getByRole('timer', { name: 'Rest' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Set 1 done, 11.5 kg × 13\. Tap/ })).toBeVisible();
  await everySet(page);
  await next(page, 'Finish workout');
  await says(page, 'Workout saved');
  await expect(page.getByRole('heading', { name: 'Done for today' })).toBeVisible();
  await expect(page.getByText('Working out your next weights.')).toBeHidden();
  const [saved] = await ama.history();
  expect(saved.exercises).toHaveLength(4);
  expect(saved.exercises[0].sets.map(s => [s.weight_kg, s.reps])).toEqual([[11.5, 13], [11.5, 12], [11.5, 12]]);
  // It shows under past workouts.
  await tab(page, 'Progress');
  await expect(card(page, 'Past workouts').getByText('Today')).toBeVisible();
});

test('the next target goes up, and can be undone', async ({ ama, open }) => {
  await ama.did(3, 'A', { goblet_squat: [9, 11, 10] });
  await ama.did(2, 'B', { rdl: [9, 11, 10] });
  const page = await open(ama);
  await tap(page, 'Start workout');
  await expect(page.getByText('Up from 11 reps')).toBeVisible();
  await expect(dock(page).getByRole('button', { name: 'Set 1 done' })).toContainText('9 kg × 12');
  await tap(page, 'Undo the increase for Dumbbell Goblet Squat');
  await expect(dock(page).getByRole('button', { name: 'Set 1 done' })).toContainText('9 kg × 11');
  await expect(page.getByText('Up from 11 reps')).toBeHidden();
});

test('a harder exercise is offered at the heaviest weight', async ({ ama, open }) => {
  await ama.did(4, 'A', { goblet_squat: [20, 12, 10], floor_press: [20, 12, 10] });
  await ama.did(2, 'B', { rdl: [9, 10] });
  const page = await open(ama), offer = card(page, 'Ready for something harder?');
  await expect(offer).toContainText('Dumbbell Goblet Squat. Dumbbell Front Squat is the next step up');
  await tap(page, 'Not now');
  await expect(offer).toContainText('Dumbbell Floor Press. Close-Hand Push-Up is the next step up');
  await tap(page, 'Try it');
  await says(page, 'Swapped to Close-Hand Push-Up');
  await expect(offer).toBeHidden();
  await page.reload(); // both answers are remembered
  await expect(page.getByRole('button', { name: /^Close-Hand Push-Up/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Dumbbell Goblet Squat/ })).toBeVisible();
  await expect(offer).toBeHidden();
});

test('starting again and leaving ask before ticked sets are lost', async ({ ama, open }) => {
  const page = await open(ama);
  await tap(page, 'Start workout');
  await next(page, 'Set 1 done');
  await tap(page, 'Start again');
  await expect(question(page)).toContainText('The set you ticked will be cleared');
  await question(page).getByRole('button', { name: 'Keep going' }).click();
  await expect(page.getByText('1 of 12 sets')).toBeVisible();
  await tap(page, 'Start again');
  await question(page).getByRole('button', { name: 'Start again' }).click();
  await says(page, 'Started again');
  await expect(page.getByText('0 of 12 sets')).toBeVisible();
  await expect(page.getByRole('timer', { name: 'Rest' })).toBeHidden();
  await tap(page, 'Leave workout'); // nothing to lose now, so no question
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  expect(await ama.history()).toEqual([]);
});

test('finishing early keeps only the ticked sets', async ({ ama, open }) => {
  const page = await open(ama);
  await tap(page, 'Start workout');
  await next(page, 'Set 1 done');
  await tap(page, 'Finish workout');
  await expect(question(page)).toContainText('Finish with 1 of 12 sets done?');
  await question(page).getByRole('button', { name: 'Finish workout' }).click();
  await says(page, 'Workout saved');
  await expect.poll(async () => (await ama.history())[0]?.exercises.map(e => e.sets.length)).toEqual([1]);
});

test('a workout under way is still there after closing the app', async ({ ama, open }) => {
  const page = await open(ama);
  await tap(page, 'Start workout');
  await next(page, 'Set 1 done');
  await page.reload();
  await expect(page.getByText('1 of 12 sets')).toBeVisible();
  await expect(dock(page).getByRole('button', { name: 'Set 2 done' })).toBeVisible();
});

test('swapping an exercise just for today', async ({ ama, open }) => {
  const page = await open(ama);
  await tap(page, 'Start workout');
  await tap(page, 'Swap exercise');
  await page.getByRole('dialog', { name: 'Swap exercise' }).getByRole('button', { name: /^Dumbbell Glute Bridge/ }).click();
  await says(page, 'Swapped to Dumbbell Glute Bridge');
  await expect(page.getByText('Swapped in for Dumbbell Goblet Squat')).toBeVisible();
  await tap(page, 'Leave workout');
  await expect(page.getByRole('button', { name: /^Dumbbell Goblet Squat/ })).toBeVisible();
});

test('a day with little time', async ({ ama, open }) => {
  const page = await open(ama), choice = page.getByRole('group', { name: 'Time today' });
  await choice.getByRole('button', { name: '15 min' }).click();
  await expect(page.getByText(/about 1[0-5] min/)).toBeVisible();
  await choice.getByRole('button', { name: 'All of it' }).click();
  await expect(page.getByText('4 exercises, about 24 min')).toBeVisible();
});
