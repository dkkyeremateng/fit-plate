// Recovery: the check-in, advice that is the same on every page, gentle sessions and rest days.
import { back, dock, expect, leavePlayer, next, openWorkout, says, setsDone, tab, tap, test } from '../fitplate.js';

const legs = { goblet_squat: [20, 12, 10], rdl: [20, 12, 10] }, rests = 'An easier day suits you';
const today = async who => (await who.api('GET', '/v1/recovery')).days.at(-1);
const at = async (page, hour, minute = 0) => { await page.clock.setSystemTime(await page.evaluate(([h, m]) => new Date().setHours(h, m, 0, 0), [hour, minute])); await page.clock.runFor(61_000); };
const choose = (page, group, name) => page.getByRole('group', { name: group }).getByRole('button', { name, exact: true }).click();

test('the check-in is saved, and Today, Train and Recovery say the same', async ({ ama, open }) => {
  const page = await open(ama), advice = page.getByText('Keep it light today');
  await at(page, 17); // the usual time
  await expect(advice).toHaveCount(0);
  await tab(page, 'Train');
  await tap(page, 'The muscles it uses are rested');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ready to train');
  await expect(page.getByText(/the advice goes by your workouts alone/)).toBeVisible();
  await choose(page, 'Hours of sleep last night', '5 or less');
  await choose(page, 'How you feel', 'Fresh');
  await expect(advice.first()).toBeVisible();
  await tab(page, 'Today');
  await expect(advice).toBeVisible();
  await tab(page, 'Train');
  await expect(advice).toBeVisible();
  await expect.poll(() => today(ama)).toMatchObject({ sleep_hours: 5, feels: 'fresh', sore: {}, rest_day: false });
  await tab(page, 'Today');
  await tap(page, 'See a shorter workout');
  await expect(page.getByRole('group', { name: 'Time today' }).getByRole('button', { name: '20 min' })).toHaveAttribute('aria-pressed', 'true');
  await expect(advice).toHaveCount(0); // taken, so it isn't said again
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
});

test('muscles that still rest, and training anyway', async ({ ama, open }) => {
  await ama.did(1, 'A', legs);
  const page = await open(ama);
  await at(page, 17); // the usual time
  for (const name of ['Today', 'Train', 'Recovery']) {
    await tab(page, name);
    await expect(page.getByText(rests).filter({ visible: true }).first(), name).toBeVisible();
    await expect(page.getByRole('button', { name: 'Train anyway' }), name).toBeVisible();
  }
  await page.getByRole('button', { name: /^Glutes and hips/ }).last().click();
  await expect(page.getByText('6 sets yesterday')).toBeVisible();
  await page.getByRole('button', { name: 'Train anyway' }).click();
  await setsDone(page, 0);
  await leavePlayer(page);
  await expect(page.getByText(rests)).toHaveCount(0);
  await tab(page, 'Recovery');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Your workout is open');
  await tap(page, 'Start stretching');
  await says(page, 'Finish your workout first');
});

test('the day after a usual workout is fine, and a bit sore means start light', async ({ ama, open }) => {
  await ama.did(1, 'A', { goblet_squat: [20, 12, 10] });
  const page = await open(ama);
  await expect(page.getByText(rests)).toHaveCount(0);
  await tab(page, 'Recovery');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ready, if you start easy');
  await tap(page, 'Glutes and hips');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Ready, if you start light');
  await expect(page.getByText(/a bit sore\. Use lighter weights/)).toBeVisible();
  await tap(page, 'Glutes and hips, a bit');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(rests);
  await tap(page, 'Start easy moves');
  await expect(page.getByText(/^Easy moves 1 of 3/)).toBeVisible(); // no squats or lunges on very sore legs
});

test('the signs to stop are on Recovery and in a workout', async ({ ama, open }) => {
  const page = await open(ama), chest = page.getByText(/^Chest pain that does not go away/);
  await tab(page, 'Recovery');
  await tap(page, 'When to stop and get help');
  await expect(chest).toBeVisible();
  await tap(page, 'Close');
  await tab(page, 'Today');
  await tap(page, 'Start workout');
  await setsDone(page, 0);
  await tap(page, /^Options for/);
  await tap(page, /^When to stop/);
  await expect(chest).toBeVisible();
});

test('soreness goes in steps, from the list and from the body', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'Recovery');
  await tap(page, 'Core');
  await tap(page, 'Core, a bit');
  await expect(page.getByRole('button', { name: 'Core, very' })).toBeVisible();
  await page.locator('[data-muscle="chest"] path').first().click();
  await choose(page, 'How sore, chest', 'A bit');
  await expect.poll(async () => (await today(ama))?.sore).toEqual({ core: 2, chest: 1 });
  await tap(page, 'Core, very');
  await expect.poll(async () => (await today(ama))?.sore).toEqual({ core: 0, chest: 1 });
});

test('stretches play to the end and are saved, and can be left', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'Recovery');
  await choose(page, 'How long to stretch', '3 min');
  await tap(page, 'Start stretching');
  await expect(page.getByText(/^Stretches 1 of/)).toBeVisible();
  await tap(page, /^Back to recovery/);
  await dock(page).getByRole('button', { name: /Back to it$/ }).click();
  await next(page, 'End stretches');
  await expect(page.getByRole('heading', { name: 'How are you today?' })).toBeVisible();
  expect(await today(ama)).toBeUndefined();

  await tap(page, 'Start stretching');
  for (let n = 0; n < 20 && !await dock(page).getByRole('button', { name: 'Finish' }).isVisible(); n++) await next(page, /^(Next stretch|Other)/);
  await next(page, 'Finish');
  await says(page, 'Stretches done');
  await expect(page.getByRole('heading', { name: 'How are you today?' })).toBeVisible();
  await expect.poll(async () => (await today(ama))?.stretch_minutes).toBe(3);
  await back(page);
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
});

test('once you have stretched, Today and Recovery stop asking, and the workout says the rest', async ({ ama, open }) => {
  await ama.did(1, 'A', legs);
  const page = await open(ama), now = page.getByText('You stretched today').filter({ visible: true });
  await at(page, 17);
  await expect(page.getByText(rests)).toBeVisible();
  await tap(page, 'Stretch for 5 min');
  for (let n = 0; n < 30 && !await dock(page).getByRole('button', { name: 'Finish' }).isVisible(); n++) await next(page, /^(Next stretch|Other)/);
  await next(page, 'Finish');
  await says(page, 'Stretches done');
  await expect(page.getByText('When do you want to train?')).toBeVisible(); // Today asks next
  await tab(page, 'Recovery');
  await expect(now).toBeVisible();
  await expect(page.getByRole('button', { name: 'Stretch again' })).toBeVisible();
  await tab(page, 'Today');
  await tap(page, 'Keep 5:00 pm');
  await expect(page.getByRole('button', { name: 'Train anyway' })).toBeVisible();
  await expect(page.getByText(/^Better from /)).toBeVisible();
  await expect(now).toHaveCount(0);
  await expect(page.getByText(rests)).toHaveCount(0);
  await expect(page.getByRole('button', { name: /^Stretch/ })).toHaveCount(0);
  await openWorkout(page);
  await tap(page, 'Not today');
  await expect(page.getByText('Your workout waits for you')).toBeVisible();
  await expect.poll(async () => (await today(ama))?.rest_day).toBe(true);
  await expect(page.getByText(/^Better from /)).toHaveCount(0);
});

test('easy moves left waiting make way for a workout', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'Recovery');
  await tap(page, 'Start easy moves');
  await expect(page.getByText(/^Easy moves 1 of 5/)).toBeVisible();
  await tap(page, /^Back to recovery/);
  await tab(page, 'Today');
  await tap(page, 'Start workout');
  await setsDone(page, 0);
});

test('a rest day by hand, and training after all', async ({ ama, open }) => {
  const page = await open(ama);
  await openWorkout(page);
  await tap(page, 'Not today');
  await expect(page.getByText('Your workout waits for you')).toBeVisible();
  await expect.poll(async () => (await today(ama))?.rest_day).toBe(true);
  await tab(page, 'Train');
  await expect(page.getByText('Your rest day')).toBeVisible();
  await tap(page, 'Train after all');
  await setsDone(page, 0);
  await expect.poll(async () => (await today(ama))?.rest_day).toBe(false);
});

test('without a connection it still works, and is sent later', async ({ ama, open }) => {
  await ama.did(1, 'A', legs);
  const page = await open(ama);
  await expect(page.getByText(/^Better from /)).toBeVisible();
  await page.context().setOffline(true);
  await tab(page, 'Recovery');
  await choose(page, 'Hours of sleep last night', '8');
  await tap(page, 'Back');
  await expect(page.getByRole('button', { name: 'Back, a bit' })).toBeVisible();
  await tap(page, 'Done');
  await expect(page.getByText('8 hours of sleep, sore back')).toBeVisible();
  await ama.api('PATCH', `/v1/recovery/${await page.evaluate(() => new Date().toLocaleDateString('en-CA'))}`, { easy_moves_minutes: 3 }); // another phone, meanwhile
  await page.context().setOffline(false);
  await expect.poll(() => today(ama)).toMatchObject({ sleep_hours: 8, sore: { back: 1 }, easy_moves_minutes: 3 });
});

test('Recovery only shows what still matters, and the rest is one tap away', async ({ ama, open }) => {
  await ama.did(1, 'A', legs);
  const page = await open(ama), muscles = page.locator('.sec').filter({ has: page.getByRole('heading', { name: 'Each muscle' }) }).locator('.rec-m'), week = page.getByRole('heading', { name: 'Your last 7 days' });
  await tab(page, 'Recovery');
  await expect(page.getByText(/^The other \d+ are ready\.$/)).toBeVisible();
  const few = await muscles.count();
  for (const words of await muscles.allTextContents()) expect(words).not.toMatch(/Ready$/);
  await tap(page, 'Show all');
  await expect.poll(() => muscles.count()).toBeGreaterThan(few);
  await tap(page, 'Show fewer');
  await expect(muscles).toHaveCount(few);
  // Seven empty days say nothing. What to do when it goes wrong is always there.
  await expect(week).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'When to stop and get help' })).toBeVisible();
  await choose(page, 'Hours of sleep last night', '7');
  await choose(page, 'How you feel', 'All right');
  await expect(week).toBeVisible();
  await tab(page, 'Today');
  await tab(page, 'Recovery');
  await expect(page.getByText('7 hours of sleep, feeling all right')).toBeVisible();
  await expect(page.getByRole('group', { name: 'How you feel' })).toHaveCount(0);
  await tap(page, 'Change how you are today');
  await expect(page.getByRole('group', { name: 'How you feel' }).getByRole('button', { name: 'All right' })).toHaveAttribute('aria-pressed', 'true');
});
