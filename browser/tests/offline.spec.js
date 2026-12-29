// In a gym without a signal. Everything in a workout works, and it is sent later.
import { card, everySet, expect, next, says, tab, tap, test } from '../fitplate.js';

// Once the app has its copy on the phone.
async function loseConnection(page) {
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await page.context().setOffline(true);
}
async function wholeWorkout(page) {
  await tap(page, 'Start workout');
  await everySet(page);
  await next(page, 'Finish workout');
}

test('two workouts without a connection are both sent later', async ({ ama, open }) => {
  test.setTimeout(60_000);
  const page = await open(ama);
  await loseConnection(page);
  await wholeWorkout(page);
  await expect(page.getByText('Saved on this phone. Your next weights are worked out when it syncs.')).toBeVisible();
  await tap(page, 'Train again today');
  await wholeWorkout(page);
  await tab(page, 'Progress');
  await expect(card(page, 'Past workouts').getByText('Saved on this phone')).toHaveCount(2);
  expect(await ama.history()).toEqual([]);
  await page.context().setOffline(false);
  await expect.poll(async () => (await ama.history()).map(w => w.label).sort()).toEqual(['A', 'B']);
  await expect(card(page, 'Past workouts').getByText('Saved on this phone')).toHaveCount(0);
  await expect(card(page, 'Past workouts').getByText('Today')).toHaveCount(2);
});

test('the app opens without a connection, in the middle of a workout', async ({ ama, server, open }) => {
  const page = await open(ama);
  await page.evaluate(async () => { await navigator.serviceWorker.ready; });
  await tap(page, 'Start workout');
  await next(page, 'Set 1 done');
  await server.off(); // nothing answers any more
  await page.reload();
  await expect(page.getByText('1 of 12 sets')).toBeVisible();
  await next(page, 'Set 2 done');
  await expect(page.getByText('2 of 12 sets')).toBeVisible();
});

test('a weight and a walk without a connection', async ({ ama, open }) => {
  const page = await open(ama);
  await loseConnection(page);
  await tab(page, 'Progress');
  await page.getByLabel("Today's weight in kg").fill('70.4');
  await tap(page, 'Save');
  await says(page, 'Saved 70.4 kg');
  const walk = page.getByRole('button', { name: /^Walk on/ }).and(page.locator(':enabled')).last();
  await walk.click();
  await expect(walk).toHaveAttribute('aria-pressed', 'true');
  await page.context().setOffline(false);
  await expect.poll(async () => { const p = await ama.api('GET', '/v1/progress'); return [p.weight.days.map(d => d.weight_kg), p.activity.walk_days.length]; }).toEqual([[70.4], 1]);
});

test('signing in needs a connection, and says so', async ({ ama, open }) => {
  const page = await open(ama, { signIn: false });
  await loseConnection(page);
  await page.getByLabel('Email').fill(ama.email);
  await page.getByLabel('Password').fill('whatever it is');
  await tap(page, 'Sign in');
  await expect(page.getByRole('alert')).toHaveText('No connection. You need to be online to sign in.');
});
