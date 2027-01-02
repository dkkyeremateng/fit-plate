// The days you train: choosing them in your plan, and what Today says on the other ones.
import { account, closeAll, expect, openRow, openTrain, openWorkout, says, tap, test } from '../fitplate.js';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
const saved = async who => { const p = await who.api('GET', '/v1/training/plan'); return [p.workouts_a_week, p.training_days, p.days_chosen]; };
const group = page => page.getByRole('group', { name: 'Days you train' });
const shown = page => group(page).getByRole('button', { pressed: true }).evaluateAll(all => all.map(b => b.getAttribute('aria-label')));
const number = (page, n) => page.getByRole('group', { name: 'Workouts a week' }).getByRole('button', { name: `${n} days` });
const tapDay = (page, day) => group(page).getByRole('button', { name: day }).click();

test('choosing the days you train', async ({ ama, open }) => {
  const page = await open(ama, { serviceWorkers: 'block' }); // in WebKit it would send what the test stops
  await account(page);
  await openRow(page, 'Your plan');
  await expect(page.getByText('These are only our suggestion.')).toBeVisible();
  expect(await shown(page)).toEqual(['Monday', 'Wednesday', 'Friday']);
  await page.getByRole('button', { name: 'Train on Monday, Wednesday and Friday' }).click();
  await expect(page.getByText('Saved as you tap. Your workouts')).toBeVisible();
  await expect.poll(() => saved(ama)).toEqual([3, [1, 3, 5], true]);

  await number(page, 4).click();
  expect(await shown(page)).toEqual(['Monday', 'Tuesday', 'Thursday', 'Friday']);
  await tapDay(page, 'Saturday');
  await says(page, '4 days is the most. Tap one of yours first to drop it');
  await tapDay(page, 'Tuesday');
  await expect(number(page, 3)).toHaveAttribute('aria-pressed', 'true');
  await tapDay(page, 'Saturday');
  await expect(number(page, 4)).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => saved(ama)).toEqual([4, [1, 4, 5, 6], true]);
  await number(page, 2).click(); // the ones with the most rest between them
  await expect.poll(() => saved(ama)).toEqual([2, [1, 4], true]);
  await tapDay(page, 'Monday');
  await says(page, 'Keep at least 2 days. Choose another one first');

  // What couldn't be saved isn't shown as if it was.
  await page.route('**/v1/training/plan/days', route => route.abort());
  await tapDay(page, 'Sunday');
  await expect.poll(() => shown(page)).toEqual(['Monday', 'Thursday']);
  await expect(number(page, 2)).toHaveAttribute('aria-pressed', 'true');
  await page.unroute('**/v1/training/plan/days');

  // New workouts keep the days.
  await tap(page, 'Make my workouts');
  await tap(page, 'Use these workouts');
  await says(page, 'Your new workouts are ready');
  expect(await saved(ama)).toEqual([2, [1, 4], true]);
  await expect(page.getByText('0 of 2 workouts')).toBeVisible();
});

test('a day that is not one of yours is a rest day, and you can still train', async ({ ama, open }) => {
  const now = (new Date().getUTCDay() + 6) % 7, after = n => (now + n) % 7, days = (...list) => ama.api('PUT', '/v1/training/plan/days', { days: list.map(n => after(n) + 1) });
  await days(2, 4);
  const page = await openTrain(open, ama), lift = page.locator('.tl.lift');
  await expect(page.locator('.train-hero')).toContainText(`is next, on ${DAYS[after(2)]}.`);
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(lift).toContainText('Rest day');
  await expect(lift).toContainText(`Next workout on ${DAYS[after(2)]}`);
  await expect(page.locator('.now-block.sky')).toHaveCount(0);
  await openWorkout(page);
  await expect(page.getByText("Today isn't one of your days.")).toBeVisible();
  await expect(page.getByRole('button', { name: 'Not today' })).toHaveCount(0);
  await closeAll(page);
  await page.waitForTimeout(100); // closing takes a step back in the browser, and that cancels a reload

  await days(1, 4);
  await page.reload();
  await expect(lift).toContainText('Next workout tomorrow');
  await expect(lift.getByRole('button')).toHaveCount(1); // only the row itself
  await openWorkout(page);
  await page.getByRole('dialog').getByRole('button', { name: 'Train today' }).click();
  await expect(page.getByRole('region', { name: 'Next step' })).toBeVisible();

  await days(0, 3);
  const again = await open(ama);
  await expect(again.locator('.tl.lift, .now-block.sky').first()).not.toContainText('Rest day');
  await expect(again.getByRole('button', { name: 'Start workout' }).first()).toBeVisible();
});
