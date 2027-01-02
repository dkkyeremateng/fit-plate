// How often you cook: one pot for more days, from the fridge or the freezer.
import { randomUUID } from 'node:crypto';
import { closeAll, expect, openRow, question, says, tab, tap, test, unfold } from '../fitplate.js';

const sheet = page => page.getByRole('dialog').last();
// It is in the food settings.
async function rhythm(page) {
  await openRow(page, 'Your food settings');
  await openRow(page, 'Cooking and shopping');
  await openRow(page, 'How often you cook');
}
const meals = who => who.api('GET', '/v1/meals');
const today = page => page.evaluate(() => new Date().toLocaleDateString('en-CA'));
const later = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
const potOf = (m, date, time) => m.pots.find(p => p.uses.some(u => u.date === date && u.time_id === time));
const planned = (m, date, time) => m.weeks.flatMap(w => w.days).find(d => d.date === date).meals.find(x => x.time_id === time);
// Shows one day on the Meals page, this week or the next.
async function see(page, from, n) {
  const week = d => (new Date(d).getUTCDay() + 6) % 7, day = later(from, n);
  await tap(page, week(from) + n > 6 ? 'Next week' : 'This week');
  await page.locator('.board > button').nth(week(day)).click();
}

test('every three days: one pot, what is left of it, and swapping all of it or one meal', async ({ ama, open }) => {
  const page = await open(ama), day = await today(page), first = await meals(ama);
  expect(first.pots).toEqual([]);
  await expect(page.getByRole('heading', { name: 'Cook today' })).toHaveCount(0);
  await tab(page, 'Meals');
  await rhythm(page);
  await expect(page.getByRole('radio', { name: /^Every day/ })).toBeChecked();
  await expect(page.getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await page.getByRole('radio', { name: /^Every 3 days/ }).click();
  await expect(sheet(page).getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet(page).getByText(/^The app plans your lunches and dinners again from today/)).toBeVisible();
  await tap(page, 'Save');
  await says(page, 'Saved. Your meals follow');
  await expect(page.getByRole('button', { name: /^How often you cook/ })).toContainText('Every 3 days. Next: today');
  await closeAll(page);
  await expect(page.getByRole('dialog')).toBeHidden();
  await expect(page.getByRole('button', { name: /^How often you cook/ })).toHaveCount(0);

  // Today's pots, also on Today. They open on the recipe for the whole pot.
  const now = await meals(ama), pot = potOf(now, day, 'lunch'), food = await ama.api('GET', '/v1/food'), soup = food.meals.find(m => m.id === pot.meal_id);
  expect(pot.uses.map(u => u.from)).toEqual(['fresh', 'fridge', 'fridge']);
  expect(planned(now, day, 'breakfast').meal_id).toBe(planned(first, day, 'breakfast').meal_id);
  const card = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Cook today' }) });
  await expect(card).toContainText('Enough for 3 days');
  await tab(page, 'Today');
  await card.getByRole('button', { name: new RegExp(`^${soup.short_name.replace(/[()]/g, '.')}`) }).click();
  await expect(sheet(page).getByRole('heading', { name: 'The whole pot: 3 days' })).toBeVisible();
  await expect(sheet(page).getByRole('heading', { name: 'Keep the rest' })).toBeVisible();
  await expect(sheet(page).getByRole('heading', { name: 'Warm it up' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  // Tomorrow it comes from the fridge.
  await tab(page, 'Meals');
  await see(page, day, 1);
  const lunch = page.locator('.mrow').filter({ hasText: 'Lunch' });
  await expect(lunch).toContainText('from the fridge');
  await lunch.locator('.mrow-main').click();
  await expect(sheet(page).getByText(/kcal on your plate, from the fridge/)).toBeVisible();
  await tap(page, 'Cook');
  await expect(sheet(page).getByText(/^You cook this today\. Take out only what you eat now/)).toBeVisible();
  await page.keyboard.press('Escape');

  // A swap changes the pot, unless they want only this one changed.
  await tap(page, 'Swap lunch');
  await expect(sheet(page).getByRole('button', { name: 'All 3 from this pot' })).toHaveAttribute('aria-pressed', 'true');
  await sheet(page).getByLabel('Find a meal or a food').fill('goat light');
  await sheet(page).locator('.pick-list button').first().click();
  await says(page, 'Meals changed');
  let m = await meals(ama);
  expect([0, 1, 2].map(n => planned(m, later(day, n), 'lunch').meal_id)).toEqual(Array(3).fill('goat_light_soup'));
  expect(potOf(m, day, 'lunch').uses).toHaveLength(3);
  await tap(page, 'Swap lunch');
  await tap(page, 'Only this meal');
  await sheet(page).getByLabel('Find a meal or a food').fill('tilapia');
  await sheet(page).locator('.pick-list button').first().click();
  await expect(page.getByRole('dialog')).toBeHidden();
  m = await meals(ama);
  expect([0, 1, 2].map(n => planned(m, later(day, n), 'lunch').meal_id)).toEqual(['goat_light_soup', planned(m, later(day, 1), 'lunch').meal_id, 'goat_light_soup']);
  expect(potOf(m, day, 'lunch').uses).toHaveLength(2);
  await expect(lunch).not.toContainText('from the fridge');

  // The market list has the meat for all of it on the day it is cooked.
  const goat = (await ama.api('GET', '/v1/market')).lists.find(l => l.id === 'week').rows.find(r => r.id === 'goat');
  expect(goat.amount).toBeGreaterThanOrEqual(400);

  // Back to every day.
  await rhythm(page);
  await page.getByRole('radio', { name: /^Every day/ }).click();
  await tap(page, 'Save');
  await says(page, 'You cook every day again');
  expect((await meals(ama)).pots).toEqual([]);
});

test('once a week needs a freezer, and says what to take out of it', async ({ ama, open }) => {
  const page = await open(ama), day = await today(page);
  await tab(page, 'Meals');
  await rhythm(page);
  await page.getByRole('radio', { name: /^Once a week/ }).click();
  await expect(page.getByRole('button', { name: 'Turn on the freezer first' })).toBeDisabled();
  await page.getByRole('dialog').last().getByRole('switch', { name: /^We have a freezer/ }).click();
  await tap(page, 'Save');
  await closeAll(page);
  await expect(page.getByRole('dialog')).toBeHidden();
  const m = await meals(ama);
  expect(m.kitchen.cooking).toEqual({ every: 7, from: day, next: day, has_freezer: true });
  expect(new Set(m.pots.filter(p => p.cook_on === day).map(p => p.meal_id)).size).toBe(4);
  expect(m.pots.filter(p => p.cook_on === day).flatMap(p => p.uses).filter(u => u.from === 'freezer').every(u => u.date > later(day, 2))).toBe(true);
  await expect(page.locator('.cook-row')).toHaveCount(4);
  await see(page, day, 2);
  await expect(page.getByText(/^In the evening: move .+ from the freezer to the fridge, for the next day\.$/)).toBeVisible();
  await see(page, day, 3);
  await expect(page.locator('.mrow').filter({ hasText: 'Dinner' })).toContainText('from the freezer');

  // Without the freezer it can't go on like that.
  await tab(page, 'Market');
  await tap(page, 'Cooking and shopping');
  const freezer = page.getByRole('switch', { name: /^We have a freezer/ });
  await freezer.click();
  await question(page).getByRole('button', { name: 'Keep the freezer' }).click();
  expect((await meals(ama)).kitchen.cooking.every).toBe(7);
  await freezer.click();
  await question(page).getByRole('button', { name: 'Change it' }).click();
  await expect(freezer).not.toBeChecked();
  await expect(page.getByRole('button', { name: /^How often you cook/ })).toContainText('Every 3 days');
});

test('in a shared kitchen the cooking days are for both, with a pot for two', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
  await ama.api('PUT', '/v1/kitchen/ask');
  await kofi.api('POST', '/v1/kitchen/join');
  await kofi.api('PUT', '/v1/kitchen/cooking', { every: 2 });
  const page = await open(ama);
  const card = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Cook today' }) });
  await expect(card).toContainText('2 days for both of you');
  await card.locator('.cook-row').first().click();
  await expect(sheet(page).getByRole('heading', { name: 'The whole pot: 2 days for both of you' })).toBeVisible();
  await page.keyboard.press('Escape');
  await tab(page, 'Meals');
  await rhythm(page);
  await expect(sheet(page).getByText(/for you and Kofi both\.$/)).toBeVisible();
  await expect(page.getByRole('radio', { name: /^Every 2 days/ })).toBeChecked();
});

test('a meal of your own can be cooked ahead', async ({ ama, open }) => {
  const id = randomUUID(), stew = { name: "Auntie's okro stew", suits: 'main', serves: 4, side: 'banku', steps: ['Cook it.'], minutes: 40, planned: false, foods: [{ food: 'okro', amount: 2 }] };
  await ama.api('PUT', `/v1/kitchen/meals/${id}`, stew);
  await ama.api('PUT', '/v1/kitchen/cooking', { every: 3 });
  const page = await open(ama), day = await today(page), put = async () => (await ama.api('PUT', `/v1/meals/plan/${day}/dinner`, { meal_id: id, whole_pot: true })).pots.filter(p => p.meal_id === id);
  await tab(page, 'Meals');
  await tap(page, 'Your own meals and foods');
  await sheet(page).getByRole('button', { name: /^Auntie/ }).click();
  await tap(page, 'Change this meal');
  await unfold(page, 'Can you cook it ahead?');
  const ahead = sheet(page).getByRole('group', { name: 'Can you cook it ahead' });
  await expect(ahead.getByRole('button', { name: 'No', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await ahead.getByRole('button', { name: 'For 3 days' }).click();
  await tap(page, 'Save changes');
  await says(page, 'Meal saved');
  expect((await meals(ama)).own.meals[0].typed.ahead).toBe(3);
  expect((await put())[0].uses).toHaveLength(3);
});
