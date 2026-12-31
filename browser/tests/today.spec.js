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
