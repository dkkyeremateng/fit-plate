// What people put in stays: when the server is slow, says no, or a phone can't do something.
import { randomUUID } from 'node:crypto';
import { allMeals, expect, onPhone, question, says, tab, tap, test } from '../fitplate.js';

// For tests that stand between the page and the server: in Safari's engine the service worker hides the requests from them.
const DIRECT = { serviceWorkers: 'block' };
const sheet = page => page.getByRole('dialog').last();
const logs = async who => (await who.api('GET', '/v1/meals/logs')).logs;
const today = page => page.evaluate(() => new Date().toLocaleDateString('en-CA'));
const png = (name, data) => ({ name, mimeType: 'image/png', buffer: Buffer.from(data, 'base64') });
const DOT = png('lunch.png', 'iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAE0lEQVR4nGO4eUkBK2KglwTU0gBlWCQBhzQyOQAAAABJRU5ErkJggg==');
// A picture of one colour, drawn by the page.
const plain = async (page, colour, side) => ({ name: `${colour}.png`, mimeType: 'image/png', buffer: Buffer.from(await page.evaluate(([colour, side]) => {
  const c = document.createElement('canvas');
  c.width = c.height = side;
  const pen = c.getContext('2d');
  pen.fillStyle = colour;
  pen.fillRect(0, 0, side, side);
  return c.toDataURL('image/png').split(',')[1];
}, [colour, side]), 'base64') });
async function other(page, name = 'Kenkey and fish') {
  await page.getByRole('button', { name: 'Log lunch' }).click();
  await page.getByRole('radio', { name: /^Something else/ }).click();
  await page.getByLabel('What was it?').fill(name);
}
const refuse = (page, path, method, words) => page.route(path, route => route.request().method() === method
  ? route.fulfill({ status: 422, contentType: 'application/problem+json', body: JSON.stringify({ title: words, code: 'invalid', fields: [{ field: 'x', message: words }] }) }) : route.fallback());

test('a meal, a weight and a thing for the market that are refused wait until people decide', async ({ ama, open, wrong }) => {
  const page = await open(ama, DIRECT), alert = page.getByRole('alert').filter({ hasText: "couldn't be sent" });
  await refuse(page, '**/v1/meals/logs/*', 'PUT', 'That meal is no good.');
  await other(page);
  await tap(page, 'Save');
  await expect(alert).toContainText("Kenkey and fish from today couldn't be sent. That meal is no good. It is safe on this phone.");
  await expect(page.locator('.tl.meal.done')).toContainText('Kenkey and fish');
  await page.reload(); // it waits, also after closing the app
  await expect(alert).toBeVisible();
  expect(await logs(ama)).toEqual([]);
  await page.unroute('**/v1/meals/logs/*');
  await tap(page, 'Try again');
  await expect(alert).toBeHidden();
  await expect.poll(async () => (await logs(ama)).map(l => l.name)).toEqual(['Kenkey and fish']);

  await refuse(page, '**/v1/weights/*', 'PUT', 'That weight is no good.');
  await tap(page, 'Log something');
  await sheet(page).getByLabel("Today's weight in kg").fill('70,5');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(alert).toContainText("Your weight from today couldn't be sent. That weight is no good.");
  await tap(page, 'Remove it');
  await expect(question(page)).toContainText('Your weight from today is only on this phone, so it will be gone.');
  await question(page).getByRole('button', { name: 'Remove' }).click();
  await expect(alert).toBeHidden();
  expect((await ama.api('GET', '/v1/progress')).weight.days).toEqual([]);

  await refuse(page, '**/v1/market/extras/*', 'PUT', 'That is no good.');
  await page.keyboard.press('Escape');
  await tab(page, 'Market');
  await page.getByLabel('Item to add').fill('Matches');
  await page.keyboard.press('Enter');
  await expect(alert).toContainText("Matches couldn't be sent.");
  await page.unroute('**/v1/market/extras/*');
  await tap(page, 'Try again');
  await expect(alert).toBeHidden();
  expect(wrong.filter(w => /The API refused something/.test(w))).toHaveLength(3); // the page also says it in its log, once for each
  wrong.length = 0;
});

test('a meal changed while the app is still opening stays changed', async ({ ama, open }) => {
  const page = await open(ama, DIRECT), day = await today(page);
  let free, slow = new Promise(done => { free = done; }), held = 0;
  await page.route(/\/v1\/meals$/, async route => { const answer = await route.fetch(); held++; await slow; await route.fulfill({ response: answer }); });
  await page.reload();
  await tab(page, 'Meals');
  await expect.poll(() => held).toBeGreaterThan(0);
  await tap(page, 'Swap dinner');
  await tap(page, 'Pick one for me');
  await says(page, 'Meal changed');
  const now = (await ama.api('GET', '/v1/meals')).weeks.flatMap(w => w.days).find(d => d.date === day).meals.find(m => m.time_id === 'dinner').meal_id;
  const seen = () => page.evaluate(day => JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k => k.endsWith(':copies')))).meals.weeks.flatMap(w => w.days).find(d => d.date === day).meals.find(m => m.time_id === 'dinner').meal_id, day);
  expect(await seen()).toBe(now);
  free();
  await page.waitForTimeout(800);
  expect(await seen()).toBe(now);
});

test('another picture chosen while the first is being sent is the one that stays', async ({ ama, open }) => {
  const page = await open(ama, DIRECT), red = await plain(page, '#ff0000', 40), blue = await plain(page, '#0000ff', 40), sizes = [];
  let free, slow = new Promise(done => { free = done; });
  await page.route('**/v1/meals/logs/*/photo', async route => {
    if (route.request().method() !== 'PUT') return route.fallback();
    sizes.push(route.request().postDataBuffer()?.length);
    if (sizes.length === 1) await slow;
    await route.continue();
  });
  await other(page);
  await sheet(page).locator('input[type=file]').setInputFiles(red);
  await expect(sheet(page).getByAltText('What you had')).toBeVisible();
  await tap(page, 'Save');
  await expect.poll(() => sizes.length).toBe(1);
  await tab(page, 'Meals');
  await tap(page, 'Edit your lunch log');
  await sheet(page).locator('input[type=file]').setInputFiles(blue);
  await expect(sheet(page).getByRole('button', { name: 'Save changes' })).toBeEnabled();
  await tap(page, 'Save changes');
  await expect(page.getByRole('dialog')).toBeHidden();
  free();
  await expect.poll(() => sizes.length).toBe(2);
  await page.waitForTimeout(300);
  const [log] = await logs(ama), colour = await page.evaluate(async url => {
    const image = await createImageBitmap(await (await fetch(url)).blob()), c = document.createElement('canvas'), pen = c.getContext('2d');
    pen.drawImage(image, 0, 0);
    return [...pen.getImageData(5, 5, 1, 1).data];
  }, `/v1/meals/logs/${log.id}/photo?v=${log.photo}`);
  expect(colour[2]).toBeGreaterThan(200);
  expect(colour[0]).toBeLessThan(60);
});

test('saving waits for a picture that is still being made ready', async ({ ama, open }) => {
  const page = await open(ama, { before: p => p.addInitScript(() => { const usual = HTMLImageElement.prototype.decode; HTMLImageElement.prototype.decode = function () { return new Promise(done => setTimeout(done, 1500)).then(() => usual.call(this)); }; }) });
  await other(page);
  await sheet(page).locator('input[type=file]').setInputFiles(DOT);
  await expect(sheet(page).getByText('Getting it ready')).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await tap(page, 'Save'); // waits for it
  await expect.poll(async () => !!(await logs(ama))[0]?.photo).toBe(true);
});

test('a picture this phone cannot read holds nothing else up', async ({ ama, open }) => {
  const page = await open(ama);
  await onPhone(page);
  await page.context().setOffline(true);
  await other(page);
  await sheet(page).locator('input[type=file]').setInputFiles(DOT);
  await expect(sheet(page).getByAltText('What you had')).toBeVisible();
  await tap(page, 'Save');
  await page.evaluate(() => { IDBObjectStore.prototype.get = () => { throw new DOMException('no', 'UnknownError'); }; });
  await page.waitForTimeout(600); // a second tap in the same place right after saving does nothing
  await tap(page, 'Log something');
  await sheet(page).getByLabel("Today's weight in kg").fill('70');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await page.context().setOffline(false);
  await expect.poll(async () => (await ama.api('GET', '/v1/progress')).weight.days.map(d => d.weight_kg)).toEqual([70]);
  await expect.poll(async () => (await logs(ama)).map(l => l.name)).toEqual(['Kenkey and fish']);
  await page.reload(); // now it can be read again
  await expect.poll(async () => !!(await logs(ama))[0]?.photo).toBe(true);
});

test("signing out leaves someone else's waiting picture on the phone", async ({ ama, open }) => {
  const page = await open(ama, DIRECT), places = () => page.evaluate(() => new Promise(done => {
    const ask = indexedDB.open('fitplate-pictures', 1);
    ask.onupgradeneeded = () => ask.result.createObjectStore('waiting');
    ask.onsuccess = () => { const all = ask.result.transaction('waiting').objectStore('waiting').getAllKeys(); all.onsuccess = () => { ask.result.close(); done(all.result); }; };
  }));
  await places();
  await page.evaluate(() => new Promise(done => { const ask = indexedDB.open('fitplate-pictures', 1); ask.onsuccess = () => { const t = ask.result.transaction('waiting', 'readwrite'); t.objectStore('waiting').put(new ArrayBuffer(8), 'of-kofi'); t.oncomplete = () => { ask.result.close(); done(); }; }; }));
  await page.route('**/v1/meals/logs/*/photo', route => route.abort());
  await other(page);
  await sheet(page).locator('input[type=file]').setInputFiles(DOT);
  await expect(sheet(page).getByAltText('What you had')).toBeVisible();
  await tap(page, 'Save');
  await expect.poll(places).toHaveLength(2);
  await tap(page, 'Settings');
  await tap(page, 'Sign out');
  await question(page).getByRole('button', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect.poll(places).toEqual(['of-kofi']);
});

test('the warning about a full phone stays while what was made here is not safe', async ({ ama, open, wrong }) => {
  const page = await open(ama);
  await page.evaluate(() => { const usual = Storage.prototype.setItem; Storage.prototype.setItem = function (key, value) { if (key.endsWith(':own')) throw new DOMException('full', 'QuotaExceededError'); usual.call(this, key, value); }; });
  await tap(page, 'Log something');
  await sheet(page).getByLabel("Today's weight in kg").fill('70');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  const full = page.getByText("This phone's storage is full.");
  await expect(full).toBeVisible();
  await expect.poll(async () => (await ama.api('GET', '/v1/progress')).weight.days.length).toBe(1);
  await page.waitForTimeout(500);
  await expect(full).toBeVisible();
  wrong.length = 0; // the page also says it in its log
});

test('figures with a comma, or that are not one number', async ({ ama, open }) => {
  const page = await open(ama), alert = sheet(page).getByRole('alert');
  await other(page);
  await page.getByLabel('Calories, if you know them').fill('450-500');
  await tap(page, 'Save');
  await expect(alert).toHaveText('Enter calories as one number from 0 to 5000, or leave it empty.');
  await page.getByLabel('Calories, if you know them').fill('1,200');
  await page.getByLabel('Protein').fill('12,5');
  await tap(page, 'Save');
  await expect.poll(async () => (await logs(ama)).map(l => [l.kcal, l.protein_g])).toEqual([[1200, 13]]);
});

test('closing a meal with something typed in it asks first', async ({ ama, open }) => {
  const page = await open(ama), name = page.getByLabel('What was it?');
  await page.getByRole('button', { name: 'Log lunch' }).click();
  await tap(page, 'Cancel'); // nothing typed, so nothing asked
  await expect(page.getByRole('dialog')).toBeHidden();
  await other(page);
  await tap(page, 'Cancel');
  await expect(question(page)).toContainText('Leave without saving?');
  await tap(page, 'Keep editing');
  await expect(name).toHaveValue('Kenkey and fish');
  await page.keyboard.press('Escape');
  await question(page).getByRole('button', { name: 'Leave' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
  expect(await logs(ama)).toEqual([]);
});

test('a meal can be logged over plain http, where the browser makes no IDs', async ({ ama, open }) => {
  const page = await open(ama, { before: p => p.addInitScript(() => { Object.defineProperty(Crypto.prototype, 'randomUUID', { value: undefined }); }) });
  await other(page);
  await tap(page, 'Save');
  await expect.poll(async () => (await logs(ama)).map(l => l.name)).toEqual(['Kenkey and fish']);
});

test('quick taps all count: the meals in a day, and how long a food keeps', async ({ ama, open }) => {
  const page = await open(ama, DIRECT);
  await page.route('**/v1/meals/settings', async route => { await new Promise(done => setTimeout(done, 300)); await route.continue(); });
  await page.route('**/v1/market/keeps/*', async route => { await new Promise(done => setTimeout(done, 300)); await route.continue(); });
  await tab(page, 'Meals');
  await tap(page, 'Your food settings');
  await tap(page, /^Meals in a day/);
  const rows = sheet(page).locator('.foods .opt'), before = await rows.evaluateAll(all => all.map(x => x.getAttribute('aria-pressed'))), off = before.flatMap((on, i) => on === 'false' ? [i] : []).slice(0, 2);
  expect(off).toHaveLength(2);
  for (const i of off) { await rows.nth(i).click(); await expect(rows.nth(i)).toHaveAttribute('aria-pressed', 'true'); }
  await expect.poll(async () => (await ama.api('GET', '/v1/meals')).settings.meal_times.length).toBe(before.filter(on => on === 'true').length + 2);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await tab(page, 'Market');
  await tap(page, 'How long your food lasts');
  await sheet(page).getByRole('searchbox').fill('tomatoes');
  await sheet(page).locator('[data-food="tomatoes"]').click();
  const last = sheet(page).getByRole('group', { name: 'How long does it last there' });
  for (const name of ['2 weeks', 'A few days']) await last.getByRole('button', { name }).click();
  await expect(last.getByRole('button', { name: 'A few days' })).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(async () => (await ama.api('GET', '/v1/market')).keeps.find(k => k.food_id === 'tomatoes')?.keep?.days).toBe(3);
});

test('a version that could not go on its day says so', async ({ ama, open }) => {
  const page = await open(ama, DIRECT), day = await today(page);
  await ama.api('PUT', `/v1/meals/plan/${day}/dinner`, { meal_id: 'kontomire_agushi' });
  await page.reload();
  await tab(page, 'Meals');
  await page.locator('.mrow-main').filter({ hasText: 'Kontomire' }).first().click();
  await tap(page, 'Change the ingredients');
  await sheet(page).getByLabel('How much onions').fill('3');
  await sheet(page).getByRole('radio', { name: /^Keep both/ }).click();
  await page.route('**/v1/meals/plan/**', route => route.abort());
  await tap(page, 'Save this meal');
  await says(page, "Saved, but it isn't on today yet");
});

test('a version of a meal that is in the pot now: is that what they cooked?', async ({ ama, open }) => {
  const page = await open(ama), day = await today(page), next = new Date(Date.parse(day) + 864e5).toISOString().slice(0, 10);
  await ama.api('PUT', '/v1/kitchen/cooking', { every: 3 });
  await ama.api('PUT', `/v1/meals/plan/${day}/dinner`, { meal_id: 'goat_light_soup', whole_pot: true });
  await ama.api('PUT', `/v1/meals/logs/${randomUUID()}`, { date: day, time_id: 'dinner', time_name: 'Dinner', planned: true, meal_id: 'goat_light_soup', name: 'Goat light soup', amount: 'all', kcal: 600, protein_g: 40, carbs_g: 40 });
  const tomorrow = async () => (await ama.api('GET', '/v1/meals')).weeks.flatMap(w => w.days).find(d => d.date === next).meals.find(m => m.time_id === 'dinner');
  const was = await tomorrow();
  expect([was.meal_id, was.cook_on]).toEqual(['goat_light_soup', day]);
  await page.reload();
  await tab(page, 'Meals');
  await allMeals(page);
  await page.getByLabel('Find a meal').fill('goat');
  await page.locator('.lib .meal-card, .library .meal-card, .meal-card').filter({ hasText: 'Goat Light Soup' }).first().click();
  await tap(page, 'Change the ingredients');
  await sheet(page).getByLabel('How much onions').fill('3');
  await tap(page, 'Save this meal');
  await expect(question(page)).toContainText('Did you cook it this way?');
  expect((await tomorrow()).meal_id).toBe('goat_light_soup');
  await question(page).getByRole('button', { name: 'Yes, I did' }).click();
  await says(page, 'Those days have your version now');
  const now = await tomorrow(), mine = (await ama.api('GET', '/v1/meals')).own.meals[0].meal.id;
  expect([now.meal_id, now.cook_on]).toEqual([mine, day]);
});
