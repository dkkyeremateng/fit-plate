// Two accounts. Nobody may see more than the other person chose to share.
import { account, card, expect, next, openRow, question, says, session, tab, tap, test } from '../fitplate.js';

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
  await expect(hers.getByText("Kofi isn't sharing workouts or weight with you.")).toBeVisible();
  await tap(his, 'Unlink from Ama');
  await question(his).getByRole('button', { name: 'Unlink' }).click();
  await says(his, 'Unlinked from Ama');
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
  await expect(his.getByRole('button', { name: 'See what comes next' })).toBeVisible();
  await expect(his.getByText('Ama cheered you')).toBeHidden();
});
