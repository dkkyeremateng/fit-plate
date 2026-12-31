// A workout logged by hand, and what comes of it.
import { back, card, dock, everySet, expect, next, openTrain, openWorkout, question, says, session, setsDone, tab, tap, test } from '../fitplate.js';

test('logging a whole workout by hand', async ({ ama, open }) => {
  await ama.did(3, 'A', { goblet_squat: [9, 11, 10] });
  const page = await open(ama);
  await openWorkout(page);
  await page.getByRole('button', { name: /^Do .* instead$/ }).click(); // the other workout was next
  await page.getByRole('dialog').getByRole('button', { name: 'Start workout' }).click();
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
  await tab(page, 'You');
  await expect(card(page, 'Past workouts').getByText('12 sets')).toBeVisible();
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
  const page = await openTrain(open, ama), offer = card(page, 'Ready for something harder?');
  await expect(offer).toContainText('Dumbbell Goblet Squat. Dumbbell Front Squat is the next step up');
  await tap(page, 'Not now');
  await expect(offer).toContainText('Dumbbell Floor Press. Close-Hand Push-Up is the next step up');
  await tap(page, 'Try it');
  await says(page, 'Swapped to Close-Hand Push-Up');
  await expect(offer).toBeHidden();
  await page.reload(); // both answers are remembered
  await tab(page, 'Train');
  await expect(page.getByRole('button', { name: /^Close-Hand Push-Up/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Dumbbell Goblet Squat/ })).toBeVisible();
  await expect(offer).toBeHidden();
});

test('starting again and leaving ask before ticked sets are lost', async ({ ama, open }) => {
  const page = await open(ama);
  await tap(page, 'Start workout');
  await next(page, 'Set 1 done');
  await session(page, 'Start again');
  await expect(question(page)).toContainText('The set you ticked will be cleared');
  await question(page).getByRole('button', { name: 'Keep going' }).click();
  await setsDone(page, 1);
  await session(page, 'Start again');
  await question(page).getByRole('button', { name: 'Start again' }).click();
  await says(page, 'Started again');
  await setsDone(page, 0);
  await expect(page.getByRole('timer', { name: 'Rest' })).toBeHidden();
  await session(page, 'Leave workout'); // nothing to lose now, so no question
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  expect(await ama.history()).toEqual([]);
});

test('finishing early keeps only the ticked sets', async ({ ama, open }) => {
  const page = await open(ama);
  await tap(page, 'Start workout');
  await next(page, 'Set 1 done');
  await session(page, 'Finish workout');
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
  await setsDone(page, 1);
  await expect(dock(page).getByRole('button', { name: 'Set 2 done' })).toBeVisible();
});

test('swapping an exercise just for today', async ({ ama, open }) => {
  const page = await openTrain(open, ama);
  await tap(page, 'Start workout');
  await tap(page, 'Swap exercise');
  await page.getByRole('dialog', { name: 'Swap exercise' }).getByRole('button', { name: /^Dumbbell Glute Bridge/ }).click();
  await says(page, 'Swapped to Dumbbell Glute Bridge');
  await expect(page.getByText(/Swapped in for Dumbbell Goblet Squat/)).toBeVisible();
  await session(page, 'Leave workout');
  await expect(page.getByRole('button', { name: /^Dumbbell Goblet Squat/ })).toBeVisible();
});

test('swapping an exercise before starting, from its demo', async ({ ama, open }) => {
  const page = await openTrain(open, ama), row = name => page.getByRole('button', { name: new RegExp(`^${name}`) });
  const demo = name => page.getByRole('dialog', { name }), swap = page.getByRole('dialog', { name: 'Swap exercise' });
  await row('Dumbbell Goblet Squat').click();
  await demo('Dumbbell Goblet Squat').getByRole('button', { name: 'Swap exercise' }).click();
  await back(page); // Back and Cancel return to the demo
  await expect(swap).toBeHidden();
  await demo('Dumbbell Goblet Squat').getByRole('button', { name: 'Swap exercise' }).click();
  await swap.getByRole('button', { name: /^Dumbbell Glute Bridge/ }).click();
  await says(page, 'Swapped to Dumbbell Glute Bridge');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(row('Dumbbell Goblet Squat')).toBeHidden();
  // It is still there after closing the app, and after starting and leaving.
  await page.reload();
  await tab(page, 'Train');
  await expect(row('Dumbbell Glute Bridge')).toBeVisible();
  await tap(page, 'Start workout');
  await expect(page.getByText(/Swapped in for Dumbbell Goblet Squat/)).toBeVisible();
  await session(page, 'Leave workout');
  await expect(row('Dumbbell Glute Bridge')).toBeVisible();
  // Once done, the planned one is back for the next time.
  await tap(page, 'Start workout');
  await everySet(page);
  await next(page, 'Finish workout');
  await says(page, 'Workout saved');
  await expect.poll(async () => (await ama.history())[0]?.exercises[0].exercise_id).toBe('glute_bridge');
  await tap(page, 'Train again today');
  await page.getByRole('button', { name: /^Do .* instead$/ }).click();
  await expect(row('Dumbbell Goblet Squat')).toBeVisible();
});

test('swapping an exercise every time, and back to the planned one', async ({ ama, open }) => {
  const page = await openTrain(open, ama), row = name => page.getByRole('button', { name: new RegExp(`^${name}`) });
  const swap = page.getByRole('dialog', { name: 'Swap exercise' });
  const change = async (from, to) => {
    await row(from).click();
    await tap(page, 'Swap exercise');
    await swap.getByRole('button', { name: 'Every time' }).click();
    await swap.getByRole('button', { name: new RegExp(`^${to}`) }).click();
    await says(page, `Swapped to ${to}`);
    await expect(row(to)).toBeVisible();
  };
  const planned = async () => (await ama.api('GET', '/v1/training')).workouts[0].exercises[0].exercise_id;
  await change('Dumbbell Goblet Squat', 'Dumbbell Glute Bridge');
  expect(await planned()).toBe('glute_bridge');
  await change('Dumbbell Glute Bridge', 'Dumbbell Goblet Squat');
  expect(await planned()).toBe('goblet_squat');
  // Exercises can be added and removed while changing the workouts, so there is no swapping there.
  await tap(page, 'Change exercises');
  await page.getByRole('dialog').getByRole('button', { name: /^Dumbbell Goblet Squat/ }).first().click();
  await expect(page.getByRole('button', { name: 'Never show me this' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Swap exercise' })).toBeHidden();
});

test('a day with little time', async ({ ama, open }) => {
  const page = await openTrain(open, ama), choice = page.getByRole('group', { name: 'Time today' });
  await choice.getByRole('button', { name: '15 min' }).click();
  await expect(page.getByText(/about 1[0-5] min/)).toBeVisible();
  await choice.getByRole('button', { name: 'All of it' }).click();
  await expect(page.getByText('4 exercises, about 24 min')).toBeVisible();
});

// Dumbbell floor press, raised push-up and overhead press can each take the place of another.
async function chain(who) {
  const wishes = { goal: 'stay_fit', minutes: 60, workouts_a_week: 3, experience: 'some', leave_out: [] }, all = ids => ids.map(exercise_id => ({ exercise_id, sets: 3 }));
  await who.api('PUT', '/v1/training/plan', { ...wishes, workouts: [{ label: 'A', exercises: all(['goblet_squat', 'floor_press', 'single_arm_row', 'ohp', 'plank_deadbug']) }, { label: 'B', exercises: all(['rdl', 'push_up', 'back_raise']) }] });
}
test('a swap never puts an exercise in the workout twice, and an old one with two still opens', async ({ ama, open }) => {
  await chain(ama);
  await ama.api('PUT', '/v1/training/swaps/A/floor_press', { use: 'raised_push_up' });
  await ama.api('PUT', '/v1/training/swaps/A/ohp', { use: 'floor_press' });
  const page = await openTrain(open, ama), swap = page.getByRole('dialog', { name: 'Swap exercise' });
  await page.getByRole('button', { name: /^Raised Push-Up/ }).click();
  await tap(page, 'Swap exercise');
  await expect(swap.locator('.meal-card').first()).toBeVisible();
  await expect(swap.getByRole('button', { name: /^Dumbbell Floor Press/ })).toHaveCount(0);
  await tap(page, 'Cancel');
  await page.keyboard.press('Escape');
  await tap(page, 'Start workout');
  await next(page, 'Set 1 done');
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find(k => k.endsWith(':own')), kept = JSON.parse(localStorage.getItem(key));
    kept.draft.slots[1].options.push({ ...kept.draft.slots[0].options.find(o => o.exercise_id === kept.draft.slots[0].use) });
    kept.draft.slots[1].use = kept.draft.slots[0].use;
    localStorage.setItem(key, JSON.stringify(kept));
  });
  await page.reload();
  await setsDone(page, 1, 12); // the same exercise counts once
});

test('back after two weeks, the app asks about lighter weights wherever the workout starts', async ({ ama, open }) => {
  await ama.did(22, 'A', { goblet_squat: [9, 12, 12], floor_press: [9, 12, 12] });
  await ama.did(20, 'B', { rdl: [9, 12, 12] });
  const weight = async () => (await ama.api('GET', '/v1/training')).workouts[0].exercises[0].targets[0].target.sets[0].weight_kg, before = await weight();
  const page = await open(ama);
  await tap(page, 'Start workout');
  await expect(question(page)).toContainText('It has been 20 days. Start 10% lighter for now?');
  await page.keyboard.press('Escape'); // no answer, so nothing starts
  await expect(question(page)).toBeHidden();
  await tab(page, 'Train');
  await expect(page.getByRole('heading', { name: 'Welcome back' })).toBeVisible();
  await tap(page, 'Start workout');
  await question(page).getByRole('button', { name: 'Start lighter' }).click();
  await expect(dock(page)).toBeVisible();
  const lighter = await weight();
  expect(lighter).toBeLessThan(before);
  await next(page, 'Set 1 done');
  await expect.poll(() => page.evaluate(() => { const kept = JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.endsWith(':own')))); return Object.values(kept.draft.rows)[0][kept.draft.turn][0].weight; })).toBe(lighter);
});

test('back after two weeks without a connection, the workout still starts', async ({ ama, open }) => {
  await ama.did(20, 'A', { goblet_squat: [9, 12, 12] });
  const page = await open(ama);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => 0));
  await page.context().setOffline(true);
  await tap(page, 'Start workout');
  await question(page).getByRole('button', { name: 'Start lighter' }).click();
  await expect(page.getByText(/^These are your usual weights/)).toBeVisible();
  await next(page, 'Set 1 done');
  await setsDone(page, 1);
});

test('a workout that runs past midnight counts for the evening it was started', async ({ ama, open }) => {
  // A place where it is just after midnight now.
  const hour = new Date().getUTCHours(), zone = hour === 0 ? 'UTC' : hour <= 12 ? `Etc/GMT+${hour}` : `Etc/GMT-${24 - hour}`;
  await ama.api('PATCH', '/v1/me', { timezone: zone });
  const page = await open(ama, { timezoneId: zone }), today = await page.evaluate(() => new Date().toLocaleDateString('en-CA')), evening = new Date(Date.parse(today) - 864e5).toISOString().slice(0, 10);
  await tap(page, 'Start workout');
  await next(page, 'Set 1 done');
  await page.evaluate(() => {
    const key = Object.keys(localStorage).find(k => k.endsWith(':own')), kept = JSON.parse(localStorage.getItem(key));
    kept.draft.started_at = new Date(Date.now() - 65 * 6e4).toISOString();
    localStorage.setItem(key, JSON.stringify(kept));
  });
  await page.reload();
  await session(page, 'Finish workout');
  await question(page).getByRole('button', { name: 'Finish workout' }).click();
  await says(page, 'Workout saved');
  await expect.poll(async () => (await ama.history()).map(w => w.performed_on)).toEqual([evening]);
  await expect(page.getByRole('heading', { name: 'Done for today' })).toBeVisible(); // it is still the one they just did
  await page.reload();
  await tab(page, 'Train');
  await expect(page.getByText(/That is 1 of 3 this week/)).toBeVisible();
});

test('two workouts in one day are one day for the week', async ({ ama, open }) => {
  await ama.did(0, 'A', { goblet_squat: [9, 10] });
  const page = await openTrain(open, ama);
  await tap(page, 'Train again today');
  await expect(page.getByText('Two in one day count as one, so still 1 of 3 this week')).toBeVisible();
  await expect(page.getByText('1 of 3 workouts')).toBeVisible();
  await ama.did(0, 'B', { rdl: [9, 10] });
  await page.reload();
  await tab(page, 'Train');
  await expect(page.getByText('2 workouts on 1 day')).toBeVisible();
});
