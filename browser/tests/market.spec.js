// The market: ticking without a connection, two phones on one list, bigger shops, and what people change.
import { back, expect, question, says, tab, tap, test } from '../fitplate.js';

const lists = async who => Object.fromEntries((await who.api('GET', '/v1/market')).lists.map(l => [l.id, l]));
const done = r => (r.bought || 0) >= (r.enough ?? r.amount);
const stall = (page, name) => page.locator('.stall').filter({ has: page.getByRole('heading', { name }) });
const row = (page, name) => page.locator('.shop-row').filter({ hasText: name }).first();
const basket = page => page.locator('.basket');
const linger = page => page.clock.runFor(2500); // a ticked row stays where it is for a moment
const names = async (who, ids) => { const { foods } = await who.api('GET', '/v1/food'), all = new Map(foods.map(f => [f.id, f])); return ids.map(id => all.get(id).name); };
const buys = async (who, ...ids) => { for (const id of ids) await who.api('PUT', `/v1/market/basics/${id}`, { every_weeks: 4 }); }; // whatever they eat
const shareKitchen = async (server, ama, kofi) => {
  server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
  await kofi.api('PUT', '/v1/kitchen/ask');
  await ama.api('POST', '/v1/kitchen/join');
};

test('a ticked thing stays for a moment, then goes to the basket, and can come back', async ({ ama, open }) => {
  await buys(ama, 'sugar');
  const page = await open(ama);
  await tab(page, 'Market');
  const all = (await lists(ama)).week.rows.length;
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${all} things left to buy`);
  await row(page, 'Sugar').click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(`${all - 1} things left to buy`);
  await expect(stall(page, 'Kitchen basics').locator('[aria-pressed="true"]')).toHaveCount(1);
  await linger(page);
  await expect(stall(page, 'Kitchen basics').getByText('Sugar')).toHaveCount(0);
  await says(page, `1 of ${all} in your basket`);
  await expect.poll(async () => done((await lists(ama)).week.rows.find(r => r.id === 'sugar'))).toBe(true);
  await page.getByRole('button', { name: /^In your basket/ }).click();
  await basket(page).locator('.shop-row').filter({ hasText: 'Sugar' }).click();
  await expect(stall(page, 'Kitchen basics').getByText('Sugar')).toBeVisible();
  await expect(basket(page)).toHaveCount(0);
  await expect.poll(async () => (await lists(ama)).week.rows.find(r => r.id === 'sugar').bought).toBeUndefined();
});

// How often they shop is in the food settings. From here that page opens straight away.
async function shops(page, name) {
  await tap(page, 'Cooking and shopping');
  await page.getByRole('radio', { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole('radio', { name: new RegExp(`^${name}`) })).toBeChecked();
  await tap(page, 'Done');
}

test('a whole trip without a connection, also after closing the app', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'Market');
  await tap(page, 'Next week');
  await expect(page.locator('.stall').first()).toBeVisible();
  await page.context().setOffline(true);
  const count = await page.locator('.stall .shop-row').count();
  for (let n = 0; n < count; n++) await page.locator('.stall .shop-row[aria-pressed="false"]').first().click();
  await page.getByLabel('Item to add').fill('  Pawpaw  ');
  await tap(page, 'Add');
  await says(page, /\d\d market changes saved on this phone/);
  await linger(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('1 thing left to buy');
  await row(page, 'Pawpaw').click();
  await linger(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Everything is in your basket');
  expect((await lists(ama)).next.rows.filter(done)).toHaveLength(0);
  await page.evaluate(() => navigator.serviceWorker?.ready);
  await page.reload().catch(() => {}); // where nothing serves the page offline, the next lines load it again
  await page.context().setOffline(false);
  if (!await page.locator('#app').count()) await page.reload();
  await expect.poll(async () => (await lists(ama)).next.rows.filter(r => !done(r)).length).toBe(0);
  const { next } = await lists(ama);
  expect(next.rows).toHaveLength(count + 1);
  expect(next.rows.at(-1)).toMatchObject({ name: 'Pawpaw', category: 'Greens & Veg', bought: 1 });
  await tab(page, 'Market');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Everything is in your basket');
});

test('two phones shop from one list, and it follows the meals', async ({ ama, kofi, server, open }) => {
  await shareKitchen(server, ama, kofi);
  await buys(ama, 'salt', 'sugar', 'tea');
  const hers = await open(ama), his = await open(kofi);
  for (const page of [hers, his]) { await tab(page, 'Market'); await expect(page.getByText(/^Shared with (Ama|Kofi)\./)).toBeVisible(); }
  await row(hers, 'Iodised salt').click();
  await expect.poll(async () => done((await lists(kofi)).week.rows.find(r => r.id === 'salt'))).toBe(true);
  const at = Date.now();
  await expect(his.locator('.stall').getByText('Iodised salt')).toHaveCount(0, { timeout: 10_000 });
  expect(Date.now() - at).toBeLessThan(10_000);
  // Both tick something at the same moment: neither is lost.
  await Promise.all([row(hers, 'Sugar').click(), row(his, 'Tea bags').click()]);
  await expect.poll(async () => (await lists(ama)).week.rows.filter(r => ['salt', 'sugar', 'tea'].some(id => r.id.startsWith(id)) && done(r)).length).toBe(3);
  await hers.getByLabel('Item to add').fill('Candles');
  await tap(hers, 'Add');
  await expect(his.locator('.stall').getByText('Candles')).toBeVisible({ timeout: 10_000 });
  // How often they shop is one choice for both.
  await shops(hers, 'Every month');
  await expect(his.getByText('Your monthly shop')).toBeVisible({ timeout: 10_000 });
  await expect(his.locator('.stall').getByText('Candles')).toBeVisible();
});

test('a meal that needs more puts the food back with what is missing', async ({ ama, open }) => {
  const food = await ama.api('GET', '/v1/food'), { weeks } = await ama.api('GET', '/v1/meals'), next = weeks.at(-1);
  // A week of the same meal but for one day, then that day too.
  const meal = food.meals.find(m => m.suits.includes('main') && !m.only_chosen && m.ingredients.some(i => i.food === 'eggs')), days = next.days.map(d => d.date);
  for (const day of days) await ama.api('PUT', `/v1/meals/plan/${day}/dinner`, { meal_id: day === days[6] ? food.meals.find(m => m.suits.includes('main') && !m.ingredients.some(i => i.food === 'eggs')).id : meal.id });
  const page = await open(ama);
  await tab(page, 'Market');
  await tap(page, 'Next week');
  await row(page, /^\s*Eggs/).click();
  await linger(page);
  await expect(page.locator('.stall').getByText('Eggs', { exact: true })).toHaveCount(0);
  await expect.poll(async () => done((await lists(ama)).next.rows.find(r => r.id === 'eggs'))).toBe(true);
  await ama.api('PUT', `/v1/meals/plan/${days[6]}/dinner`, { meal_id: meal.id });
  await tab(page, 'Today');
  await tab(page, 'Market');
  await expect(row(page, /^\s*Eggs/)).toContainText(/\d+ eggs? more/);
});

test('a bigger shop starts at the first tick, and the weekly lists leave out what it covers', async ({ ama, open }) => {
  const page = await open(ama), before = await lists(ama), [once] = before.two.rows.filter(r => !r.weekly && before.next.rows.some(x => x.id === r.id) && !['Basics'].includes(r.category)), [name] = await names(ama, [once.id]);
  await tab(page, 'Market');
  await expect(page.getByRole('group', { name: 'Which week' })).toBeVisible();
  await shops(page, 'Every 2 weeks');
  await expect(page.getByText('Your two-week shop')).toBeVisible();
  await expect(page.getByRole('group', { name: 'Which week' })).toHaveCount(0);
  await expect(page.getByText(/The two weeks start when you tick the first thing that keeps\.$/)).toBeVisible();
  await page.context().setOffline(true);
  await page.locator('.stall .shop-row').filter({ hasText: name }).first().click();
  await expect(page.getByText(/^For your meals until /)).toBeVisible();
  await page.context().setOffline(false);
  await expect.poll(async () => (await lists(ama)).next.covered).toContain(once.id);
  const check = async () => {
    await expect(page.locator('.stall').getByText(name, { exact: true })).toHaveCount(0);
    await expect(page.getByRole('heading', { name: 'Already in from your two-week shop' })).toBeVisible();
    await expect(page.locator('.shop-more')).toContainText(name);
  };
  await shops(page, 'Every month');
  await check();
  await shops(page, 'Every week');
  await tap(page, 'Next week');
  await check();
  // Weekly things can be ticked on the bigger list too, and unticked on their own.
  await shops(page, 'Every 2 weeks');
  await linger(page);
  const weekly = (await lists(ama)).two.rows.filter(r => r.weekly)[0], [fresh] = await names(ama, [weekly.id]);
  await page.locator('.stall .shop-row').filter({ hasText: fresh }).first().click();
  await linger(page);
  await page.getByRole('button', { name: /^In your basket/ }).click();
  await tap(page, 'Untick the weekly things');
  await expect(page.locator('.stall').getByText(fresh, { exact: true }).first()).toBeVisible();
  await expect(basket(page).getByText(name, { exact: true })).toBeVisible();
  await tap(page, 'Untick everything');
  await question(page).getByRole('button', { name: 'Untick everything' }).click();
  await expect(basket(page)).toHaveCount(0);
  await expect.poll(async () => (await lists(ama)).two.started_on).toBeNull();
});

test('shopping every month plans all of its weeks, and they can be seen and changed before you go', async ({ ama, open }) => {
  const page = await open(ama), weeks = page.getByRole('group', { name: 'Which week' }), plan = async () => (await ama.api('GET', '/v1/meals')).weeks;
  await tab(page, 'Meals');
  await expect(weeks.getByRole('button')).toHaveText(['This week', 'Next week']);
  await tab(page, 'Market');
  await shops(page, 'Every month');
  await expect(page.getByText(/^For your meals from today to /)).toBeVisible();
  await tab(page, 'Meals');
  const all = await plan();
  expect([4, 5]).toContain(all.length); // four when today is a Monday
  await expect(weeks.getByRole('button')).toHaveCount(all.length);
  await weeks.getByRole('button').nth(3).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Meals in three weeks');
  await expect(page.locator('.day-meals h2')).toHaveText(new RegExp(`^Monday,? ${+all[3].monday.slice(8)} `));
  await tap(page, 'Pick other meals');
  await expect(question(page)).toContainText('all of the week of ');
  await question(page).getByRole('button', { name: 'Pick new meals' }).click();
  await says(page, 'New meals planned');
  const now = await plan(), ids = w => w.days.map(d => d.meals.map(m => m.meal_id));
  expect(ids(now[3])).not.toEqual(ids(all[3]));
  expect(ids(now[2])).toEqual(ids(all[2]));
  await tap(page, 'Copy the week before');
  await question(page).getByRole('button', { name: 'Copy it' }).click();
  await says(page, 'Copied from the week before');
  expect(ids((await plan())[3])).toEqual(ids(all[2]));
  // Every week again: back to two weeks, and the page goes back to today.
  await tab(page, 'Market');
  await shops(page, 'Every week');
  await tab(page, 'Meals');
  await expect(weeks.getByRole('button')).toHaveText(['This week', 'Next week']);
  await expect(page.locator('.day-meals h2')).toHaveText('Today');
});

test('with a freezer, fish and meat are bought once, and raw ones never keep longer than two days in the fridge', async ({ ama, open }) => {
  const page = await open(ama), raw = (await ama.api('GET', '/v1/food')).foods.filter(f => f.raw), next = (await lists(ama)).next.rows.filter(r => raw.some(f => f.id === r.id));
  test.skip(!next.length, 'nothing raw is planned next week');
  await tab(page, 'Market');
  await tap(page, 'Next week');
  await expect(stall(page, 'Proteins').locator('.keep-note')).toContainText(/^Raw .* (keep|keeps) for 2 days in the fridge/);
  const food = raw.find(f => f.id === next[0].id);
  await page.getByRole('button', { name: `How long this lasts: ${food.name}` }).first().click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByRole('button', { name: /week/ })).toHaveCount(0);
  await expect(sheet.getByRole('button', { name: 'Cupboard' })).toHaveCount(0);
  await expect(sheet.getByText(/2 days is the most for raw fish and meat/)).toBeVisible();
  await back(page);
  await expect(sheet).toBeHidden();
  await tap(page, 'Cooking and shopping');
  await page.getByRole('switch', { name: /We have a freezer/ }).click();
  await expect(page.getByRole('switch', { name: /We have a freezer/ })).toBeChecked();
  await tap(page, 'Done');
  await expect(stall(page, 'Proteins').locator('.keep-note')).toContainText(/Freeze the rest/);
  await expect(page.locator('.stall').getByText(food.name, { exact: true })).toHaveCount(1);
  await shops(page, 'Every 2 weeks');
  await expect(page.locator('.stall .shop-row').filter({ hasText: food.name }).first()).toContainText('Freeze in weekly packs');
});

test('a row says how to buy it, and the cupboard is only said once', async ({ ama, open }) => {
  await ama.api('PATCH', '/v1/market', { shop_for: 'month' });
  const [{ month }, { foods }] = await Promise.all([lists(ama), ama.api('GET', '/v1/food')]);
  const oil = month.rows.find(r => foods.find(f => f.id === r.id)?.bulk?.unit === 'ml'), dry = month.rows.find(r => foods.find(f => f.id === r.id)?.unit?.[0] === 'cup dry');
  const page = await open(ama), row = id => page.locator('.stall .shop-row').filter({ has: page.getByText(foods.find(f => f.id === id).name, { exact: true }) }).locator('.qty');
  await tab(page, 'Market');
  await expect(row(oil.id)).toHaveText(/^\d+ bottles? of [\d.]+ (ml|litres?)\. You need about [\d.]+ (ml|litres?)$/);
  await expect(row(dry.id)).toHaveText(/^About [\d.]+ k?g, or \S+ cups?$/);
  await expect(page.locator('.stall .qty').filter({ hasText: /tbsp|tsp/ })).toHaveCount(0);
  await expect(page.locator('.stall .shop-row').filter({ hasText: 'Keeps in the cupboard' })).toHaveCount(0);
  await expect(stall(page, 'Starches').locator('.type-h').first()).toContainText('Keep these in the cupboard');
});

test('fewer different foods: asks first, plans the coming days again, and the list gets shorter', async ({ ama, open }) => {
  await ama.api('PATCH', '/v1/market', { shop_for: 'month' });
  const plan = async () => (await ama.api('GET', '/v1/meals')).weeks.flatMap(w => w.days), rows = async () => (await lists(ama)).month.rows.length;
  const page = await open(ama), before = await rows(), was = await plan(), today = (await ama.api('GET', '/v1/meals')).today, toggle = page.getByRole('switch', { name: /^Fewer different foods/ });
  await tab(page, 'Market');
  await tap(page, 'Cooking and shopping');
  await toggle.click();
  await expect(question(page)).toContainText('the app picks other meals from tomorrow on');
  await question(page).getByRole('button', { name: 'Not now' }).click();
  await expect(toggle).not.toBeChecked();
  expect(await plan()).toEqual(was);
  await toggle.click();
  await question(page).getByRole('button', { name: 'Plan them again' }).click();
  await says(page, 'Your meals share more foods now');
  await expect(toggle).toBeChecked();
  const now = await plan(), after = await rows(), on = days => days.find(d => d.date === today).meals.map(m => m.meal_id);
  expect(after).toBeLessThan(before);
  expect(on(now)).toEqual(on(was));
  await tap(page, 'Done');
  await expect(page.locator('#page-title')).toHaveText(`${after} things left to buy`);
  // Off again changes nothing that is planned.
  await tap(page, 'Cooking and shopping');
  await toggle.click();
  await says(page, 'New weeks get more different foods again');
  expect(await plan()).toEqual(now);
});

test('people say how long food lasts in their kitchen, and what basics they buy', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'Market');
  await tap(page, 'How long your food lasts');
  const sheet = page.getByRole('dialog');
  await sheet.getByRole('searchbox').fill('tomatoes');
  await sheet.getByRole('button', { name: /^Fresh tomatoes/ }).click();
  await sheet.getByRole('button', { name: '2 weeks', exact: true }).click();
  await expect(sheet.getByText(/^Your choice\. We suggest: fridge, 1 week\./)).toBeVisible();
  await expect(sheet.getByText(/^You buy it once if you shop every 2 weeks/)).toBeVisible();
  await tap(page, 'Back to all foods');
  await expect(sheet.getByRole('button', { name: /^Fresh tomatoes/ })).toContainText('Fridge, 2 weeks (your choice)');
  await tap(page, 'Close');
  expect((await ama.api('GET', '/v1/market')).keeps).toEqual([{ food_id: 'tomatoes', keep: { place: 'fridge', days: 14 }, waits: false }]);
  await tap(page, 'Kitchen basics');
  await sheet.getByLabel('How often you buy sugar').selectOption('Every week');
  await expect(sheet.getByText(/about 143 g a day if only you use it\. The national guidelines say 50 g at most/)).toBeVisible();
  await sheet.getByLabel('How often you buy iodised salt').selectOption("We don't buy it");
  await sheet.getByLabel('How often you buy honey').selectOption('Every 2 months');
  await expect.poll(async () => (await ama.api('GET', '/v1/market')).basics.some(b => b.food_id === 'honey')).toBe(true);
  await tap(page, 'Close');
  await expect(stall(page, 'Kitchen basics').getByText('Honey', { exact: true })).toBeVisible();
  await expect(stall(page, 'Kitchen basics').getByText('Iodised salt')).toHaveCount(0);
});

test('a kitchen basic comes with the meal that uses it', async ({ ama, open }) => {
  const today = (await ama.api('GET', '/v1/meals')).today;
  await ama.api('PUT', `/v1/meals/plan/${today}/lunch`, { meal_id: 'jollof_chicken' });
  const page = await open(ama), sheet = page.getByRole('dialog'), basics = stall(page, 'Kitchen basics');
  await tab(page, 'Meals');
  await page.locator('.mrow-main').filter({ hasText: /jollof/i }).first().click();
  await tap(page, 'Cook');
  const uses = page.locator('.uses');
  await expect(uses.getByRole('heading', { name: 'From your kitchen basics' })).toBeVisible();
  await expect(uses.getByRole('listitem').filter({ hasText: 'Vinegar' })).toContainText('1 cup for washing');
  await expect(uses.getByRole('listitem').filter({ hasText: 'Iodised salt' })).toHaveCount(1);
  await expect(page.locator('.recipe-steps li b')).toHaveText(['a pinch of salt', 'vinegar', 'salt']);
  await page.keyboard.press('Escape');

  await tab(page, 'Market');
  await expect(basics.locator('.shop-row').filter({ hasText: 'Vinegar' })).toContainText(/For \S/);
  await expect(basics.locator('.shop-row').filter({ hasText: 'Seasoning cubes' })).toHaveCount(0);
  await expect(basics.getByRole('button', { name: 'Change these' })).toHaveCount(0);
  await tap(page, 'Kitchen basics');
  const choice = sheet.getByLabel('How often you buy vinegar'), honey = sheet.getByLabel('How often you buy honey');
  await expect(choice.locator('option:checked')).toHaveText('When a meal needs it');
  await expect(honey.locator('option:checked')).toHaveText('When a meal needs it');
  await expect(sheet.getByLabel('How often you buy seasoning cubes').locator('option:checked')).toHaveText('When a meal needs it');
  await choice.selectOption("We don't buy it");
  await expect.poll(async () => (await ama.api('GET', '/v1/market')).never).toEqual(['vinegar']);
  await expect(basics.getByText('Vinegar', { exact: true })).toHaveCount(0);
  await choice.selectOption('When a meal needs it');
  await expect.poll(async () => (await ama.api('GET', '/v1/market')).never).toEqual([]);
  await tap(page, 'Close');
  await expect(basics.getByText('Vinegar', { exact: true })).toBeVisible();
});

test('things people add can be taken off, and emptying the basket asks first', async ({ ama, open }) => {
  await buys(ama, 'sugar');
  const page = await open(ama);
  await tab(page, 'Market');
  for (const [name, where] of [['Charcoal', 'Dry goods and oils'], ['Sobolo', 'Fruit, greens and veg']]) {
    await page.getByLabel('Item to add').fill(name);
    await page.getByLabel('Stall', { exact: true }).selectOption(where);
    await tap(page, 'Add');
    await expect(stall(page, where).getByText(name)).toBeVisible();
  }
  await tap(page, 'Take Charcoal off the list');
  await expect(page.locator('.stall').getByText('Charcoal')).toHaveCount(0);
  await row(page, 'Sobolo').click();
  await row(page, 'Sugar').click();
  await linger(page);
  await page.getByRole('button', { name: /^In your basket/ }).click();
  await tap(page, 'Untick everything');
  await expect(question(page)).toContainText('what you added and ticked yourself comes off it');
  await question(page).getByRole('button', { name: 'Keep the ticks' }).click();
  await expect(basket(page).locator('.shop-row')).toHaveCount(2);
  await tap(page, 'Untick everything');
  await question(page).getByRole('button', { name: 'Untick everything' }).click();
  await expect(basket(page)).toHaveCount(0);
  await expect(stall(page, 'Kitchen basics').getByText('Sugar')).toBeVisible();
  await expect.poll(async () => { const { week } = await lists(ama); return week.rows.filter(r => r.name || r.bought).length; }).toBe(0);
});

test('nothing jumps while ticking, and a stall opens from the way round', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'Market');
  await shops(page, 'Every 2 weeks');
  const rows = page.locator('.stall .shop-row');
  await expect(rows.nth(30)).toBeVisible();
  const seen = await rows.nth(24).elementHandle(), at = () => seen.evaluate(el => el.isConnected ? Math.round(el.getBoundingClientRect().top) : NaN); // the row itself: names can start the same
  await rows.nth(24).evaluate(el => el.scrollIntoView({ block: 'center' }));
  for (const n of [18, 19, 20, 21]) await rows.nth(n).evaluate(el => el.click()); // some of these are above what is in sight
  const before = await at();
  await linger(page);
  await expect(page.locator('.stall [aria-pressed="true"]')).toHaveCount(0);
  expect(Math.abs(await at() - before)).toBeLessThanOrEqual(2);
  await stall(page, 'Starches').getByRole('button', { name: /^Starches/ }).click();
  await expect(stall(page, 'Starches').locator('.shop-row')).toHaveCount(0);
  await page.getByRole('button', { name: /^Starches, \d+ of \d+ bought$/ }).click();
  await expect(stall(page, 'Starches').locator('.shop-row').first()).toBeInViewport();
});

test('on Monday without a connection, the list for next week is the one for this week', async ({ ama, open }) => {
  await buys(ama, 'sugar');
  const page = await open(ama), { next } = await lists(ama);
  await tab(page, 'Market');
  await tap(page, 'Next week');
  await row(page, 'Sugar').click();
  await page.context().setOffline(true);
  await page.clock.setSystemTime(new Date(`${next.from}T12:00:00Z`));
  await page.clock.runFor(6000);
  await expect(page.getByText(/^This list isn't on your phone yet/)).toBeVisible();
  await tap(page, 'This week');
  await expect(page.getByText(/^For today to Sunday/)).toBeVisible();
  await says(page, `1 of ${next.rows.length} in your basket`);
});

test('what is at home stays off the list, all of it or a part', async ({ ama, open }) => {
  await ama.api('PATCH', '/v1/market', { shop_for: 'month' });
  const before = (await lists(ama)).month.rows, food = await ama.api('GET', '/v1/food'), find = id => food.foods.find(f => f.id === id);
  const once = before.filter(r => !r.weekly && find(r.id)?.bulk && r.amount > 1.5), [whole, part] = once, [a, b] = await names(ama, [whole.id, part.id]);
  const page = await open(ama), sheet = page.getByRole('dialog'), stock = id => sheet.locator(`[data-food="${id}"]`);
  await tab(page, 'Market');
  await tap(page, /^What you have at home/);
  await stock(whole.id).getByRole('button', { name: /^We have enough/ }).click();
  await expect(stock(whole.id)).toContainText('You have ');
  // Half of the other one, in the measure that comes first.
  await stock(part.id).getByRole('button', { name: /^We have some/ }).click();
  await stock(part.id).getByLabel('How much?').fill('a few');
  await stock(part.id).getByRole('button', { name: 'Save' }).click();
  await expect(stock(part.id).getByRole('alert')).toHaveText('Enter one number, for example 2 or 1.5.');
  const ml = find(part.id).bulk.unit === 'ml', half = ml ? part.amount / 2 * find(part.id).bulk.size / 1000 : Math.floor(part.amount / 2 * 4) / 4;
  await stock(part.id).getByLabel('How much?').fill(String(half));
  await stock(part.id).getByRole('button', { name: 'Save' }).click();
  await expect(stock(part.id)).toContainText('You have ');
  await tap(page, 'Close');
  await expect(page.locator('.stall').getByText(a, { exact: true })).toHaveCount(0);
  await expect(page.locator('.shop-more').filter({ hasText: 'Enough at home' })).toContainText(a.replace(/ \(.*\)$/, ''));
  await expect(page.locator('.stall .shop-row').filter({ has: page.getByText(b, { exact: true }) })).toContainText('You have ');
  const { month } = await lists(ama), left = month.rows.find(r => r.id === part.id);
  expect(left.amount).toBeLessThan(part.amount);
  expect(left.amount + left.home).toBeCloseTo(part.amount, 1);
  // Several, one straight after the other: all of them are saved.
  await tap(page, /^What you have at home/);
  const some = [];
  for (let n = 0; n < 3; n++) { const button = sheet.getByRole('button', { name: /^We have enough/ }).nth(n); some.push(await button.getAttribute('aria-label')); }
  for (const name of some) await sheet.getByRole('button', { name, exact: true }).click();
  await expect.poll(async () => (await ama.api('GET', '/v1/market')).home.length).toBe(5);
  // And back again.
  await stock(whole.id).getByRole('button', { name: /^Change how much/ }).click();
  await stock(whole.id).getByRole('button', { name: 'We have none' }).click();
  await expect(stock(whole.id)).toContainText('To buy: ');
  await tap(page, 'Close');
  await expect(page.locator('.stall').getByText(a, { exact: true })).toBeVisible();
});
