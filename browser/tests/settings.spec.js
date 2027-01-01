// Settings: what it says, its pages for food, the workout options and a newer version of the app.
import { account, closeAll, expect, openRow, question, says, tab, tap, test } from '../fitplate.js';

const sheet = page => page.getByRole('dialog').last();
const row = (page, name) => page.getByRole('button', { name: new RegExp(`^${name}`) }).last();
const done = page => sheet(page).getByRole('button', { name: 'Done' }).click();
const eats = async who => (await who.api('GET', '/v1/meals')).settings;

test('your name has its own small page, and a message shows only when there is one', async ({ ama, open }) => {
  const page = await open(ama);
  await account(page);
  for (const name of ['Training and food', 'People', 'This phone', 'Your account']) await expect(sheet(page).getByRole('heading', { name, exact: true })).toBeVisible();
  await expect(sheet(page).getByText(/synced|still to sync|No connection/)).toHaveCount(0);
  await tap(page, 'Edit your name');
  await page.getByRole('textbox', { name: 'Your name' }).fill('Yaa');
  await tap(page, 'Save name');
  await says(page, 'Name saved');
  await expect(sheet(page).getByText('Yaa', { exact: true })).toBeVisible();
  await expect.poll(async () => (await ama.api('GET', '/v1/me')).name).toBe('Yaa');
  await page.context().setOffline(true);
  await expect(sheet(page).getByText('No connection. Nothing is waiting to be sent.')).toBeVisible();
});

test('signing out everywhere asks first', async ({ ama, open }) => {
  const page = await open(ama), other = await open(ama);
  await account(page);
  await tap(page, 'Sign out on every device');
  await expect(question(page)).toContainText('sign in again on each one');
  await question(page).getByRole('button', { name: 'Stay signed in' }).click();
  expect((await ama.api('GET', '/v1/me')).name).toBe('Ama');
  await tap(page, 'Sign out on every device');
  await question(page).getByRole('button', { name: 'Sign out everywhere' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await other.reload();
  await expect(other.getByText(/You've been signed out/)).toBeVisible();
});

test('a partner who sees nothing yet is not just "linked"', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  const page = await open(ama);
  await account(page);
  await expect(row(page, 'Partner and sharing')).toContainText('Choose what Kofi can see');
  await openRow(page, 'Partner and sharing');
  await tap(sheet(page), 'Save');
  await done(page);
  await expect(row(page, 'Partner and sharing')).toContainText('Linked with Kofi');
});

test('the food settings list your answers, and each has its own page', async ({ ama, open }) => {
  const page = await open(ama);
  await account(page);
  await openRow(page, 'Your food');
  for (const [name, words] of [['Health', 'Not answered yet'], ['Daily calories', 'No target'], ['Meals in a day', 'Breakfast, lunch and dinner'], ['Cooking and shopping', 'Cook every day, shop every week'], ['What you eat', 'Balanced'], ['Fasting', 'Off']]) await expect(row(page, name)).toContainText(words);
  // The health question is one tap away from where it is needed, and its answer isn't on the list.
  await openRow(page, 'Daily calories');
  await tap(page, 'Go to the health question');
  await tap(sheet(page), 'No');
  await says(page, 'Saved');
  await done(page);
  await expect(page.getByLabel('Height, cm')).toBeVisible();
  await done(page);
  await expect(row(page, 'Health')).toHaveText(/^Health\s*Answered$/);

  // Ticks that aren't saved are never lost without a word.
  await openRow(page, 'What you eat');
  await tap(page, 'Fish');
  await done(page);
  await question(page).getByRole('button', { name: "Don't save" }).click();
  await expect(row(page, 'What you eat')).toHaveText(/Balanced$/);
  await openRow(page, 'What you eat');
  await expect(page.getByRole('button', { name: 'Fish', exact: true })).toHaveAttribute('aria-pressed', 'false');
  await tap(page, 'Fish');
  await done(page);
  await question(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(row(page, 'What you eat')).toContainText('Balanced, without fish');
  expect((await eats(ama)).avoid).toEqual(['fish']);

  await openRow(page, 'Fasting');
  await page.getByRole('radio', { name: /^Fast 14/ }).click();
  await page.getByLabel('The year you were born').fill('1992');
  await tap(sheet(page), 'Save');
  await expect(sheet(page).getByRole('button', { name: 'Use these hours' })).toBeVisible();
  await page.keyboard.press('Escape');
  await question(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(row(page, 'Fasting')).toContainText('14 hours, eating');
  expect((await eats(ama)).fast_hours).toBe(14);
  await closeAll(page);

  // From another page, only the page it is about.
  await tab(page, 'Market');
  await tap(page, 'Cooking and shopping');
  await expect(page.getByRole('radio', { name: /^Every week/ })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('workout options for every workout, but not in the middle of one', async ({ ama, open }) => {
  const page = await open(ama), me = async () => ama.api('GET', '/v1/me'), was = await me();
  await account(page);
  await openRow(page, 'Workout options');
  await sheet(page).getByRole('switch', { name: /warm-up first/ }).click();
  await sheet(page).getByRole('switch', { name: /^Pair exercises/ }).click();
  await expect(sheet(page).getByText('Who is training?')).toHaveCount(0);
  await tap(sheet(page), /^Countdown times/);
  await expect(page.getByRole('heading', { name: 'Countdown times' })).toBeVisible();
  await expect.poll(async () => { const { warm_up, pair_exercises } = await me(); return [warm_up, pair_exercises]; }).toEqual([!was.warm_up, !was.pair_exercises]);
  await closeAll(page);
  await tap(page, 'Start workout');
  await page.getByRole('button', { name: /^Back to today/ }).click();
  await account(page);
  await expect(row(page, 'Reminders')).toBeVisible();
  await expect(row(page, 'Workout options')).toHaveCount(0);
});

test('looking for a newer version, and getting it', async ({ ama, open }) => {
  const page = await open(ama, { serviceWorkers: 'block' });
  await account(page);
  await expect(row(page, 'Check for updates')).toContainText(/You have the latest version, [0-9a-f]{6}/);
  await tap(page, /^Check for updates/);
  await says(page, 'You have the latest version');
  await page.route('**/sw.js', route => route.fulfill({ contentType: 'text/javascript', body: "const CACHE = 'fitplate-0123456789abcdef';" }));
  await tap(page, /^Check for updates/);
  await says(page, 'There is a new version');
  await tap(page, /^Update FitPlate/);
  await says(page, 'FitPlate is up to date');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.unroute('**/sw.js'); // it would answer without a connection too
  await page.context().setOffline(true);
  await page.waitForFunction(() => !navigator.onLine);
  await account(page);
  await tap(page, /^Check for updates/);
  await says(page, 'Connect to the internet to check');
});

test('a tap while it is already looking for a new version gets its answer', async ({ ama, open }) => {
  const page = await open(ama, { serviceWorkers: 'block' });
  let go;
  const wait = new Promise(yes => { go = yes; });
  await page.route('**/sw.js', async route => { await wait; await route.continue(); });
  await account(page);
  await expect(row(page, 'Check for updates')).toContainText('Checking…');
  await tap(page, /^Check for updates/);
  go();
  await says(page, 'You have the latest version');
});
