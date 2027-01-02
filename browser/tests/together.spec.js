// A meal two people had together. The partner is asked, sees the name and the time, and nothing else.
import { randomUUID } from 'node:crypto';
import { expect, onPhone, says, tab, tap, test } from '../fitplate.js';

const logs = async who => (await who.api('GET', '/v1/meals/logs')).logs;
const sheet = page => page.getByRole('dialog').last();
const offer = (page, name) => page.getByRole('region', { name: `A meal with ${name}` });
const DOT = { name: 'lunch.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAE0lEQVR4nGO4eUkBK2KglwTU0gBlWCQBhzQyOQAAAABJRU5ErkJggg==', 'base64') };
const today = page => page.evaluate(() => new Date().toLocaleDateString('en-CA'));
const had = (date, more) => ({ date, time_id: 'lunch', time_name: 'Lunch', planned: false, meal_id: null, name: 'Banku and okro', amount: 'all', kcal: 777, protein_g: 31, carbs_g: 90, with_partner: true, ...more });

test('a meal had together: typed in with its figures, added by the partner with their own', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  const hers = await open(ama);
  await hers.getByRole('button', { name: 'Log lunch' }).click();
  await hers.getByRole('radio', { name: /^Something else/ }).click();
  await hers.getByLabel('What was it?').fill('Jollof with fried chicken');
  await hers.getByLabel('Calories, if you know them').fill('1150');
  await hers.getByLabel('Protein').fill('50');
  await hers.getByLabel('Carbs').fill('140');
  await hers.getByLabel('Fat').fill('501');
  const both = sheet(hers).getByRole('switch', { name: /^Kofi had it too/ }), show = sheet(hers).getByRole('switch', { name: /^Show Kofi this picture/ });
  await expect(both).toHaveAttribute('aria-checked', 'false');
  await sheet(hers).locator('input[type=file]').setInputFiles(DOT);
  await expect(sheet(hers).getByAltText('What you had')).toBeVisible();
  await expect(show).toHaveCount(0); // only for a meal you had together
  await both.click();
  await expect(show).toHaveAttribute('aria-checked', 'false');
  await show.click();
  await tap(hers, 'Save');
  await expect(sheet(hers).getByRole('alert')).toHaveText('Enter fat as one number from 0 to 500 g, or leave it empty.');
  await hers.getByLabel('Fat').fill('45');
  await tap(hers, 'Save');
  await says(hers, 'Lunch logged with Kofi');
  await expect.poll(async () => (await logs(ama)).map(l => [l.name, l.kcal, l.protein_g, l.carbs_g, l.fat_g, l.with, l.share_photo, !!l.photo])).toEqual([['Jollof with fried chicken', 1150, 50, 140, 45, 'Kofi', true, true]]);
  await expect(hers.locator('.tl.meal.done')).toContainText(/Lunch, \d+:\d\d [ap]m, 1150 kcal, with Kofi/);
  await tab(hers, 'Meals');
  await expect(hers.getByText('140 g of carbs, 45 g of fat logged')).toBeVisible();

  // He is asked, without any figures. The picture comes along, and the amount and figures are his to fill in.
  const his = await open(kofi), card = offer(his, 'Ama');
  await expect(card).toContainText('Ama says you had this together');
  await expect(card).toContainText('Jollof with fried chicken, lunch today');
  await expect(card).not.toContainText('kcal');
  expect(await logs(kofi)).toEqual([]);
  await tap(his, 'Add to my day');
  await expect(his.getByLabel('What was it?')).toHaveValue('Jollof with fried chicken');
  await expect(his.getByLabel('Calories, if you know them')).toHaveValue('');
  await expect(his.getByLabel('Protein')).toHaveValue('');
  await expect(sheet(his).getByAltText('What you had')).toBeVisible();
  await expect(sheet(his).getByRole('switch', { name: /^Ama had it too/ })).toHaveAttribute('aria-checked', 'true');
  await expect(sheet(his).getByRole('switch', { name: /^Show Ama/ })).toHaveCount(0);
  await tap(his, 'Save');
  await says(his, 'Lunch logged with Ama');
  await expect(card).toBeHidden();
  await expect.poll(async () => (await logs(kofi)).map(l => [l.time_id, l.kcal, l.with, !!l.photo])).toEqual([['lunch', null, 'Ama', true]]);
  await his.reload();
  await expect(his.locator('.tl.meal.done')).toContainText(/Lunch, \d+:\d\d [ap]m, with Ama/);
  await expect(card).toHaveCount(0);
  await hers.reload();
  await expect(hers.locator('.tl.meal.done')).toBeVisible();
  await expect(offer(hers, 'Kofi')).toHaveCount(0);
});

test('saying no to a meal, and one for a time you logged already', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  const his = await open(kofi), date = await today(his), card = offer(his, 'Ama');
  await ama.api('PUT', `/v1/meals/logs/${randomUUID()}`, had(date, {}));
  await his.reload();
  await tap(his, 'Not now');
  await expect(card).toBeHidden();
  await expect(his.getByText('Banku and okro stays out of your day.')).toBeVisible();
  await tap(his, 'Undo'); // a wrong tap
  await expect(card).toBeVisible();
  await tap(his, 'Not now');
  await expect(card).toBeHidden();
  await his.reload();
  await expect(his.getByRole('button', { name: 'Log lunch' })).toBeVisible();
  await expect(card).toHaveCount(0);
  expect(await logs(kofi)).toEqual([]);

  await kofi.api('PUT', `/v1/meals/logs/${randomUUID()}`, had(date, { name: 'Waakye', time_id: 'dinner', time_name: 'Dinner', with_partner: false }));
  await ama.api('PUT', `/v1/meals/logs/${randomUUID()}`, had(date, { meal_id: 'jollof_chicken', name: 'Jollof', time_id: 'dinner', time_name: 'Dinner' }));
  await his.reload();
  await expect(card).toContainText('Jollof & Chicken, dinner today');
  await tap(his, 'Add to my day');
  await expect(his.getByText('You already logged dinner, so this goes in as something extra.')).toBeVisible();
  await expect(his.getByLabel('A meal from the list')).toHaveValue('jollof_chicken');
  await tap(his, 'About half');
  await tap(his, 'Save');
  await expect.poll(async () => (await logs(kofi)).map(l => [l.time_id, l.meal_id, l.amount]).sort()).toEqual([['dinner', null, 'all'], [null, 'jollof_chicken', 'half']].sort());
  await expect(card).toBeHidden();
});

test('adding a meal had together without a connection', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  const his = await open(kofi), date = await today(his), card = offer(his, 'Ama');
  await ama.api('PUT', `/v1/meals/logs/${randomUUID()}`, had(date, {}));
  await his.reload();
  await expect(card).toBeVisible();
  await onPhone(his);
  await his.context().setOffline(true);
  await tap(his, 'Add to my day');
  await tap(his, 'Save');
  await expect(card).toBeHidden();
  expect(await logs(kofi)).toEqual([]);
  await his.context().setOffline(false);
  await expect.poll(async () => (await logs(kofi)).map(l => [l.name, l.with, l.partner_first])).toEqual([['Banku and okro', 'Ama', true]]);
  expect((await kofi.api('GET', '/v1/partner/notes')).meals).toEqual([]);
});

test('no figures with a health condition, and no question without a partner', async ({ ama, open }) => {
  await ama.api('PATCH', '/v1/meals/settings', { health_condition: true });
  const page = await open(ama);
  await page.getByRole('button', { name: 'Log lunch' }).click();
  await page.getByRole('radio', { name: /^Something else/ }).click();
  await expect(page.getByLabel('What was it?')).toBeVisible();
  for (const name of ['Calories, if you know them', 'Protein', 'Carbs', 'Fat']) await expect(page.getByLabel(name)).toHaveCount(0);
  await expect(sheet(page).getByRole('switch')).toHaveCount(1); // only if they ate it out
  await expect(sheet(page).getByRole('switch', { name: /^I ate this out/ })).not.toContainText('room');
});

test('one plate for two: each gets their part of its figures', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  const hers = await open(ama), box = name => sheet(hers).getByLabel(name, { exact: true });
  await hers.getByRole('button', { name: 'Log lunch' }).click();
  await hers.getByRole('radio', { name: /^Something else/ }).click();
  const both = sheet(hers).getByRole('switch', { name: /^Kofi had it too/ }), one = sheet(hers).getByRole('switch', { name: /^We shared one plate/ });
  await expect(one).toHaveCount(0);
  await both.click();
  await expect(one).toHaveAttribute('aria-checked', 'false');
  await hers.getByLabel('A meal from the list').selectOption('jollof_chicken');
  await expect(one).toHaveCount(0); // each has a portion of their own
  await hers.getByLabel('A meal from the list').selectOption('');
  await one.click();
  await expect(sheet(hers).getByText('Fill in the calories or grams above to divide them.')).toBeVisible();
  await box('What was it?').fill('Jollof with fried chicken');
  await box('Calories on the whole plate').fill('1150');
  await box('Protein').fill('50');
  await box('Fat').fill('45');
  await expect(sheet(hers).getByText('575 kcal, 25 g protein and 23 g fat go in your day. The rest is filled in for Kofi.')).toBeVisible();
  await tap(hers, 'A third');
  await expect(sheet(hers).getByText('383 kcal, 17 g protein and 15 g fat go in your day. The rest is filled in for Kofi.')).toBeVisible();
  await tap(hers, 'Half');
  await tap(hers, 'Save');
  await says(hers, 'Lunch logged with Kofi');
  await expect.poll(async () => (await logs(ama)).map(l => [l.kcal, l.protein_g, l.carbs_g, l.fat_g, l.plate])).toEqual([[575, 25, null, 23, { part: 'half', kcal: 1150, protein_g: 50, carbs_g: null, fat_g: 45 }]]);
  await expect(hers.locator('.tl.meal.done')).toContainText(/Lunch, \d+:\d\d [ap]m, 575 kcal, with Kofi/);

  // Opened again it is the whole plate, so saving it twice doesn't halve it twice.
  await tab(hers, 'Meals');
  await tap(hers, 'Edit your lunch log');
  await expect(box('Calories on the whole plate')).toHaveValue('1150');
  await tap(hers, 'Save changes');
  await expect.poll(async () => (await logs(ama)).map(l => l.kcal)).toEqual([575]);

  const his = await open(kofi), card = offer(his, 'Ama');
  await expect(card).not.toContainText('kcal');
  await tap(his, 'Add to my day');
  await expect(sheet(his).getByText('Ama filled in your part of the plate. Change it if you had more or less.')).toBeVisible();
  await expect(his.getByLabel('Calories, if you know them')).toHaveValue('575');
  for (const [name, n] of [['Protein', '25'], ['Carbs', ''], ['Fat', '22']]) await expect(sheet(his).getByLabel(name, { exact: true })).toHaveValue(n);
  await expect(sheet(his).getByRole('switch', { name: /^We shared one plate/ })).toHaveCount(0);
  await his.getByLabel('Calories, if you know them').fill('600');
  await tap(his, 'Save');
  await expect.poll(async () => (await logs(kofi)).map(l => [l.kcal, l.protein_g, l.fat_g, l.with, l.plate])).toEqual([[600, 25, 22, 'Ama', null]]);
  expect((await logs(ama)).map(l => l.kcal)).toEqual([575]); // hers stays as she had it
});

test('one plate for two: no figures for someone who hides them', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  await kofi.api('PATCH', '/v1/meals/settings', { hide_kcal: true });
  const his = await open(kofi), date = await today(his);
  await ama.api('PUT', `/v1/meals/logs/${randomUUID()}`, had(date, { fat_g: null, plate: { part: 'half', kcal: 1554, protein_g: 62, carbs_g: 180, fat_g: null } }));
  await his.reload();
  await tap(his, 'Add to my day');
  await expect(his.getByLabel('What was it?')).toHaveValue('Banku and okro');
  await expect(sheet(his)).not.toContainText('filled in');
  await tap(his, 'Save');
  await expect.poll(async () => (await logs(kofi)).map(l => [l.kcal, l.with])).toEqual([[null, 'Ama']]);
});

test('one plate for two: the partner is told when its figures change later', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  const his = await open(kofi), date = await today(his), hers = randomUUID(), plate = kcal => ({ kcal: kcal / 2, protein_g: 25, carbs_g: null, fat_g: null, plate: { part: 'half', kcal, protein_g: 50, carbs_g: null, fat_g: null } });
  await ama.api('PUT', `/v1/meals/logs/${hers}`, had(date, plate(1150)));
  await his.reload();
  await tap(his, 'Add to my day');
  await tap(his, 'Save');
  await expect.poll(async () => (await logs(kofi)).map(l => l.kcal)).toEqual([575]);
  const news = his.getByRole('region', { name: 'New figures from Ama' });
  await ama.api('PUT', `/v1/meals/logs/${hers}`, had(date, plate(900)));
  await his.reload();
  await expect(news).toContainText('Banku and okro, today. Your part is now 450 kcal and 25 g protein. You have 575 kcal and 25 g protein.');
  await tap(his, 'Use the new figures');
  await says(his, 'Your day has the new figures');
  await expect(news).toBeHidden();
  await expect.poll(async () => (await logs(kofi)).map(l => [l.kcal, l.with])).toEqual([[450, 'Ama']]);
  await ama.api('PUT', `/v1/meals/logs/${hers}`, had(date, plate(1000)));
  await his.reload();
  await tap(his, 'Keep mine');
  await expect(news).toBeHidden();
  await his.reload();
  await expect(his.locator('.tl.meal.done')).toBeVisible();
  await expect(news).toHaveCount(0);
  expect((await logs(kofi)).map(l => l.kcal)).toEqual([450]);
});

test('a meal had together that is changed before it was sent is not asked about again', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  const his = await open(kofi), date = await today(his), card = offer(his, 'Ama');
  await ama.api('PUT', `/v1/meals/logs/${randomUUID()}`, had(date, {}));
  await his.reload();
  await expect(card).toBeVisible();
  await onPhone(his);
  await his.context().setOffline(true);
  await tap(his, 'Add to my day');
  await tap(his, 'Save');
  await tab(his, 'Meals');
  await tap(his, 'Edit your lunch log');
  await his.getByLabel('What was it?').fill('Banku, okro and fish');
  await tap(his, 'Save changes');
  await tab(his, 'Today');
  await expect(card).toBeHidden();
  await his.context().setOffline(false);
  await expect.poll(async () => (await logs(kofi)).map(l => l.name)).toEqual(['Banku, okro and fish']);
  expect((await kofi.api('GET', '/v1/partner/notes')).meals).toEqual([]);
  await his.reload();
  await expect(his.locator('.tl.meal.done')).toBeVisible();
  await expect(card).toHaveCount(0);
  expect((await ama.api('GET', '/v1/partner/notes')).meals).toEqual([]);
});

test('a meal you skipped stays yours, and one they had with you is still offered', async ({ ama, kofi, open, server }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  const page = await open(ama), date = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
  await page.getByRole('button', { name: 'Log lunch' }).click();
  await sheet(page).getByRole('radio', { name: /^I skipped it/ }).click();
  await expect(sheet(page).getByRole('switch', { name: /^Kofi had it too/ })).toHaveCount(0);
  await tap(page, 'Save');
  await says(page, 'Lunch marked as skipped');
  await expect.poll(async () => (await logs(ama)).map(l => [l.skipped, l.with])).toEqual([[true, null]]);
  const seen = JSON.stringify(await kofi.api('GET', '/v1/partner/notes'));
  expect(seen).not.toContain('skipped');
  await kofi.api('PUT', `/v1/meals/logs/${randomUUID()}`, had(date, { time_id: 'lunch', time_name: 'Lunch', name: 'Waakye' }));
  await page.reload();
  await tap(page, 'Add to my day');
  await expect(sheet(page)).not.toContainText('You already logged');
  await tap(page, 'Save');
  await expect.poll(async () => (await logs(ama)).map(l => [l.name, l.skipped, l.with])).toEqual([['Waakye', false, 'Kofi']]);
});
