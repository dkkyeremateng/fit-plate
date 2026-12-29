// Two accounts. Nobody may see more than the other person chose to share.
import { card, expect, next, question, says, tab, tap, test } from '../fitplate.js';

const sharing = async (page, dialog = page.getByRole('dialog')) => { await tab(page, 'Progress'); await page.getByRole('button', { name: /^Partner and sharing/ }).click(); return dialog; };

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
  await tab(hers, 'Progress');
  await tap(hers, 'Kofi');
  await expect(card(hers, 'Past workouts').getByText('Yesterday')).toBeVisible();
  await expect(hers.getByText('83.7')).toHaveCount(0);
  await expect(hers.getByRole('heading', { name: 'Weight' })).toHaveCount(0);
  // He stops sharing his workouts.
  await his.getByRole('switch', { name: /^Workouts and walks/ }).click();
  await expect(his.getByRole('switch', { name: /^Workouts and walks/ })).toHaveAttribute('aria-checked', 'false');
  await hers.reload();
  await tab(hers, 'Progress');
  await tap(hers, 'Kofi');
  await expect(hers.getByText("Kofi isn't sharing workouts or weight.")).toBeVisible();
  await tap(his, 'Unlink from Ama');
  await question(his).getByRole('button', { name: 'Unlink' }).click();
  await says(his, 'Unlinked from Ama');
});

test('training together on one phone', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
  const page = await open(ama), dock = page.getByRole('region', { name: 'Next step' });
  await page.getByRole('group', { name: 'Who is training' }).getByRole('button', { name: 'Together' }).click();
  await page.getByRole('group', { name: 'Dumbbells' }).getByRole('button', { name: 'A pair each' }).click();
  await tap(page, 'Start workout');
  await dock.getByRole('button', { name: 'Ama: Set 1 done' }).click();
  await next(page, 'Kofi: Set 1 done');
  await tap(page, 'Finish workout');
  await question(page).getByRole('button', { name: 'Finish workout' }).click();
  await says(page, 'Workout saved');
  for (const who of [ama, kofi]) await expect.poll(async () => (await who.history())[0]?.exercises.map(e => e.sets.length)).toEqual([1]);
});
