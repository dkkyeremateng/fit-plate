// A meal two people had together. The partner is asked, sees the name and the time, and nothing else.
import { randomUUID } from 'node:crypto';
import { expect, says, tab, tap, test } from '../fitplate.js';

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
  await expect(sheet(hers).getByRole('alert')).toHaveText('Enter fat between 0 and 500 g, or leave it empty.');
  await hers.getByLabel('Fat').fill('45');
  await tap(hers, 'Save');
  await says(hers, 'Lunch logged with Kofi');
  await expect.poll(async () => (await logs(ama)).map(l => [l.name, l.kcal, l.protein_g, l.carbs_g, l.fat_g, l.with, l.share_photo, !!l.photo])).toEqual([['Jollof with fried chicken', 1150, 50, 140, 45, 'Kofi', true, true]]);
  await expect(hers.locator('.tl.meal.done')).toContainText('Lunch, 1150 kcal, with Kofi');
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
  await expect(his.locator('.tl.meal.done')).toContainText('Lunch, with Ama');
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
  await his.evaluate(() => navigator.serviceWorker.ready.then(() => 0));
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
  await expect(sheet(page).getByRole('switch')).toHaveCount(0);
});
