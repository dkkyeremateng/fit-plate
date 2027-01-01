import { back, card, expect, onPhone, question, says, tab, tap, test, zone } from '../fitplate.js';

const editPast = async page => {
  await tab(page, 'You');
  await tap(page, 'Training');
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
  await tab(page, 'You');
  await tap(page, 'Training');
  await card(page, 'Past workouts').locator('summary').first().click();
  await tap(page, 'Delete');
  await question(page).getByRole('button', { name: 'Delete' }).click();
  await says(page, 'Workout deleted');
  expect(await ama.history()).toEqual([]);
});

test('adding a workout from before', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'You');
  await tap(page, 'Training');
  await tap(page, 'Add one');
  await page.getByLabel('Dumbbell Goblet Squat, set 1, reps').fill('0');
  await tap(page, 'Add workout');
  await expect(page.getByRole('alert')).toContainText('Check Dumbbell Goblet Squat, set 1');
  await page.getByLabel('Dumbbell Goblet Squat, set 1, reps').fill('10');
  await tap(page, 'Add workout');
  await says(page, 'Workout added');
  await expect(card(page, 'Past workouts').locator('summary')).toBeVisible();
});

const ago = days => new Date(Date.now() - days * 864e5).toLocaleDateString('en-CA', { timeZone: zone });

test('the waist: saved offline, compared with a month ago, and taken back', async ({ ama, open }) => {
  await ama.api('PUT', `/v1/waists/${ago(40)}`, { waist_cm: 84 });
  await ama.api('PUT', `/v1/waists/${ago(5)}`, { waist_cm: 83 });
  const page = await open(ama), waist = card(page, 'Waist');
  await onPhone(page);
  await tab(page, 'You');
  await expect(waist).toContainText('Down 1.0 cm since');
  // A phone that still has a copy from before the app kept it.
  await page.context().setOffline(true);
  await page.evaluate(() => {
    for (const key of Object.keys(localStorage).filter(k => /:(own|copies)$/.test(k))) {
      const kept = JSON.parse(localStorage.getItem(key));
      if (kept.progress) delete kept.progress.waist;
      if (kept.sharing) delete kept.sharing.waist;
      localStorage.setItem(key, JSON.stringify(kept));
    }
  });
  await page.reload();
  await tab(page, 'You');
  await tap(page, 'Measure your waist');
  await expect(page.getByText(/^Share with/)).toHaveCount(0); // nobody to share with
  await expect(page.getByText(/under half their height/)).toHaveCount(0); // height not given
  await page.getByLabel('Waist, cm').fill('82.5');
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await tap(page, 'Done');
  await expect(waist).toContainText('82.5 cm');
  await page.context().setOffline(false);
  await expect.poll(async () => (await ama.api('GET', '/v1/progress')).waist.days.map(d => d.waist_cm), { timeout: 15_000 }).toEqual([84, 83, 82.5]);
  await expect(waist).toContainText('Down 1.5 cm since', { timeout: 15_000 });
  await tap(page, 'Add a measurement');
  await page.getByRole('button', { name: /^Remove the waist for/ }).first().click();
  await expect.poll(async () => (await ama.api('GET', '/v1/progress')).waist.days.length).toBe(2);
});

test('the guide about height is only for who it suits', async ({ ama, open }) => {
  const body = { sex: 'female', birth_year: 1990, height_cm: 168, weight_kg: 70, activity: 'light', weight_goal: 'hold' };
  await ama.api('PATCH', '/v1/meals/settings', { health_condition: false });
  await ama.api('PUT', '/v1/meals/calories', body);
  const page = await open(ama), guide = page.getByText('For you that is 84 cm.');
  await tab(page, 'You');
  await tap(page, 'Measure your waist');
  await expect(guide).toBeVisible();
  for (const change of [() => ama.api('PUT', '/v1/meals/calories', { ...body, height_cm: 140 }), () => ama.api('PATCH', '/v1/meals/settings', { health_condition: true })]) { // a BMI over 35, then a health condition
    await change();
    await page.reload();
    await tab(page, 'You');
    await tap(page, 'Measure your waist');
    await expect(page.getByText('How to measure')).toBeVisible();
    await expect(guide).toHaveCount(0);
    await expect(page.getByText(/under half their height/)).toHaveCount(0);
  }
});

test('your own page shows one part at a time, and asks for a weight once a day', async ({ ama, open }) => {
  await ama.did(1, 'A', { goblet_squat: [9, 11, 10] });
  const page = await open(ama), parts = page.getByRole('group', { name: 'What to see' }), box = page.getByLabel("Today's weight in kg");
  await tab(page, 'You');
  await expect(parts.getByRole('button')).toHaveText(['Body', 'Training', 'Food']);
  await expect(card(page, 'Waist')).toBeVisible();
  await expect(card(page, 'Past workouts')).toHaveCount(0);
  await box.fill('70.4');
  await tap(page, 'Save');
  await says(page, 'Saved 70.4 kg');
  await expect(box).toHaveCount(0);
  await tap(page, 'All weights'); // a wrong one can still be taken back
  await page.getByRole('button', { name: /^Remove the weight for/ }).click();
  await back(page);
  await expect(box).toBeVisible();
  await parts.getByRole('button', { name: 'Training' }).click();
  await expect(card(page, 'Past workouts')).toBeVisible();
  await expect(card(page, 'Personal bests')).toBeVisible();
  await expect(box).toHaveCount(0);
  await parts.getByRole('button', { name: 'Food' }).click();
  await expect(card(page, 'Weekly check-in')).toBeVisible();
  // A computer has room for all of it.
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(parts).toHaveCount(0);
  for (const name of ['Waist', 'Past workouts', 'Weekly check-in']) await expect(card(page, name)).toBeVisible();
});
