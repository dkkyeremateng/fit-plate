// Follow along: the phone leads the whole workout, and nobody touches it again after Start.
import { dock, expect, next, says, tap, test } from '../fitplate.js';

// Time on the page runs as fast as the test asks. Steps are short, as the app counts every second.
async function until(page, there, minutes) {
  for (let s = 0; s < minutes * 60; s += 20) {
    if (await there.isVisible()) return s;
    await page.clock.runFor(20_000);
  }
  throw new Error(`Not there after ${minutes} minutes`);
}

test('a whole workout without touching the phone', async ({ ama, open }) => {
  test.setTimeout(60_000);
  await ama.api('PATCH', '/v1/me', { warm_up: true, follow_along: true, cool_down: true });
  const page = await open(ama, { reducedMotion: 'reduce' });
  await tap(page, 'Start workout');
  await expect(page.getByText(/^Warm-up 1 of/)).toBeVisible();
  await until(page, page.getByText(/^Set 2 of 3\. /), 8);
  await until(page, page.getByText('Next, exercise 3 of 4'), 15);
  await until(page, page.getByText(/^Cool-down 1 of/), 25);
  await until(page, page.getByRole('heading', { name: 'Done for today' }), 8);
  await expect.poll(async () => (await ama.history()).length).toBe(1); // the phone may still be sending it
  const [saved] = await ama.history();
  expect(saved.exercises.map(e => e.sets.length)).toEqual([3, 3, 3, 3]);
  expect(saved.exercises.every(e => e.sets.every(s => s.guided))).toBe(true);
});

test('pausing, and finishing a set by hand', async ({ ama, open }) => {
  await ama.api('PATCH', '/v1/me', { follow_along: true });
  const page = await open(ama, { reducedMotion: 'reduce' });
  await tap(page, 'Start workout');
  await page.clock.runFor(3_000);
  await tap(page, 'Pause');
  const big = page.locator('#guide-big'), was = await big.textContent();
  await page.clock.runFor(30_000);
  await expect(big).toHaveText(was);
  await dock(page).getByRole('button', { name: 'Do it by hand' }).click();
  await expect(dock(page).getByRole('button', { name: 'Set 1 done' })).toBeVisible();
});

test('swapping the exercise in hand while the phone leads', async ({ ama, open }) => {
  await ama.api('PATCH', '/v1/me', { follow_along: true });
  const page = await open(ama, { reducedMotion: 'reduce' }), swap = page.getByRole('dialog', { name: 'Swap exercise' });
  await tap(page, 'Start workout');
  await tap(page, 'Start now');
  await tap(page, /^Options for/);
  await page.getByRole('dialog').getByRole('button', { name: /^Swap exercise/ }).click();
  await swap.getByRole('button', { name: /^Dumbbell Glute Bridge/ }).click();
  await says(page, 'Swapped to Dumbbell Glute Bridge');
  await expect(page.getByRole('heading', { name: 'Dumbbell Glute Bridge' })).toBeVisible();
  await tap(page, 'Start now'); // its own break first
  await until(page, page.getByText(/^Set 2 of 3\. /), 8);
});
