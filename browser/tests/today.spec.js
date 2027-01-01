// The first page, light and dark, and what changes when a new day starts.
import { account, expect, leavePlayer, next, says, setsDone, tab, tap, test } from '../fitplate.js';

test('Today: a walk, a weight, and the days of this week', async ({ ama, open }) => {
  const page = await open(ama), walk = page.getByRole('switch', { name: /^Go for a walk|^Walked today/ });
  await walk.click();
  await expect(walk).toHaveAttribute('aria-checked', 'true');
  await page.getByRole('button', { name: /^Weigh in/ }).click();
  await page.getByLabel("Today's weight in kg").fill('70.4');
  await tap(page, 'Save');
  await says(page, 'Saved 70.4 kg');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: /^70\.4 kg/ })).toBeVisible();
  await expect.poll(async () => { const p = await ama.api('GET', '/v1/progress'); return [p.weight.days.map(d => d.weight_kg), p.activity.walk_days.length]; }).toEqual([[70.4], 1]);
  const days = page.getByRole('group', { name: 'This week' }).getByRole('button'), other = days.and(page.locator('[aria-pressed=false]')).first();
  await expect(days).toHaveCount(7);
  await other.click();
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeHidden();
  await tap(page, 'Back to today');
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
});

test('logging asks only for what is not in yet', async ({ ama, open }) => {
  const page = await open(ama), sheet = page.getByRole('dialog', { name: 'Log something' });
  const walk = sheet.getByRole('switch', { name: /^A walk today/ }), weight = sheet.getByLabel("Today's weight in kg"), past = sheet.getByRole('button', { name: /^A workout from another day/ });
  await tap(page, 'Log something');
  await expect(past).toBeVisible();
  await walk.click();
  await expect(walk).toHaveAttribute('aria-checked', 'true'); // it can still be taken back
  await weight.fill('70.4');
  await tap(page, 'Save');
  await expect(sheet).toBeHidden();
  await tap(page, 'Log something');
  await expect(sheet.getByRole('button', { name: /^Weekly check-in/ })).toBeVisible();
  await expect(walk).toHaveCount(0);
  await expect(weight).toHaveCount(0);
  await expect(past).toBeVisible();
  await page.keyboard.press('Escape');
  await ama.did(0, 'A', { goblet_squat: [9, 11, 10] });
  await page.reload();
  await tap(page, 'Log something');
  await expect(sheet.getByRole('button', { name: /^Weekly check-in/ })).toBeVisible();
  await expect(past).toHaveCount(0);
  await page.keyboard.press('Escape');
  // A wrong weight can still be put right.
  await page.getByRole('button', { name: /^70\.4 kg/ }).click();
  await page.getByLabel('Weight, kg').fill('71.2');
  await tap(page, 'Save');
  await tap(page, 'Done');
  await expect(page.getByRole('button', { name: /^71\.2 kg/ })).toBeVisible();
});

test('a workout under way waits while you look around', async ({ ama, open }) => {
  const page = await open(ama);
  await tap(page, 'Start workout');
  await next(page, 'Set 1 done');
  await leavePlayer(page);
  await expect(page.getByRole('button', { name: 'Carry on, 1 set done' })).toBeVisible();
  await tab(page, 'You');
  await page.getByRole('button', { name: /Back to it$/ }).click();
  await setsDone(page, 1);
});

test('dark is remembered on this phone, and shows from the first moment', async ({ ama, open }) => {
  const page = await open(ama), theme = () => page.evaluate(() => document.documentElement.dataset.theme);
  expect(await theme()).toBe('light');
  await account(page);
  await page.getByRole('group', { name: 'Light or dark' }).getByRole('button', { name: 'Dark' }).click();
  expect(await theme()).toBe('dark');
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => { window.first = document.documentElement.dataset.theme; }));
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  expect(await page.evaluate(() => window.first)).toBe('dark');
});

test('dark follows the phone until someone chooses', async ({ ama, open }) => {
  const page = await open(ama, { colorScheme: 'dark' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.emulateMedia({ colorScheme: 'light' });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
});

test('a new day starts while the app is open', async ({ ama, open }) => {
  const page = await open(ama), title = page.getByRole('heading', { level: 1 }), was = await title.textContent();
  await page.getByRole('switch', { name: /^Go for a walk/ }).click();
  await page.clock.fastForward('13:00:00');
  await expect(title).not.toHaveText(was);
  await expect(page.getByRole('switch', { name: /^Go for a walk/ })).toHaveAttribute('aria-checked', 'false');
});

/* ---- One big card, for what is up now ---- */
const at = async (page, hour, minute = 0) => { await page.clock.setSystemTime(await page.evaluate(([h, m]) => new Date().setHours(h, m, 0, 0), [hour, minute])); await page.clock.runFor(61_000); };
const fasting = async who => { await who.api('PATCH', '/v1/meals/settings', { health_condition: false, birth_year: 1992, hours: { workout: 330 } }); await who.api('PATCH', '/v1/meals/settings', { fast_hours: 16, eating_from: 720 }); };
async function oneCard(page, words) {
  const big = page.locator('.now-block, .day-done');
  await expect(big.filter({ hasText: words })).toBeVisible();
  await expect(big).toHaveCount(1);
}

test('only what is up now has a big card', async ({ ama, open }) => {
  await fasting(ama);
  const page = await open(ama), fast = page.locator('.tl.fast').first();
  await at(page, 2);
  await oneCard(page, 'Start workout');
  await expect(fast).toContainText(/Fasting, 9 h 5\d min to go/);
  await fast.getByRole('button').click();
  await expect(page.locator('.fast-card')).toContainText('Fasting until 12 noon');
  await page.keyboard.press('Escape');
  await at(page, 9); // the workout was hours ago, and the first meal comes after the fast
  await oneCard(page, 'to go');
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  await at(page, 12, 5);
  await oneCard(page, 'Breakfast');
  await at(page, 23);
  await oneCard(page, "That's today");
  await expect(page.locator('.tl.fast').last()).toContainText(/Fasting, 1[23] h/);
});

test('a workout whose muscles still rest waits for the afternoon', async ({ ama, open }) => {
  await fasting(ama);
  const page = await open(ama), ended = await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 1); return d.setHours(5, 15, 0, 0); });
  const sets = [0, 1, 2].map(() => ({ weight_kg: 20, reps: 12, target_reps: 12 }));
  await ama.api('PUT', `/v1/workouts/${crypto.randomUUID()}`, { revision: 1, label: 'A', status: 'finished', started_at: new Date(ended - 2e6).toISOString(), finished_at: new Date(ended).toISOString(), exercises: ['goblet_squat', 'rdl'].map(exercise_id => ({ exercise_id, sets })) });
  await page.reload();
  const lift = page.locator('.tl.lift');
  await at(page, 1, 15);
  await oneCard(page, 'to go');
  await expect(lift).toContainText('2:00 pm');
  await expect(lift).toContainText('Better from this afternoon');
  await at(page, 5, 30); // the usual time
  await oneCard(page, 'An easier day suits you');
  await at(page, 9);
  await oneCard(page, 'to go');
  await at(page, 13, 50);
  await oneCard(page, 'Start workout');
});
