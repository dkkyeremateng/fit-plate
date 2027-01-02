// What happens when answers come late, or not at all: nothing someone typed or saved may get lost.
import { randomUUID } from 'node:crypto';
import { closeAll, expect, onPhone, tab, tap, test } from '../fitplate.js';
const sheet = page => page.getByRole('dialog').last(), lunch = page => page.locator('.mrow').filter({ hasText: 'Lunch' });
const logs = async who => (await who.api('GET', '/v1/meals/logs')).logs;
const day = page => page.evaluate(() => new Date().toLocaleDateString('en-CA'));
const DOT = { name: 'lunch.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAE0lEQVR4nGO4eUkBK2KglwTU0gBlWCQBhzQyOQAAAABJRU5ErkJggg==', 'base64') };
const seen = foods => ({ food_in_picture: true, size_from: 'the fork', questions: [], foods: foods.map(([name, grams, id]) => ({ name, grams, missing: [], made_of: id ? [{ id, grams }] : [] })) });
const PLATE = seen([['Boiled eggs', 100, 'eggs'], ['Boiled rice', 200, 'cooked_rice']]);
const had = (date, more) => ({ date, time_id: 'lunch', time_name: 'Lunch', planned: false, meal_id: null, name: 'Banku and okro', amount: 'all', kcal: 777, protein_g: 31, carbs_g: 90, ...more });
const figures = page => Promise.all([sheet(page).getByLabel('Calories, if you know them'), ...['Protein', 'Carbs', 'Fat'].map(n => sheet(page).getByLabel(n, { exact: true }))].map(x => x.inputValue()));
async function start(page, what, name) {
  await page.getByRole('button', { name: `Log ${what}` }).click();
  await page.getByRole('radio', { name: /^Something else/ }).click();
  if (name) await page.getByLabel('What was it?').fill(name);
}
async function picture(page) {
  await sheet(page).locator('.file input').setInputFiles(DOT);
  await expect(sheet(page).getByAltText('What you had')).toBeVisible();
}
// Holds the answer about a picture back until it is let go.
function hold(page, painter, path) {
  let go; painter.after = new Promise(done => { go = done; });
  const answered = page.waitForResponse(`**${path}`);
  return async () => { go(); await answered; await page.waitForTimeout(300); };
}

test.describe('an estimate', () => {
  test.use({ draws: true });
  test.beforeEach(({ ama }) => ama.api('PATCH', '/v1/me', { estimate_with: 'gemini', draw_with: 'no' }));

  test('that comes after the picture went leaves the figures alone', async ({ ama, open, server }) => {
    server.painter.says = PLATE;
    const page = await open(ama);
    await ama.api('PUT', `/v1/meals/logs/${randomUUID()}`, had(await page.evaluate(() => { const d = new Date(); d.setDate(d.getDate() - 1); return d.toLocaleDateString('en-CA'); }), { name: 'Waakye special', kcal: 900, fat_g: 20 }));
    await page.reload();
    await tab(page, 'Meals');
    await start(page, 'lunch', 'Eggs and rice');
    await picture(page);
    await sheet(page).getByLabel('Calories, if you know them').fill('450');
    const go = hold(page, server.painter, '/v1/meals/estimate');
    await tap(page, 'Estimate from the picture');
    await sheet(page).getByRole('button', { name: /Waakye special/ }).click();
    await go();
    expect(await figures(page)).toEqual(['900', '31', '90', '20']);
  });

  test('without one food we know fills nothing in', async ({ ama, open, server }) => {
    server.painter.says = seen([['Cassava crisps', 30, null]]);
    const page = await open(ama);
    await tab(page, 'Meals');
    await start(page, 'lunch', 'Crisps');
    await picture(page);
    await tap(page, 'Estimate from the picture');
    await expect(sheet(page).getByText("We don't know the food values of what is in your picture")).toBeVisible();
    expect(await figures(page)).toEqual(['', '', '', '']);
    await tap(page, 'Take out cassava crisps');
    await tap(page, 'Save');
    await expect.poll(async () => (await logs(ama)).map(l => [l.kcal, l.protein_g, l.estimated])).toEqual([[null, null, false]]);
  });

  test('the words for a plate wait for the picture', async ({ ama, open, server }) => {
    server.painter.plate = [{ part: 'starch', words: 'Banku', quarters: 2 }, { part: 'protein', words: 'Mackerel', quarters: 1 }, { part: 'veg', words: 'Okro', quarters: 1 }];
    await ama.api('PUT', `/v1/kitchen/meals/${randomUUID()}`, { name: 'Okro stew', suits: 'main', serves: 4, side: 'banku', steps: [], minutes: 40, planned: false, foods: [{ food: 'okro', amount: 2 }] });
    const page = await open(ama);
    await tab(page, 'Meals');
    await tap(page, 'Your own meals and foods');
    await sheet(page).getByRole('button', { name: /^Okro stew/ }).click();
    await sheet(page).locator('.file input').setInputFiles(DOT);
    const go = hold(page, server.painter, '/v1/meals/plate');
    await tap(page, 'Describe it from the picture');
    await expect(sheet(page).getByLabel('Starch', { exact: true })).toBeDisabled();
    await expect(sheet(page).getByRole('button', { name: 'Save changes' })).toBeDisabled();
    await go();
    await expect(sheet(page).getByLabel('Starch', { exact: true })).toHaveValue('Banku');
    await tap(page, 'Save changes');
    const words = async () => (await ama.api('GET', '/v1/meals')).own.meals[0].typed.plate?.map(x => x.words);
    await expect.poll(words).toEqual(['Banku', 'Mackerel', 'Okro']);

    // Taken away again, they stay away.
    await sheet(page).getByRole('button', { name: /^Okro stew/ }).click();
    for (const part of ['Starch', 'Protein', 'Veg, fruit or sauce']) await sheet(page).getByLabel(part, { exact: true }).fill('');
    await tap(page, 'Save changes');
    await expect.poll(words).toBe(undefined);
  });
});

test('Back while a meal is being saved loses nothing', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  const his = await open(kofi), hers = await open(ama), date = await day(his);
  await tab(hers, 'Meals');
  await start(hers, 'lunch', 'Banku and okro');
  await picture(hers);
  await sheet(hers).getByRole('switch', { name: /^Kofi had it too/ }).click();
  await sheet(hers).getByRole('switch', { name: /^Show Kofi this picture/ }).click();
  await tap(hers, 'Save');
  await expect.poll(async () => !!(await logs(ama))[0]?.photo).toBe(true);
  await his.route('**/v1/partner/notes/meals/*/photo*', async route => { await new Promise(done => setTimeout(done, 9000)); await route.continue().catch(() => {}); });
  await his.reload();
  await tap(his, 'Add to my day');
  await tap(his, 'Save');
  await his.keyboard.press('Escape');
  await expect.poll(async () => (await logs(kofi)).map(l => [l.date, l.name]), { timeout: 9000 }).toEqual([[date, 'Banku and okro']]);
  await expect(his.getByRole('dialog')).toHaveCount(0);
});

test('leaving asks about every change', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  const page = await open(ama), leave = page.getByRole('alertdialog').getByRole('button', { name: 'Leave' });
  await tab(page, 'Meals');
  await page.getByRole('button', { name: 'Log lunch' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  for (const change of [() => tap(page, 'About half'), () => sheet(page).getByRole('switch', { name: /^Kofi had it too/ }).click()]) {
    await page.waitForTimeout(200);
    await page.getByRole('button', { name: 'Log lunch' }).click();
    await change();
    await page.keyboard.press('Escape');
    await leave.click();
    await expect(page.getByRole('dialog')).toHaveCount(0);
  }
});

test('a meal logged while the plan changes stays logged', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'Meals');
  await page.route('**/v1/meals/settings', async route => { const answer = await route.fetch(); await new Promise(done => setTimeout(done, 2000)); await route.fulfill({ response: answer }); });
  await lunch(page).locator('.mrow-main').click();
  const answered = page.waitForResponse('**/v1/meals/settings');
  await sheet(page).getByRole('button', { name: 'Later', exact: true }).click();
  await tap(page, 'Log it');
  await tap(page, 'Save');
  await expect.poll(async () => (await logs(ama)).length).toBe(1);
  await answered;
  await page.waitForTimeout(500);
  await closeAll(page);
  await expect(page.locator('.mrow.done')).toHaveCount(1);
});

test('a tick without a connection stays when what is at home is not saved', async ({ ama, open }) => {
  const page = await open(ama);
  await onPhone(page);
  await tab(page, 'Market');
  await page.context().setOffline(true);
  const row = page.locator('.stall .shop-item').filter({ has: page.locator('.qty') }).first(), name = await row.locator('.name').innerText();
  await row.locator('.shop-row').click();
  await expect(page.locator('.shop-count')).toHaveText(/^1 of/);
  await page.getByRole('button', { name: /What you have at home/ }).click();
  await sheet(page).getByLabel('Find a food').fill(name.replace(/ \(.*/, ''));
  await sheet(page).locator('.stock-row').filter({ hasText: name }).getByRole('button', { name: /^We have enough/ }).click();
  await expect(page.getByRole('status').filter({ hasText: /connection/i }).first()).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('.shop-count')).toHaveText(/^1 of/);
});

test('a picture that is not on this phone shows again later', async ({ ama, open, wrong }) => {
  const page = await open(ama);
  await tab(page, 'Meals');
  await start(page, 'lunch', 'Banku');
  await picture(page);
  await tap(page, 'Save');
  await expect.poll(async () => !!(await logs(ama))[0]?.photo).toBe(true);
  await onPhone(page);
  await page.context().setOffline(true);
  await page.evaluate(() => { // a newer one, which this phone never fetched
    const key = Object.keys(localStorage).find(k => k.endsWith(':copies')), kept = JSON.parse(localStorage.getItem(key));
    kept.meals.logs[0].photo = 'newer';
    localStorage.setItem(key, JSON.stringify(kept));
  });
  await page.reload();
  await tab(page, 'Meals');
  await page.locator('.mrow.done .mrow-main').click();
  await expect(sheet(page).locator('.meal-top .dish.typed')).toBeVisible();
  await expect(sheet(page).locator('img.log-photo')).toHaveCount(0);
  await tap(page, 'Edit log');
  await expect(sheet(page).getByText('Your picture shows again when you have a connection.')).toBeVisible();
  expect(wrong.splice(0).filter(words => !/^Cannot load .*photo\?v=newer\.$/.test(words))).toEqual([]); // Safari says it couldn't
});

test('the second tap of a double tap on Save does nothing', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'Meals');
  await page.getByRole('button', { name: 'Log lunch' }).click();
  const save = sheet(page).locator('button[type=submit]');
  await save.scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const box = await save.boundingBox(), at = [box.x + box.width / 2, box.y + box.height / 2];
  await page.mouse.click(...at);
  await page.waitForTimeout(150);
  await page.mouse.click(...at);
  await expect(page.locator('.mrow.done')).toHaveCount(1);
  await expect(page.getByRole('dialog')).toHaveCount(0);
});

test('avocado shows on a plate with words of its own', async ({ ama, open }) => {
  await ama.api('PATCH', '/v1/meals/settings', { health_condition: false, birth_year: 1990 });
  await ama.api('PATCH', '/v1/meals/settings', { eating_plans: ['keto'] });
  const id = randomUUID(), page = await open(ama), date = await day(page);
  await ama.api('PUT', `/v1/kitchen/meals/${id}`, { name: 'Mackerel and okro', suits: 'main', serves: 2, side: 'banku', steps: [], minutes: 40, planned: false, foods: [{ food: 'okro', amount: 2 }, { food: 'smoked_mackerel', amount: 2 }],
    plate: [{ part: 'starch', words: 'Banku in two balls', quarters: 2 }, { part: 'protein', words: 'Smoked mackerel', quarters: 1 }, { part: 'veg', words: 'Okro stew', quarters: 1 }] });
  await ama.api('PUT', `/v1/meals/plan/${date}/lunch`, { meal_id: id });
  await page.reload();
  await tab(page, 'Meals');
  await lunch(page).locator('.mrow-main').click();
  const swap = sheet(page).locator('.served');
  await expect(swap).toContainText('In place of the starch');
  await expect(swap).toContainText('Avocado');
  await expect(sheet(page)).not.toContainText('Banku in two balls');

  // A meal of ours says it once.
  await ama.api('PUT', `/v1/meals/plan/${date}/lunch`, { meal_id: 'grilled_tilapia' });
  await page.reload();
  await tab(page, 'Meals');
  await lunch(page).locator('.mrow-main').click();
  await expect(sheet(page).getByText('A quarter avocado', { exact: true })).toBeVisible();
});

test('the planned meal chosen from the list is just logged', async ({ ama, open }) => {
  const page = await open(ama), date = await day(page);
  const { meal_id } = (await ama.api('GET', '/v1/meals')).weeks.flatMap(w => w.days).find(d => d.date === date).meals.find(m => m.time_id === 'lunch');
  await tab(page, 'Meals');
  await start(page, 'lunch');
  await sheet(page).getByLabel('A meal from the list').selectOption(meal_id);
  await tap(page, 'Save');
  await expect(page.locator('.mrow.done')).toContainText('Logged');
  await expect(page.locator('.mrow.done')).not.toContainText('instead');
});

test('no rest day to choose after training', async ({ ama, open }) => {
  await ama.did(0, 'A', { goblet_squat: [20, 12] });
  const page = await open(ama);
  await page.locator('.tl.lift .tl-main').first().click();
  await tap(page, 'Change when you train');
  await expect(sheet(page).getByLabel('Time')).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: 'Make today a rest day' })).toHaveCount(0);
});
