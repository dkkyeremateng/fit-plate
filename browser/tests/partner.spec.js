// Two accounts. Nobody may see more than the other person chose to share.
import { account, bodyOnly, card, dock, expect, next, openRow, question, says, session, tab, tap, test, trainTogether } from '../fitplate.js';

const sharing = async page => { await account(page); await openRow(page, 'Partner and sharing'); };

test('linking with a code, sharing and unlinking', async ({ ama, kofi, open }) => {
  await kofi.did(1, 'A', { goblet_squat: [9, 11, 10] });
  await kofi.api('PUT', `/v1/weights/${(await kofi.history())[0].performed_on}`, { weight_kg: 83.7 });
  const hers = await open(ama), his = await open(kofi);
  await sharing(hers);
  await tap(hers, 'Invite your partner');
  await tap(hers, 'Make invite code');
  const code = await hers.locator('.code').textContent();
  await sharing(his);
  await his.getByLabel('Invite code').fill(code);
  await tap(his, 'Use code');
  await expect(his.getByRole('heading', { name: 'Link with Ama?' })).toBeVisible();
  await tap(his, 'Link with Ama');
  await says(his, 'Linked with Ama');
  // He shares workouts and not his weight, which is how the choices start.
  await hers.reload();
  await tab(hers, 'Us');
  await tap(hers, 'Kofi');
  await expect(card(hers, 'Past workouts').getByText(/, 3 sets/)).toBeVisible();
  await expect(hers.getByText('83.7')).toHaveCount(0);
  await expect(hers.getByRole('heading', { name: 'Weight' })).toHaveCount(0);
  // He stops sharing his workouts.
  await his.getByRole('switch', { name: /^Workouts and walks/ }).click();
  await expect(his.getByRole('switch', { name: /^Workouts and walks/ })).toHaveAttribute('aria-checked', 'false');
  await hers.reload();
  await tab(hers, 'Us');
  await tap(hers, 'Kofi');
  await expect(hers.getByText("Kofi isn't sharing workouts, weight or waist with you.")).toBeVisible();
  await tap(his, 'Unlink from Ama');
  await question(his).getByRole('button', { name: 'Unlink' }).click();
  await says(his, 'Unlinked from Ama');
});

test('a waist measurement is private until its own switch is on', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  await ama.api('PUT', '/v1/partner/sharing', { workouts: true, weight: true, meals: true, log_for_me: true });
  const hers = await open(ama), his = await open(kofi), waist = page => card(page, 'Waist');
  await tab(hers, 'Us');
  await tap(hers, 'Just me');
  await tap(hers, 'Measure your waist');
  await expect(hers.getByRole('switch', { name: /^Share with Kofi/ })).not.toBeChecked();
  await hers.getByLabel('Waist, cm').fill('300');
  await hers.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await expect(hers.getByRole('alert').filter({ hasText: 'Use a waist from 40 to 200 cm.' })).toBeVisible();
  await hers.getByLabel('Waist, cm').fill('83,7');
  await hers.getByRole('dialog').getByRole('button', { name: 'Save' }).click();
  await says(hers, 'Saved 83.7 cm');
  await expect.poll(async () => (await ama.api('GET', '/v1/progress')).waist.days.map(d => d.waist_cm)).toEqual([83.7]);
  const look = async () => { await his.reload(); await tab(his, 'Us'); await tap(his, 'Ama'); await expect(card(his, 'Weight')).toBeVisible(); };
  await look();
  await expect(waist(his)).toHaveCount(0);

  await hers.getByRole('switch', { name: /^Share with Kofi/ }).click();
  await expect(hers.getByRole('switch', { name: /^Share with Kofi/ })).toBeChecked();
  await look();
  await expect(waist(his)).toContainText('83.7 cm');
  await expect(waist(his).getByRole('button', { name: 'Add a measurement' })).toHaveCount(0);
  await tap(his, 'All measurements');
  await expect(his.getByRole('dialog')).toContainText('83.7');
  await expect(his.getByRole('dialog').getByRole('button', { name: /^Remove/ })).toHaveCount(0);

  await hers.getByRole('switch', { name: /^Share with Kofi/ }).click();
  await expect(hers.getByRole('switch', { name: /^Share with Kofi/ })).not.toBeChecked();
  await look();
  await expect(waist(his)).toHaveCount(0);
  await expect(his.getByText('83.7')).toHaveCount(0);
});

test('the settings icon on the Us page opens partner and sharing, and your own settings on your own page', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  for (const viewport of [undefined, { width: 1440, height: 900 }]) {
    const page = await open(ama), top = page.getByRole('banner'), icon = top.getByRole('button', { name: /^Partner and sharing/ });
    if (viewport) await page.setViewportSize(viewport);
    await tab(page, 'Us');
    for (const who of ['Together', 'Kofi']) {
      await tap(page, who);
      await expect(page.getByRole('main').getByText('Partner and sharing')).toHaveCount(0);
      await icon.click();
      await expect(page.getByRole('dialog').getByRole('heading', { name: 'Partner and sharing' })).toBeVisible();
      await tap(page, 'Done');
      await expect(page.getByRole('dialog')).toHaveCount(0);
    }
    await tap(page, 'Just me');
    await expect(icon).toHaveCount(0);
    await account(page);
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  }
});

test('training together on one phone', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
  const page = await open(ama), dock = page.getByRole('region', { name: 'Next step' });
  await tab(page, 'Train');
  await tap(page, 'By hand');
  await page.getByRole('group', { name: 'Who is training' }).getByRole('button', { name: 'Together' }).click();
  await page.getByRole('group', { name: 'Dumbbells' }).getByRole('button', { name: 'A pair each' }).click();
  await tap(page, 'Done');
  await tap(page, 'Start workout');
  await dock.getByRole('button', { name: 'Ama: Set 1 done' }).click();
  await next(page, 'Kofi: Set 1 done');
  await session(page, 'Finish workout');
  await question(page).getByRole('button', { name: 'Finish workout' }).click();
  await says(page, 'Workout saved');
  for (const who of [ama, kofi]) await expect.poll(async () => (await who.history())[0]?.exercises.map(e => e.sets.length)).toEqual([1]);
});

const saved = async who => (await who.history())[0]?.exercises.map(e => [e.exercise_id, e.sets.map(s => [s.reps, s.target_reps])]);
const finish = async page => {
  await session(page, 'Finish workout');
  await question(page).getByRole('button', { name: 'Finish workout' }).click();
  await says(page, 'Workout saved');
};

test('each their own reps, hands-free', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
  await ama.api('PATCH', '/v1/me', { follow_along: true });
  const page = await open(ama, { reducedMotion: 'reduce' });
  await trainTogether(page);
  await page.getByRole('group', { name: 'Dumbbells' }).getByRole('button', { name: 'A pair each' }).click();
  await tap(page, 'Done');
  await tap(page, 'Start workout');
  const plan = page.locator('.p-plan .fix');
  await expect(plan).toHaveCount(2);
  const was = await Promise.all([0, 1].map(async i => Number(/(\d+) reps/.exec(await plan.nth(i).textContent())[1])));
  await tap(page, 'Fewer reps for Ama');
  await tap(page, 'Fewer reps for Ama');
  await tap(page, 'More reps for Kofi');
  const now = [was[0] - 2, was[1] + 1];
  for (const i of [0, 1]) await expect(plan.nth(i)).toContainText(`${now[i]} reps`);
  await tap(page, 'Start now');
  for (let i = 0; i < 20 && !await page.getByText(/^Set 2 of 3/).isVisible(); i++) await page.clock.runFor(10_000);
  // The next set starts from what they chose.
  for (const i of [0, 1]) await expect(plan.nth(i)).toContainText(`${now[i]} reps`);
  await finish(page);
  for (const [i, who] of [ama, kofi].entries()) await expect.poll(() => saved(who)).toEqual([['goblet_squat', [[now[i], now[i]]]]]);
});

test('choosing the reps when training alone, hands-free', async ({ ama, open }) => {
  await ama.api('PATCH', '/v1/me', { follow_along: true });
  const page = await open(ama, { reducedMotion: 'reduce' });
  await tap(page, 'Start workout');
  const plan = page.locator('.p-plan .fix'), was = Number(/(\d+) reps/.exec(await plan.textContent())[1]);
  await tap(page, 'More reps for your next set');
  await expect(plan).toContainText(`${was + 1} reps`);
  await tap(page, 'Start now');
  await expect(page.locator('#guide-small')).toHaveText(`of ${was + 1}`);
});

for (const mine of [false, true]) {
  test(`${mine ? 'the phone\'s owner' : 'a partner'} on body weight only, and equipment for the other`, async ({ ama, kofi, server, open }) => {
    server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
    await bodyOnly(mine ? ama : kofi);
    const page = await open(ama), kit = mine ? kofi : ama, light = mine ? ama : kofi, needs = page.locator('.need').filter({ visible: true });
    await tab(page, 'Train');
    await expect(needs).toHaveText([mine ? /^No equipment needed\s*$/ : /^You'll need\s+Dumbbells/]); // alone
    await trainTogether(page);
    await expect(page.getByRole('dialog').getByText(/so you each get your own version of an exercise/)).toBeVisible();
    await expect(page.getByRole('group', { name: 'Dumbbells' })).toHaveCount(0); // nothing to share
    await tap(page, 'Done');
    await expect(needs).toHaveText(mine ? [/^You need no equipment\s*$/, /^Kofi will need\s+Dumbbells/] : [/^You'll need\s+Dumbbells/, /^Kofi needs no equipment\s*$/]);
    await tap(page, 'Start workout');
    await expect(page.getByRole('heading', { name: 'Dumbbell Goblet Squat' })).toBeVisible();
    await expect(page.getByRole('heading', { name: 'Bodyweight Squat' })).toBeVisible();
    await expect(page.locator(`[data-active-set] .p-num`)).toHaveCount(3); // reps for both, weight for one
    await dock(page).getByRole('button', { name: 'Ama: Set 1 done' }).click();
    await next(page, 'Kofi: Set 1 done');
    await finish(page);
    await expect.poll(async () => (await saved(kit))?.map(e => [e[0], e[1].length])).toEqual([['goblet_squat', 1]]);
    await expect.poll(async () => (await saved(light))?.map(e => [e[0], e[1].length])).toEqual([['air_squat', 1]]);
    expect((await light.history())[0].exercises[0].sets[0].weight_kg).toBeNull();
  });
}

test('sending one workout, and a cheer back', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  await kofi.did(5, 'A', { goblet_squat: [8, 10] });
  await kofi.did(1, 'B', { rdl: [9, 11, 10] });
  await kofi.did(0, 'A', { goblet_squat: [9, 11, 10] });
  const his = await open(kofi);
  await tab(his, 'Train');
  await tap(his, 'Share with Ama');
  await expect(his.getByText('Shared with Ama')).toBeVisible();
  // He shares nothing else, so she sees this one workout and not yesterday's.
  const hers = await open(ama);
  await expect(hers.getByText('Kofi shared a workout')).toBeVisible();
  await expect(hers.getByText('Dumbbell Goblet Squat, 9 kg × 11')).toBeVisible();
  await expect(hers.getByText('Dumbbell Romanian Deadlift, 9 kg')).toHaveCount(0);
  await tap(hers, 'Cheer');
  await says(hers, 'Kofi will see your cheer');
  await expect(hers.getByText('Kofi shared a workout')).toBeHidden();
  await his.reload();
  await expect(his.getByText('Ama cheered you')).toBeVisible();
  await tap(his, 'Thanks');
  await expect(his.getByText('Ama cheered you')).toBeHidden();
  await his.reload();
  await expect(his.locator('.tl.lift.done')).toBeVisible();
  await expect(his.getByText('Ama cheered you')).toBeHidden();
});
