// The first time someone does a lift, their first set says whether the weight fits, and the rest of the sets follow.
import { bodyOnly, dock, everySet, expect, next, says, tap, test, trainTogether } from '../fitplate.js';

const SQUAT = 'goblet_squat', ask = page => page.locator(`[data-first-set="${SQUAT}"]`);
const how = (page, answer, who) => ask(page).getByRole('group', { name: `How the weight was${who ? ` for ${who}` : ''}`, exact: true }).getByRole('button', { name: answer });
const weights = (who, ...kg) => who.api('PUT', '/v1/me/equipment', { items: ['dumbbells'], dumbbell_weights_kg: kg });
const ready = (page, words) => expect(dock(page).getByRole('button', { name: words })).toBeVisible();
const target = async who => (await who.api('GET', '/v1/training')).workouts[0].exercises[0].targets[0].target;

test('too light twice, by hand, and the next workout starts from what fits', async ({ ama, open }) => {
  await weights(ama, 5, 6, 7, 12);
  const page = await open(ama);
  await tap(page, 'Start workout');
  await expect(ask(page)).toHaveCount(0);
  await next(page, 'Set 1 done');
  await how(page, 'Too light').click();
  await expect(how(page, 'Too light')).toHaveAttribute('aria-pressed', 'true');
  await expect(ask(page)).toContainText('7 kg from the next set.');
  await ready(page, /Start set 2\s*7 kg × 10/);
  // Asked again after a change. The next weight is too far off, so it's more reps.
  await next(page, 'Start set 2');
  await next(page, 'Set 2 done');
  await expect(how(page, 'Too light')).toHaveAttribute('aria-pressed', 'false');
  await how(page, 'Too light').click();
  await expect(ask(page)).toContainText('The next weight up is a big step, so do 12 reps instead.');
  await ready(page, /Start set 3\s*7 kg × 12/);
  await everySet(page);
  await tap(page, 'Finish workout');
  await says(page, 'Workout saved');
  await expect.poll(async () => (await ama.history())[0]?.status).toBe('finished');
  const [saved] = await ama.history();
  expect(saved.exercises[0].sets.map(s => [s.weight_kg, s.reps])).toEqual([[6, 10], [7, 10], [7, 12]]);
  const then = await target(ama);
  expect(then.weight_is_a_guess).toBe(false);
  expect(then.sets.map(s => s.weight_kg)).toEqual([7, 7, 7]);
});

test('too heavy, a change of mind, and a set that is not done after all', async ({ ama, open }) => {
  await weights(ama, 5, 6, 7);
  const page = await open(ama);
  await tap(page, 'Start workout');
  await next(page, 'Set 1 done');
  await how(page, 'Too heavy').click();
  await ready(page, /Start set 2\s*5 kg × 10/);
  await how(page, 'About right').click();
  await expect(ask(page)).toContainText('The weight stays the same.');
  await ready(page, /Start set 2\s*6 kg × 10/);
  await how(page, 'Too light').click();
  await ready(page, /Start set 2\s*7 kg × 10/);
  await how(page, 'Too light').click(); // the same again takes it back
  await ready(page, /Start set 2\s*6 kg × 10/);
  await how(page, 'Too heavy').click();
  await page.reload(); // it is kept
  await ready(page, /Set 2 done\s*5 kg × 10/); // the rest is over
  await expect(how(page, 'Too heavy')).toHaveAttribute('aria-pressed', 'true');
  await next(page, 'Set 2 done');
  await how(page, 'Too heavy').click();
  await expect(ask(page)).toContainText("That's your lightest, so do 7 reps instead.");
  await ready(page, /Start set 3\s*5 kg × 7/);
  await how(page, 'About right').click();
  await ready(page, /Start set 3\s*5 kg × 10/);
});

test('undoing the first set takes the answer back', async ({ ama, open }) => {
  await weights(ama, 5, 6, 7);
  const page = await open(ama);
  await tap(page, 'Start workout');
  await next(page, 'Set 1 done');
  await how(page, 'Too light').click();
  await page.getByRole('button', { name: /^Undo set 1|^Set 1.*done/ }).first().click();
  await ready(page, /Set 1 done\s*6 kg × 10/);
  await expect(ask(page)).toHaveCount(0);
});

test('not asked about a lift done before, or without a weight', async ({ ama, kofi, open }) => {
  await ama.did(4, 'A', { [SQUAT]: [6, 10] });
  await ama.did(2, 'B', { rdl: [6, 10] });
  await bodyOnly(kofi);
  for (const who of [ama, kofi]) {
    const page = await open(who);
    await tap(page, 'Start workout');
    await next(page, 'Set 1 done');
    await ready(page, /^Start set 2/);
    await expect(page.locator('[data-first-set]')).toHaveCount(0);
  }
});

test('hands-free: the plates change, and so does the time for them', async ({ ama, open }) => {
  await ama.api('PATCH', '/v1/me', { follow_along: true });
  const page = await open(ama, { reducedMotion: 'reduce' });
  await tap(page, 'Start workout');
  await next(page, 'Start now');
  for (let s = 0; s < 120 && !await ask(page).isVisible(); s += 5) await page.clock.runFor(5_000);
  const left = async () => Number(await page.locator('#guide-big').textContent()), before = await left();
  await expect(page.locator('#guide-word')).toHaveText('Rest');
  await how(page, 'Too light').click();
  await expect(page.locator('#guide-word')).toHaveText('Change the plates');
  expect(await left()).toBeGreaterThan(before + 10);
  await expect(page.locator('[data-plates]')).toBeVisible();
  // Nearly over, then the plates stay on after all: still a moment to get in position.
  await page.clock.runFor((await left() - 12) * 1000);
  await how(page, 'Too light').click();
  await expect(page.locator('#guide-word')).toHaveText('Get in position');
  expect(await left()).toBeGreaterThan(5);
});

test('two people, each with their own weights', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
  await kofi.api('PUT', '/v1/partner/sharing', { workouts: true, weight: false, meals: false, log_for_me: true });
  await weights(ama, 6, 7);
  await weights(kofi, 5, 9);
  const page = await open(ama);
  await trainTogether(page);
  await tap(page, 'A pair each');
  await tap(page, 'Done');
  await tap(page, 'Start workout');
  await next(page, 'Ama: Set 1 done');
  await expect(how(page, 'Too light', 'Kofi')).toHaveCount(0);
  await next(page, 'Kofi: Set 1 done');
  await how(page, 'Too light', 'Ama').click();
  await how(page, 'Too light', 'Kofi').click();
  await ready(page, /^Ama: Start set 2\s*7 kg × 10/);
  await ready(page, /^Kofi: Start set 2\s*5 kg × 12/); // 9 kg is too far off
});
