// Meals: making them fit, logging, pictures, swapping, two people, and what is never shown.
import { account, allMeals, back, choose, expect, onPhone, openRow, question, says, tab, tap, test, unfold } from '../fitplate.js';

const today = page => page.evaluate(() => new Date().toLocaleDateString('en-CA'));
const plan = async who => (await who.api('GET', '/v1/meals')).weeks.flatMap(w => w.days);
const logs = async who => (await who.api('GET', '/v1/meals/logs')).logs;
const day = async (who, page) => { const date = await today(page); return (await plan(who)).find(d => d.date === date); };
const adult = { sex: 'female', birth_year: 1992, height_cm: 165, weight_kg: 70, activity: 'light', weight_goal: 'lose' };
const target = async who => { await who.api('PATCH', '/v1/meals/settings', { health_condition: false }); await who.api('PUT', '/v1/meals/calories', adult); };
const sheet = page => page.getByRole('dialog').last();
const DOT = { name: 'lunch.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAE0lEQVR4nGO4eUkBK2KglwTU0gBlWCQBhzQyOQAAAABJRU5ErkJggg==', 'base64') };

test('the first time: health, calories, foods and fasting, step by step', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'Meals');
  await expect(page.getByText(/These are standard portions/)).toBeVisible();
  await tap(page, 'Start');
  await tap(page, 'No');
  await page.getByLabel('Born in').fill('1992');
  await page.getByLabel('Height, cm').fill('165');
  await page.getByLabel('Weight, kg').fill('70');
  await tap(page, 'Female');
  await page.getByRole('radio', { name: /^Some moving/ }).click();
  await tap(page, 'Lose slowly');
  await tap(page, 'Work out my calories');
  await page.getByRole('button', { name: /^Use \d+ kcal$/ }).click();
  await says(page, /Calories saved/);
  await tap(page, 'Continue');
  await page.getByRole('button', { name: 'Fish', exact: true }).click();
  await page.getByRole('button', { name: 'Groundnuts', exact: true }).click();
  await expect(page.getByText(/of the 69 meals suit you/)).toBeVisible();
  await tap(page, 'Continue');
  await page.getByRole('radio', { name: /^Fast 14/ }).click();
  await tap(page, 'Finish');
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByText('Make the meals fit you')).toHaveCount(0);
  const { settings } = await ama.api('GET', '/v1/meals');
  expect(settings).toMatchObject({ health_condition: false, avoid: ['fish', 'groundnuts'], fast_hours: 14, weight_goal: 'lose' });
  // Nothing they avoid is planned.
  const food = await ama.api('GET', '/v1/food'), never = food.avoid.filter(a => ['fish', 'groundnuts'].includes(a.id)).flatMap(a => a.foods), made = new Map(food.meals.map(m => [m.id, m]));
  for (const d of await plan(ama)) for (const m of d.meals) if (m.meal_id) expect(made.get(m.meal_id).ingredients.map(i => i.food).filter(f => never.includes(f)), m.meal_id).toEqual([]);
});

test('with a health condition there are no figures anywhere, and no fasting', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'Meals');
  await tap(page, 'Your food settings');
  await openRow(page, 'Health');
  await tap(page, 'Yes');
  await expect(page.getByText(/Then the app doesn't show calories/)).toBeVisible();
  await tap(sheet(page), 'Done');
  await openRow(page, 'Fasting');
  await page.getByRole('radio', { name: /^Fast 16/ }).click();
  await expect(sheet(page).getByRole('button', { name: 'Use these hours' })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toBeHidden();
  const figures = /\d+ kcal|\d+ g (of )?protein/;
  for (const name of ['Meals', 'Today', 'Recovery', 'You']) {
    await tab(page, name);
    await expect(page.locator('#app'), name).not.toContainText(figures);
  }
  await tab(page, 'Meals');
  await page.getByRole('button', { name: 'Log lunch' }).click();
  await expect(sheet(page)).not.toContainText(/kcal|Calories/);
  await tap(page, 'Save');
  await says(page, 'Lunch logged');
  await expect.poll(async () => (await logs(ama)).map(l => [l.kcal, l.protein_g, l.carbs_g])).toEqual([[null, null, null]]);
});

test('logging lunch from Today, changing it and deleting it', async ({ ama, open }) => {
  const page = await open(ama), lunch = (await day(ama, page)).meals.find(m => m.time_id === 'lunch');
  await page.getByRole('button', { name: 'Log lunch' }).click();
  await tap(page, 'About half');
  await tap(page, 'Save');
  await says(page, 'Lunch logged');
  await expect.poll(() => logs(ama)).toMatchObject([{ time_id: 'lunch', planned: true, meal_id: lunch.meal_id, amount: 'half', kcal: Math.round(lunch.plate.kcal / 20) * 10 }]);
  const row = page.locator('.tl.meal.done .tl-main');
  await row.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: /Logged|Change|Edit/ }).first().click();
  await page.getByRole('radio', { name: /^Something else/ }).click();
  await page.getByLabel('What was it?').fill('Jollof at a wedding');
  await tap(page, 'Save changes');
  await expect.poll(() => logs(ama)).toMatchObject([{ planned: false, meal_id: null, name: 'Jollof at a wedding', kcal: null }]);
  await page.keyboard.press('Escape');
  await tab(page, 'Meals');
  await tap(page, 'Meals you logged');
  await page.getByRole('button', { name: /^Edit lunch: Jollof/ }).click();
  await tap(page, 'Delete this entry');
  await question(page).getByRole('button', { name: 'Delete' }).click();
  await expect.poll(() => logs(ama)).toEqual([]);
});

test('a picture is kept without a connection, sent later, and seen on another phone', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'Meals');
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Log lunch' }).click();
  await sheet(page).locator('input[type=file]').setInputFiles(DOT);
  await expect(sheet(page).getByAltText('What you had')).toBeVisible();
  await tap(page, 'Save');
  await says(page, 'Lunch logged');
  expect(await logs(ama)).toEqual([]);
  await page.context().setOffline(false);
  await expect.poll(async () => !!(await logs(ama))[0]?.photo).toBe(true);
  const other = await open(ama);
  await tab(other, 'Meals');
  await tap(other, 'Meals you logged');
  const seen = sheet(other).locator('img').first();
  await expect(seen).toBeVisible();
  await expect.poll(() => seen.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  // Signing out takes the pictures off the phone.
  await other.keyboard.press('Escape');
  await tab(other, 'Today');
  await account(other);
  await tap(other, 'Sign out');
  await expect(other.getByRole('heading', { name: 'Sign in' })).toBeVisible();
});

test('a picture of your own is there as quickly as the ones in the app, without a connection too', async ({ ama, open }) => {
  const page = await open(ama, { clock: false }); // about what is really drawn
  const kept = () => page.evaluate(async () => (await (await caches.open('mine')).keys()).map(x => new URL(x.url)).map(x => x.pathname + x.search));
  await onPhone(page);
  await page.reload(); // from here on the worker passes on everything
  await tab(page, 'Meals');
  await page.getByRole('button', { name: 'Log lunch' }).click();
  await page.getByRole('radio', { name: /^Something else/ }).click();
  await page.getByLabel('What was it?').fill('Wedding jollof');
  await sheet(page).locator('input[type=file]').setInputFiles(DOT);
  await expect(sheet(page).getByAltText('What you had')).toBeVisible();
  await tap(page, 'Save');
  await expect.poll(async () => !!(await logs(ama))[0]?.photo).toBe(true);
  const [{ id, photo }] = await logs(ama);
  await expect.poll(kept).toEqual([`/v1/meals/logs/${id}/photo?v=${photo}`]);
  await page.context().setOffline(true);
  await page.reload();
  await expect(page.locator('.photo img').first()).toBeVisible();
  // Every time the page opens, it is there from the first frame.
  for (let i = 0; i < 3; i++) {
    const first = await page.evaluate(() => new Promise(done => {
      document.querySelector('#tabs [data-tab="meals"]').click();
      requestAnimationFrame(() => done([...document.querySelectorAll('.photo img')].map(img => img.complete && img.naturalWidth > 0)));
    }));
    expect(first.length).toBeGreaterThan(1); // in the week and in the day
    expect(first).not.toContain(false);
    await tab(page, 'Today');
  }
  await page.context().setOffline(false);
  // It goes from the phone with the log, and when they sign out.
  await ama.api('DELETE', `/v1/meals/logs/${id}`);
  await page.reload();
  await expect.poll(kept).toEqual([]);
  await page.evaluate(async () => { await (await caches.open('mine')).put('/v1/meals/logs/x/photo?v=1', new Response('x')); });
  await account(page);
  await tap(page, 'Sign out');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect.poll(() => page.evaluate(() => caches.has('mine'))).toBe(false);
});

for (const wide of [false, true]) test(`something else you had takes the place of the planned meal${wide ? ', on a computer' : ''}`, async ({ ama, open }) => {
  await target(ama);
  const page = await open(ama, wide ? { viewport: { width: 1440, height: 900 } } : {}), lunch = (await day(ama, page)).meals.find(m => m.time_id === 'lunch');
  const other = (await ama.api('GET', '/v1/food')).meals.find(m => m.suits.includes('main') && m.id !== lunch.meal_id).id;
  await tab(page, 'Meals');
  await page.getByRole('button', { name: 'Log lunch' }).click();
  await page.getByRole('radio', { name: /^Something else/ }).click();
  await page.getByLabel('What was it?').fill('Wedding jollof');
  await sheet(page).locator('input[type=file]').setInputFiles(DOT);
  await expect(sheet(page).getByAltText('What you had')).toBeVisible();
  await tap(page, 'Save');
  await expect.poll(async () => !!(await logs(ama))[0]?.photo).toBe(true);
  // The picture is in the week, and the meal that opens is the one they had.
  const cell = wide ? page.locator('.b-col.today .b-cell.done') : page.locator('.board .today .bd').filter({ has: page.locator('.tock') });
  await expect.poll(() => cell.locator('img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await (wide ? cell.locator('.b-main') : page.locator('.mrow.done .mrow-main')).click();
  const open1 = wide ? page.getByRole('complementary', { name: 'Details' }) : page.getByRole('dialog');
  await expect(open1.getByRole('heading', { name: 'Wedding jollof' })).toBeVisible();
  await expect(open1.getByAltText('Your picture of Wedding jollof')).toBeVisible();
  await expect(open1.getByText("Calories, protein, carbs and fat aren't filled in.")).toBeVisible();
  await expect(open1.getByRole('heading', { name: 'How to make it' })).toHaveCount(0);
  await expect(open1.locator('.macros')).toHaveCount(0);
  // Whoever cooks can still see the plan.
  await tap(page, 'See the planned meal');
  await expect(open1.locator('.meal-top h2')).not.toHaveText('Wedding jollof');
  await expect(open1.getByText('You had Wedding jollof instead.')).toBeVisible();
  await tap(page, 'See what you had');
  await tap(page, 'Edit log');
  await page.getByLabel('Calories, if you know them').fill('1150');
  await sheet(page).getByLabel('Protein').fill('50');
  await sheet(page).getByLabel('Carbs').fill('140');
  await tap(page, 'Save changes');
  await expect(open1.getByText('1150 kcal')).toBeVisible();
  await expect(open1.locator('.legend')).toHaveText(/50 g\s*Protein\s*140 g\s*Carbs$/);
  await expect(open1.getByText("Fat isn't filled in.")).toBeVisible();
  // Another meal of the app comes with its plate and recipe.
  await tap(page, 'Edit log');
  await choose(page, (await ama.api('GET', '/v1/food')).meals.find(m => m.id === other).short_name);
  await tap(page, 'Save changes');
  await tap(page, 'Cook');
  await expect(open1.getByRole('heading', { name: 'How to make it' })).toBeVisible();
  await expect(open1.getByRole('button', { name: 'See the planned meal' })).toBeVisible();
});

test('swapping a meal, by choice and by the app', async ({ ama, open }) => {
  const page = await open(ama), now = async () => (await day(ama, page)).meals.find(m => m.time_id === 'lunch').meal_id, was = await now();
  await tab(page, 'Meals');
  await page.getByRole('button', { name: 'Swap lunch' }).click();
  await sheet(page).getByLabel('Find a meal or a food').fill('waakye');
  await sheet(page).locator('.pick-list button').first().click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect.poll(now).toContain('waakye');
  await page.getByRole('button', { name: 'Swap lunch' }).click();
  await tap(page, 'Pick one for me');
  await expect.poll(now).not.toContain('waakye');
  expect(await now()).toBeTruthy();
  expect(was).toBeTruthy();
});

test('corn porridge is found by its local name, and its dough is on the shopping list', async ({ ama, open }) => {
  const page = await open(ama), now = async () => (await day(ama, page)).meals.find(m => m.time_id === 'breakfast').meal_id;
  await tab(page, 'Meals');
  await page.getByRole('button', { name: 'Swap breakfast' }).click();
  await sheet(page).getByLabel('Find a meal or a food').fill('mmore koko');
  await sheet(page).locator('.pick-list button').first().click();
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect.poll(now).toBe('corn_porridge_egg_toast');
  expect(JSON.stringify(await ama.api('GET', '/v1/market'))).toContain('corn_dough');
});

test('next week: other meals, or the same as this week', async ({ ama, open }) => {
  const page = await open(ama), weeks = async () => (await ama.api('GET', '/v1/meals')).weeks.map(w => w.days.map(d => d.meals.map(m => m.meal_id)));
  await tab(page, 'Meals');
  await tap(page, 'Next week');
  const before = await weeks();
  await tap(page, 'Pick other meals');
  await question(page).getByRole('button', { name: 'Pick new meals' }).click();
  await says(page, 'New meals planned');
  const after = await weeks();
  expect(after[0]).toEqual(before[0]);
  expect(after[1]).not.toEqual(before[1]);
  await tap(page, 'Copy this week');
  await question(page).getByRole('button', { name: 'Copy this week' }).click();
  await says(page, 'Next week is a copy of this week');
  const copied = await weeks(), last = copied[0].length - 1;
  expect(copied[1][last]).toEqual(copied[0][last]);
});

test('sharing planned meals, and nothing more', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  await target(kofi);
  const page = await open(ama);
  await tab(page, 'Meals');
  await expect(page.getByRole('button', { name: "Kofi's meals" })).toHaveCount(0);
  const his = await open(kofi);
  await account(his);
  await openRow(his, 'Partner and sharing');
  await his.getByRole('switch', { name: /^Planned meals/ }).click();
  await tap(his, 'Save');
  await expect.poll(async () => (await kofi.api('GET', '/v1/partner')).sharing?.meals).toBe(true);
  await page.reload();
  await tab(page, 'Meals');
  await tap(page, "Kofi's meals");
  await expect(page.locator('#app')).not.toContainText(/\d+ kcal/);
  expect(JSON.stringify(await ama.api('GET', '/v1/partner/meals'))).not.toMatch(/kcal|protein|carbs|plate|fast_|eating|health/);
});

test('sharing a kitchen, and going back to your own', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  await target(ama);
  const page = await open(ama), names = async who => (await plan(who)).map(d => d.meals.map(m => m.meal_id));
  await account(page);
  await openRow(page, 'Partner and sharing');
  await tap(page, 'Ask to share a kitchen');
  await says(page, 'Kofi will see it on their Meals page');
  const his = await open(kofi);
  await tab(his, 'Meals');
  await tap(his, 'See what that means');
  await tap(his, 'Share a kitchen');
  await question(his).getByRole('button', { name: 'Share a kitchen' }).click();
  await says(his, 'You share a kitchen now');
  expect(await names(kofi)).toEqual(await names(ama));
  // He sees how much of the side she gets, and none of her figures.
  const seen = await kofi.api('GET', '/v1/meals'), mine = (await ama.api('GET', '/v1/meals')).settings.kcal_target;
  expect(seen.settings.kcal_target).not.toBe(mine);
  expect(JSON.stringify(seen)).not.toContain(`:${mine}`);
  await his.reload();
  await account(his);
  await openRow(his, 'Partner and sharing');
  await tap(his, 'Go back to own kitchens');
  await question(his).getByRole('button', { name: 'Own kitchens' }).click();
  await says(his, 'You each have your own meals now');
  expect((await ama.api('GET', '/v1/meals')).kitchen.shared).toBe(false);
});

test('joining a kitchen offers to change what does not suit whoever joins', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', ama.email, kofi.email);
  await kofi.api('PATCH', '/v1/meals/settings', { avoid: ['fish'] });
  await ama.api('PUT', '/v1/kitchen/ask');
  const his = await open(kofi), misfits = async () => (await kofi.api('GET', '/v1/meals')).weeks.reduce((n, w) => n + w.misfits, 0), last = (await plan(ama)).at(-1).date;
  await ama.api('PUT', `/v1/meals/plan/${last}/dinner`, { meal_id: 'grilled_tilapia' });
  await tab(his, 'Meals');
  await tap(his, 'See what that means');
  await tap(his, 'Share a kitchen');
  await question(his).getByRole('button', { name: 'Share a kitchen' }).click();
  await expect(question(his)).toContainText(/\d+ meals? do(es)?n't suit you/);
  await expect(question(his)).toContainText('They were planned for Ama.');
  expect(await misfits()).toBeGreaterThan(0);
  await question(his).getByRole('button', { name: /^Change (it|them)$/ }).click();
  await says(his, 'Meals changed');
  await expect.poll(misfits).toBe(0);
});

test('the weekly check-in and the last 7 days of food', async ({ ama, open }) => {
  await target(ama);
  const page = await open(ama), date = await today(page), lunch = (await day(ama, page)).meals.find(m => m.time_id === 'lunch');
  await ama.api('PUT', `/v1/weights/${date}`, { weight_kg: 70 });
  await ama.api('PUT', `/v1/meals/logs/${crypto.randomUUID()}`, { date, time_id: 'lunch', time_name: 'Lunch', planned: true, meal_id: lunch.meal_id, name: 'Lunch', amount: 'all', kcal: lunch.plate.kcal, protein_g: lunch.plate.protein_g, carbs_g: lunch.plate.carbs_g });
  await page.reload();
  await tap(page, 'Log something');
  await openRow(page, 'Weekly check-in');
  await expect(page.getByText(/The next check-in is on/)).toBeInViewport();
  await expect(page.getByRole('img', { name: `Today so far: ${lunch.plate.kcal} kcal` })).toBeVisible();
});

test('the back button closes a recipe, not the app', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'Meals');
  await page.locator('.mrow-main').first().click();
  await tap(page, 'Cook');
  await expect(sheet(page).getByText('How to make it')).toBeVisible();
  await back(page);
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('heading', { level: 1, name: "This week's meals" })).toBeVisible();
});

test("meals that don't suit someone say so in one line, and why when opened", async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
  await target(ama);
  await ama.api('PATCH', '/v1/meals/settings', { eating_plans: ['keto'] });
  const page = await open(ama);
  await tab(page, 'Meals');
  await allMeals(page);
  // One card with a long story would leave an empty space under all the others.
  const lines = await page.locator('.dish-row .warn').evaluateAll(all => all.map(w => w.offsetHeight / parseFloat(getComputedStyle(w).lineHeight)));
  expect(lines.length).toBeGreaterThan(5);
  for (const n of lines) expect(n).toBeLessThan(1.5);
  await page.getByRole('button', { name: /^Hausa Koko.*Doesn't suit you$/ }).first().click();
  await expect(page.getByText(/^Doesn't fit your keto plan\./)).toBeVisible();
  // Buttons next to each other never touch.
  await page.keyboard.press('Escape');
  const gaps = await page.locator('.day-meals .chips').evaluate(e => { const b = [...e.children].map(c => c.getBoundingClientRect()); return b.slice(1).map((r, i) => r.top > b[i].top ? r.top - b[i].bottom : r.left - b[i].right); });
  for (const px of gaps) expect(px).toBeGreaterThanOrEqual(8);
});

test('a meal you skipped is kept as skipped, counts as nothing, and can be put right', async ({ ama, open }) => {
  await target(ama);
  const page = await open(ama), lunch = (await day(ama, page)).meals.find(m => m.time_id === 'lunch'), kept = async () => (await logs(ama)).map(l => [l.time_id, l.meal_id, l.skipped, l.kcal, !!l.photo]);
  await page.getByRole('button', { name: 'Log lunch' }).click();
  await sheet(page).locator('input[type=file]').setInputFiles(DOT);
  await expect(sheet(page).getByAltText('What you had')).toBeVisible();
  await tap(page, 'Save');
  await expect.poll(kept).toMatchObject([['lunch', lunch.meal_id, false, expect.any(Number), true]]);

  // It was a mistake: they skipped it. The picture goes too.
  const row = page.locator('.tl.meal.done');
  await row.locator('.tl-main').click();
  await tap(page, 'Edit log');
  await sheet(page).getByRole('radio', { name: /^I skipped it/ }).click();
  await expect(sheet(page).getByText('How much of it?')).toHaveCount(0);
  await expect(sheet(page).getByText('Picture', { exact: true })).toHaveCount(0);
  await tap(page, 'Save changes');
  await says(page, 'Entry updated');
  await expect.poll(kept).toEqual([['lunch', lunch.meal_id, true, 0, false]]);
  await expect(sheet(page)).toContainText('You skipped this meal');
  await page.keyboard.press('Escape');
  await expect(row).toContainText('Lunch, skipped');
  await tab(page, 'Meals');
  await expect(page.getByText('You skipped this')).toBeVisible();
  await expect(page.locator('.day-total')).toContainText(/0 of \d+ kcal logged/);
  await expect(page.locator('.day-total')).not.toContainText("aren't known");
  expect((await day(ama, page)).meals.find(m => m.time_id === 'lunch').meal_id).toBe(lunch.meal_id);

  // They had it after all, with the figures of the whole plate.
  await page.getByRole('button', { name: 'Edit your lunch log' }).click();
  await expect(sheet(page).getByRole('radio', { name: /^I skipped it/ })).toHaveAttribute('aria-checked', 'true');
  await sheet(page).getByRole('radio', { name: /The planned meal/ }).click();
  await tap(page, 'Save changes');
  await expect.poll(kept).toEqual([['lunch', lunch.meal_id, false, Math.round(lunch.plate.kcal / 10) * 10, false]]);
});

test('the marks of logged, skipped and extra meals have one size and place, and open what was logged', async ({ ama, open }) => {
  const page = await open(ama), date = await today(page), log = more => ama.api('PUT', `/v1/meals/logs/${crypto.randomUUID()}`, { date, planned: false, meal_id: null, amount: 'all', kcal: 300, protein_g: 9, carbs_g: 40, fat_g: 9, ...more });
  await log({ time_id: 'breakfast', time_name: 'Breakfast', name: 'Oats' });
  await log({ time_id: 'lunch', time_name: 'Lunch', name: 'Lunch', kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, skipped: true });
  await log({ time_id: null, time_name: 'Extra', name: 'Bofrot' });
  await page.reload();
  await tab(page, 'Meals');
  const marks = page.locator('.mrow .tock');
  await expect(marks).toHaveCount(3);
  const boxes = await marks.evaluateAll(all => all.map(el => { const { width, height, right } = el.getBoundingClientRect(); return [width, height, right]; }));
  expect(boxes[1]).toEqual(boxes[0]);
  expect(boxes[2]).toEqual(boxes[0]);
  const swap = await page.getByRole('button', { name: 'Swap dinner' }).boundingBox();
  expect([swap.width, swap.height]).toEqual(boxes[0].slice(0, 2));
  await page.getByRole('button', { name: 'Edit your bofrot log' }).click();
  await expect(sheet(page).getByLabel('What was it?')).toHaveValue('Bofrot');
});

for (const wide of [false, true]) test(`something extra opens like the other meals${wide ? ', on a computer' : ''}`, async ({ ama, open }) => {
  const page = await open(ama, wide ? { viewport: { width: 1280, height: 900 } } : {}), id = crypto.randomUUID();
  await ama.api('PUT', `/v1/meals/logs/${id}`, { date: await today(page), time_id: null, time_name: 'Extra', planned: false, meal_id: null, name: 'Fried yam and chicken', amount: 'all', kcal: 640 });
  await page.reload();
  const place = wide ? page.getByRole('complementary', { name: 'Details' }).locator('.panel-card') : sheet(page), heading = place.getByRole('heading', { name: 'Fried yam and chicken' });
  await page.getByRole('button', { name: /^Fried yam and chicken/ }).click();
  await expect(heading).toBeVisible();
  await expect(place).toContainText("Protein, carbs and fat aren't filled in.");
  await expect(place).not.toContainText('You had this instead of');
  if (!wide) await page.keyboard.press('Escape');
  await tab(page, 'Meals');
  await page.locator('.mrow-main').filter({ hasText: 'Fried yam' }).click();
  await expect(heading).toBeVisible();
  await tap(page, 'Edit log');
  await sheet(page).getByLabel('What was it?').fill('Yam and chicken');
  await tap(page, 'Save changes');
  await expect(place.getByRole('heading', { name: 'Yam and chicken' })).toBeVisible();
  await tap(page, 'Edit log');
  await tap(page, 'Delete this entry');
  await tap(page, 'Delete');
  await says(page, 'Entry deleted');
  if (wide) await expect(place.getByRole('heading', { level: 2 }).first()).not.toHaveText('Yam and chicken'); else await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect.poll(async () => (await logs(ama)).length).toBe(0);
});

test('an extra from the list has its plate and recipe right there', async ({ ama, open }) => {
  const page = await open(ama), meal = (await ama.api('GET', '/v1/food')).meals.find(m => m.id === 'goat_light_soup');
  await ama.api('PUT', `/v1/meals/logs/${crypto.randomUUID()}`, { date: await today(page), time_id: null, time_name: 'Extra', planned: false, meal_id: meal.id, name: meal.name.replace('{side}', 'Fufu'), amount: 'all', kcal: 500, protein_g: 40, carbs_g: 60, fat_g: 10 });
  await page.reload();
  await tab(page, 'Meals');
  await page.locator('.mrow-main').filter({ hasText: 'Extra' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Edit log' })).toHaveCount(1);
  await expect(sheet(page).locator('.macros')).toHaveCount(1); // of what they had
  await expect(sheet(page).getByText('Half veg')).toBeVisible();
  await tap(page, 'Cook');
  await expect(sheet(page).getByRole('heading', { name: 'How to make it' })).toBeVisible();
  await expect(sheet(page).getByText('See what you had')).toHaveCount(0);
});

test('the day is in the order they had it, with the time of an extra', async ({ ama, open }) => {
  const page = await open(ama), order = () => page.locator('.mrow .at').evaluateAll(all => all.map(el => el.textContent.trim())), box = sheet(page).getByLabel('When did you have it?');
  const edit = async () => { await page.getByRole('button', { name: 'Edit your porridge log' }).click(); await unfold(page, 'Had at'); };
  await setClock(page, 20, 0);
  await tab(page, 'Meals');
  await tap(page, 'Log something else');
  await expect(box).toHaveValue(/^20:0/); // now
  await unfold(page, 'Had at');
  await sheet(page).getByLabel('What was it?').fill('Porridge');
  await box.fill('21:00');
  await tap(page, 'Save');
  await expect(sheet(page).getByRole('alert')).toHaveText("It isn't 9:00 pm yet. Enter when you had it.");
  await box.fill('10:15');
  await tap(page, 'Save');
  await expect.poll(order).toEqual(['Breakfast', 'Extra, 10:15 am', 'Lunch', 'Dinner']);
  await expect.poll(async () => (await logs(ama)).map(l => l.eaten_at)).toEqual([615]);
  await edit();
  await expect(box).toHaveValue('10:15');
  await box.fill('06:30');
  await tap(page, 'Save changes');
  await expect.poll(order).toEqual(['Extra, 6:30 am', 'Breakfast', 'Lunch', 'Dinner']);
  // Without a time it comes after what was logged.
  await edit();
  await box.fill('');
  await tap(page, 'Save changes');
  await page.getByRole('button', { name: 'Log lunch' }).click();
  // Dinner has come, so this is a late log of a lunch at its usual hour.
  await expect(box).toHaveValue('13:00');
  await tap(page, 'Save');
  await expect.poll(order).toEqual(['Breakfast', 'Lunch, 1:00 pm', 'Extra', 'Dinner']);
  await page.getByRole('button', { name: 'Log dinner' }).click();
  await expect(box).toHaveValue(/^20:/);
  await unfold(page, 'Had at');
  await box.fill('12:20');
  await tap(page, 'Save');
  await expect.poll(order).toEqual(['Breakfast', 'Dinner, 12:20 pm', 'Lunch, 1:00 pm', 'Extra']);
  await tab(page, 'Today');
  await expect(page.locator('.tl.meal.done').first()).toContainText('Dinner, 12:20 pm');
  await tab(page, 'Meals');
  await page.getByRole('button', { name: 'Edit your lunch log' }).click();
  await sheet(page).getByRole('radio', { name: /^I skipped it/ }).click();
  await expect(box).toHaveCount(0);
  await tap(page, 'Save changes');
  await expect.poll(order).toContain('Lunch');
});

test('something extra has nothing to skip, and skipping works without a connection', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'Meals');
  await tap(page, 'Log something else');
  await expect(sheet(page).getByLabel('What was it?')).toBeVisible();
  await expect(sheet(page).getByRole('radio', { name: /^I skipped it/ })).toHaveCount(0);
  await page.keyboard.press('Escape');
  await page.context().setOffline(true);
  await page.getByRole('button', { name: 'Log dinner' }).click();
  await sheet(page).getByRole('radio', { name: /^I skipped it/ }).click();
  await tap(page, 'Save');
  await says(page, 'Dinner marked as skipped');
  await expect(page.getByText('You skipped this')).toBeVisible();
  expect(await logs(ama)).toEqual([]);
  await page.context().setOffline(false);
  await expect.poll(async () => (await logs(ama)).map(l => [l.time_id, l.skipped])).toEqual([['dinner', true]]);
});

/* ---- Eating outside your hours ---- */
const setClock = (page, hour, minute, days = 0) => page.evaluate(([h, m, n]) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, m, 0, 0); return d.getTime(); }, [hour, minute, days]).then(at => page.clock.setSystemTime(at)).then(() => page.clock.runFor(61_000));
const fasts = (who, hours, from = 720) => who.api('PATCH', '/v1/meals/settings', { health_condition: false, birth_year: 1992 }).then(() => who.api('PATCH', '/v1/meals/settings', { fast_hours: hours, eating_from: from }));

test('a late dinner shows how long the fast really is, and you can start later once', async ({ ama, open }) => {
  await fasts(ama, 20);
  const page = await open(ama), card = page.locator('.fast-card'), later = async () => (await ama.api('GET', '/v1/meals')).settings.later_start;
  await setClock(page, 17, 35);
  await tab(page, 'Meals');
  await expect(card).toContainText('Fasting until 12 noon');
  await expect(card.getByRole('button')).toHaveCount(0);
  await page.getByRole('button', { name: 'Log dinner' }).click();
  const when = sheet(page).getByLabel('When did you finish eating?');
  await expect(when).toHaveValue(/^17:3[5-7]$/);
  await expect(sheet(page)).toContainText('Your eating hours are 12 noon to 4:00 pm.');
  await when.fill('23:00');
  await tap(page, 'Save');
  await expect(sheet(page).getByRole('alert')).toContainText("It isn't 11:00 pm yet");
  await when.fill('17:30');
  await tap(page, 'Save');
  await expect(card).toContainText('You last ate at 5:30 pm, so this fast is about 18½ hours.');
  await expect.poll(async () => (await logs(ama)).map(l => [l.time_id, l.eaten_at])).toEqual([['dinner', 1050]]);
  await expect(card).toContainText('You would eat from 1:30 pm, after a full 20 hours. Only that day.');

  await tab(page, 'Today');
  await expect(page.locator('.tl.fast').last()).toContainText('Start later tomorrow?');
  await page.locator('.tl.fast button').last().click();
  await card.getByRole('button', { name: 'Start later tomorrow' }).click();
  await expect(card).toContainText('Fasting until 1:30 pm');
  await expect(card).toContainText('After that it is 12 noon again.');
  expect(await later()).toMatchObject({ from: 810 });
  await card.getByRole('button', { name: 'Start at 12 noon after all' }).click();
  await expect(card).toContainText('Fasting until 12 noon');
  expect(await later()).toBe(null);
  await card.getByRole('button', { name: 'Start later tomorrow' }).click();
  await expect(card).toContainText('Fasting until 1:30 pm');
  await page.keyboard.press('Escape');

  // The next day: still fasting at noon, all four hours after that, and nothing left of it the day after.
  await setClock(page, 12, 10, 1);
  await expect(page.locator('.tl.fast.now')).toContainText('You can eat from 1:30 pm');
  await setClock(page, 13, 40);
  await tab(page, 'Meals');
  await expect(card).toContainText('You can eat until 5:30 pm');
  await setClock(page, 18, 0);
  await expect(card).toContainText('Fasting until 12 noon');
  await expect(card.getByRole('button')).toHaveCount(0);
});

test('the app only asks about the fast when you eat outside your eating hours', async ({ ama, open }) => {
  await fasts(ama, 16);
  const page = await open(ama), card = page.locator('.fast-card'), when = sheet(page).getByLabel('When did you finish eating?');
  await setClock(page, 13, 0);
  await tab(page, 'Meals');
  await page.getByRole('button', { name: 'Log lunch' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Save' })).toBeVisible();
  await expect(when).toHaveCount(0);
  await tap(page, 'Save');
  // In the evening, dinner was at seven after all.
  await setClock(page, 21, 0);
  await page.getByRole('button', { name: 'Log dinner' }).click();
  await sheet(page).getByRole('radio', { name: /^I skipped it/ }).click();
  await expect(when).toHaveCount(0);
  await sheet(page).getByRole('radio').first().click();
  await when.fill('19:00');
  await tap(page, 'Save');
  await expect.poll(async () => (await logs(ama)).map(l => [l.time_id, l.eaten_at]).sort()).toEqual([['dinner', 1140], ['lunch', expect.any(Number)]]);
  await expect(card).not.toContainText('You last ate');
});

test('on a computer the evening fast stays below a late dinner', async ({ ama, open }) => {
  await fasts(ama, 20);
  const { today } = await ama.api('GET', '/v1/meals');
  await ama.api('PUT', `/v1/meals/logs/${crypto.randomUUID()}`, { date: today, time_id: 'dinner', time_name: 'Dinner', planned: false, meal_id: null, name: 'Jollof rice', amount: 'all', kcal: 340, protein_g: 12, carbs_g: 42, fat_g: 13, eaten_at: 1050 });
  const page = await open(ama, { viewport: { width: 1280, height: 850 } }), day = page.locator('.cal-day.today'), fast = day.getByRole('button', { name: 'Fasting from 5:30 pm' });
  await setClock(page, 17, 35);
  const box = await fast.boundingBox(), dinner = await day.getByRole('button', { name: /Jollof rice/ }).boundingBox();
  expect(box.y).toBeGreaterThanOrEqual(dinner.y + dinner.height);
  expect(box.height).toBeGreaterThan(24);
  await fast.click();
  await expect(page.locator('.fast-card')).toContainText('You last ate at 5:30 pm');
});

test('without a fast nobody is asked when they ate', async ({ ama, open }) => {
  const page = await open(ama);
  await setClock(page, 22, 0);
  await tab(page, 'Meals');
  await page.getByRole('button', { name: 'Log dinner' }).click();
  await expect(sheet(page).getByRole('button', { name: 'Save' })).toBeVisible();
  await expect(sheet(page).getByLabel('When did you finish eating?')).toHaveCount(0);
});

const ago = (page, n) => page.evaluate(n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toLocaleDateString('en-CA'); }, n);
const had = (who, date, name, more = {}) => who.api('PUT', `/v1/meals/logs/${crypto.randomUUID()}`, { date, time_id: null, time_name: 'Extra', planned: false, meal_id: null, name, amount: 'all', kcal: 380, protein_g: 9, carbs_g: 52, fat_g: 15, ...more });

test('something you had before is logged again with one tap', async ({ ama, open }) => {
  const page = await open(ama);
  await had(ama, await ago(page, 40), 'Kelewele');
  await had(ama, await ago(page, 41), 'kelewele', { kcal: 111 });
  await had(ama, await ago(page, 3), 'Fried rice', { kcal: 900, protein_g: null });
  await had(ama, await ago(page, 2), 'Waakye', { meal_id: 'waakye_bowl' });
  await had(ama, await ago(page, 2), 'Dinner', { skipped: true, time_id: 'dinner', kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0 });
  await page.reload();
  await tab(page, 'Meals');
  await page.getByRole('button', { name: 'Log something else' }).first().click();
  const again = sheet(page).locator('.again button');
  await expect(again).toHaveCount(3); // each once, and nothing they skipped
  await expect(again.last()).toContainText('380 kcal');
  await again.filter({ hasText: 'Waakye' }).click();
  await expect(sheet(page).getByRole('button', { name: /^Choose something else than .*Waakye/ })).toBeVisible();
  await again.filter({ hasText: 'Kelewele' }).click();
  await expect(sheet(page).getByLabel('What was it?')).toHaveValue('Kelewele');
  await expect(sheet(page).getByLabel('Calories, if you know them')).toHaveValue('380');
  await expect(sheet(page).getByLabel('Carbs')).toHaveValue('52');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await says(page, 'Meal logged');
  const date = await today(page);
  await expect.poll(async () => (await logs(ama)).find(l => l.date === date)).toMatchObject({ name: 'Kelewele', kcal: 380, protein_g: 9, carbs_g: 52, fat_g: 15, amount: 'all' });
  // With calories hidden the names are still there.
  await ama.api('PATCH', '/v1/meals/settings', { hide_kcal: true });
  await page.reload();
  await tab(page, 'Meals');
  await page.getByRole('button', { name: 'Log something else' }).first().click();
  await expect(again.first()).toContainText('Kelewele');
  await expect(sheet(page)).not.toContainText('kcal');
});

test('a meal you want more often, and one the app should leave out', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', 'ama@example.com', 'kofi@example.com');
  await ama.api('PUT', '/v1/kitchen/ask');
  await kofi.api('POST', '/v1/kitchen/join');
  const page = await open(ama), date = await ago(page, -5), at = `/v1/meals/plan/${date}`;
  await ama.api('PUT', `${at}/lunch`, { meal_id: 'jollof_chicken' });
  await page.reload();
  await tab(page, 'Meals');
  const card = name => page.locator('.library .meal-card').filter({ hasText: name }), taste = page.locator('.taste').filter({ visible: true }).last();
  const where = async () => (await plan(ama)).filter(d => d.date >= date).flatMap(d => d.meals).filter(m => m.meal_id === 'jollof_chicken').length;
  await allMeals(page);
  await card('Jollof').first().click();
  await taste.getByRole('button', { name: 'More often' }).click();
  await says(page, "You'll see it more often");
  await expect(taste).toContainText('It comes back in most weeks');
  await taste.getByRole('button', { name: 'Never' }).click();
  await expect(page.getByRole('alertdialog')).toContainText(/is planned (on \d days|for .+), for you and Kofi/);
  await question(page).getByRole('button', { name: 'Keep it there' }).click();
  await says(page, "The app won't plan it");
  expect(await where()).toBeGreaterThan(0);
  await taste.getByRole('button', { name: 'As usual' }).click();
  await says(page, 'Planned as usual');
  await taste.getByRole('button', { name: 'Never' }).click();
  await question(page).getByRole('button', { name: 'Plan something else' }).click();
  await says(page, 'Left out, and other meals are planned');
  expect(await where()).toBe(0);
  // Whoever shares the kitchen sees why.
  const his = await open(kofi);
  await tab(his, 'Meals');
  await allMeals(his);
  await expect(his.getByRole('heading', { name: 'Left out' })).toBeVisible();
  await expect(his.locator('.library .meal-card').filter({ hasText: 'Ama left it out' })).toHaveCount(1);
});

test("the day's total in one line on Today, and never for who hides figures", async ({ ama, open }) => {
  await target(ama);
  const page = await open(ama), date = await today(page), line = page.locator('.eaten');
  await expect(line).toHaveCount(0); // nothing logged yet
  await ama.api('PUT', `/v1/meals/logs/${crypto.randomUUID()}`, { date, time_id: 'breakfast', time_name: 'Breakfast', planned: false, meal_id: null, name: 'Oats', amount: 'all', kcal: 480, protein_g: 28, carbs_g: 55 });
  await page.reload();
  await expect(line).toHaveText(/^480 of \d+ kcal, 28 g protein$/);
  await line.click();
  await expect(page.getByRole('heading', { level: 1, name: "This week's meals" })).toBeVisible();
  // A meal they typed in is a plate with a mark, and a day before they joined is an empty place.
  await expect(page.locator('.mrow').filter({ hasText: 'Oats' }).locator('.dish.typed')).toBeVisible();
  const total = await page.locator('.day-total').boundingBox(), chips = await page.locator('.day-meals .chips').boundingBox();
  expect(total.y + total.height).toBeLessThanOrEqual(chips.y);
  await ama.api('PATCH', '/v1/meals/settings', { hide_kcal: true });
  await page.reload();
  await expect(page.locator('.tl.meal, .now-block.tang').first()).toBeVisible();
  await expect(line).toHaveCount(0);
});
