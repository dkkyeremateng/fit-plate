import { back, card, expect, question, says, tab, tap, test } from '../fitplate.js';

const editPast = async page => {
  await tab(page, 'Progress');
  await card(page, 'Past workouts').locator('summary').first().click();
  await tap(page, 'Edit');
};

test('changing a past workout, and leaving without saving', async ({ ama, open }) => {
  await ama.did(1, 'A', { goblet_squat: [9, 11, 10] });
  const page = await open(ama), reps = page.getByLabel('Dumbbell Goblet Squat, set 1, reps');
  await editPast(page);
  await reps.fill('5');
  await back(page); // the back button asks too
  await expect(question(page)).toContainText('Leave without saving?');
  await question(page).getByRole('button', { name: 'Keep changing' }).click();
  await expect(reps).toHaveValue('5');
  await reps.fill('12');
  await tap(page, 'Save changes');
  await says(page, 'Workout updated');
  expect((await ama.history())[0].exercises[0].sets.map(s => s.reps)).toEqual([12, 11, 11]);
  await tap(page, 'Edit'); // nothing was changed this time, so no question
  await tap(page, 'Cancel');
  await expect(question(page)).toBeHidden();
});

test('deleting a past workout', async ({ ama, open }) => {
  await ama.did(1, 'A', { goblet_squat: [9, 11, 10] });
  const page = await open(ama);
  await tab(page, 'Progress');
  await card(page, 'Past workouts').locator('summary').first().click();
  await tap(page, 'Delete');
  await question(page).getByRole('button', { name: 'Delete' }).click();
  await says(page, 'Workout deleted');
  expect(await ama.history()).toEqual([]);
});

test('adding a workout from before', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'Progress');
  await tap(page, 'Add one');
  await page.getByLabel('Dumbbell Goblet Squat, set 1, reps').fill('0');
  await tap(page, 'Add workout');
  await expect(page.getByRole('alert')).toContainText('Check Dumbbell Goblet Squat, set 1');
  await page.getByLabel('Dumbbell Goblet Squat, set 1, reps').fill('10');
  await tap(page, 'Add workout');
  await says(page, 'Workout added');
  await expect(card(page, 'Past workouts').getByText('Yesterday')).toBeVisible();
});
