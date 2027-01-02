// Eating out: every week or once, what it counts as, and what the rest of the kitchen does.
import { account, closeAll, expect, openRow, says, tab, tap, test } from '../fitplate.js';

const target = async who => {
  await who.api('PATCH', '/v1/meals/settings', { health_condition: false });
  await who.api('PUT', '/v1/meals/calories', { sex: 'female', birth_year: 1994, height_cm: 165, weight_kg: 70, activity: 'light', weight_goal: 'hold' });
};
const meals = who => who.api('GET', '/v1/meals');
const at = (m, day, time) => m.weeks.flatMap(w => w.days).find(d => d.date === day).meals.find(x => x.time_id === time);
const less = m => m.weeks.flatMap(w => w.days).reduce((sum, d) => sum + d.less_kcal, 0);
const dinner = page => page.locator('.mrow').filter({ hasText: 'Dinner' });

test('eating out once, and home after all', async ({ ama, open }) => {
  await target(ama);
  const { today } = await meals(ama), page = await open(ama);
  await tab(page, 'Meals');
  await dinner(page).getByRole('button', { name: 'Swap dinner' }).click();
  await tap(page, "I'm eating out");
  const sheet = page.getByRole('dialog', { name: 'Eating out' });
  await expect(sheet.getByRole('button', { name: /^Dinner/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet.getByRole('button', { name: /^Lunch/ })).toHaveAttribute('aria-pressed', 'false');
  await expect(sheet).toContainText('A main meal counts as about 1400 kcal until you log yours.');
  await expect(sheet).toContainText('No day gives up more than a tenth, and none goes below 1200 kcal for it.');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await says(page, "You're eating out today");
  await expect(dinner(page)).toContainText('Eating out');
  await expect(dinner(page)).toContainText('Counts as about 1400 kcal');
  await expect(page.locator('.day-total')).toContainText(/With dinner out at about 1400 kcal, the day comes to \d+ kcal/);
  await expect(page.locator('.day-total')).not.toContainText('lighter meal');
  const now = await meals(ama);
  expect(at(now, today, 'dinner')).toMatchObject({ meal_id: null, plate: null, out: { kcal: 1400, known: false } });
  expect(less(now)).toBeGreaterThan(100);

  // Its own page, and Today.
  await dinner(page).locator('.mrow-main').click();
  const block = page.getByRole('dialog', { name: 'Dinner' });
  await expect(block).toContainText('Nothing is planned or bought for you here.');
  await closeAll(page);
  await page.getByRole('button', { name: 'Today', exact: true }).click();
  await expect(page.locator('.day-line')).toContainText('Eating out');

  await tab(page, 'Meals');
  await dinner(page).getByRole('button', { name: 'Change dinner' }).click();
  await sheet.getByRole('button', { name: /^Dinner/ }).click();
  await sheet.getByRole('button', { name: "I'm home after all" }).click();
  await says(page, "You're home today");
  await expect(dinner(page)).not.toContainText('Eating out');
  const home = await meals(ama);
  expect(at(home, today, 'dinner').meal_id).toBeTruthy();
  expect(less(home)).toBe(0);
});

test('the meals you eat out every week', async ({ ama, open }) => {
  const page = await open(ama), usual = async () => (await meals(ama)).settings.usual_out;
  await account(page);
  await openRow(page, 'Your food');
  await expect(page.getByRole('button', { name: /^Eating out/ })).toContainText('No usual days');
  await openRow(page, 'Eating out');
  const row = name => page.getByRole('group', { name, exact: true });
  await row('Dinner').getByRole('button', { name: 'Saturday' }).click();
  await row('Whole day').getByRole('button', { name: 'Sunday' }).click();
  await expect.poll(usual).toEqual([{ time_id: 'breakfast', days: [7] }, { time_id: 'lunch', days: [7] }, { time_id: 'dinner', days: [6, 7] }]);
  await expect(row('Lunch').getByRole('button', { name: 'Sunday' })).toHaveAttribute('aria-pressed', 'true');
  await row('Lunch').getByRole('button', { name: 'Sunday' }).click();
  await expect(row('Whole day').getByRole('button', { name: 'Sunday' })).toHaveAttribute('aria-pressed', 'false');
  await row('Breakfast').getByRole('button', { name: 'Sunday' }).click();
  await expect.poll(usual).toEqual([{ time_id: 'dinner', days: [6, 7] }]);
  await page.getByRole('button', { name: 'Done' }).last().click();
  await expect(page.getByRole('button', { name: /^Eating out/ })).toContainText('Saturday dinner and Sunday dinner');
  await closeAll(page);
  await tab(page, 'Meals');
  await expect(page.getByRole('button', { name: /^Saturday: .*eating out/ })).toBeVisible();
});

test('saying so while logging', async ({ ama, open }) => {
  await target(ama);
  const { today } = await meals(ama), page = await open(ama);
  await tab(page, 'Meals');
  await dinner(page).getByRole('button', { name: 'Log dinner' }).click();
  const sheet = page.getByRole('dialog', { name: 'Dinner' });
  await sheet.getByRole('radio', { name: /^Something else/ }).click();
  await sheet.getByLabel('What was it?').fill('Jollof at a wedding');
  await sheet.getByLabel('Calories, if you know them').fill('1900');
  await sheet.getByRole('switch', { name: /^I ate this out/ }).click();
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(async () => at(await meals(ama), today, 'dinner').out).toEqual({ kcal: 1900, known: true });
  await expect(page.locator('.day-total')).toContainText(/With dinner out at 1900 kcal/);
  await dinner(page).getByRole('button', { name: 'Edit your dinner log' }).click();
  await expect(sheet.getByRole('switch', { name: /^I ate this out/ })).toHaveAttribute('aria-checked', 'true');
  await sheet.getByRole('switch', { name: /^I ate this out/ }).click();
  await sheet.getByRole('button', { name: 'Save changes' }).click();
  await expect.poll(async () => at(await meals(ama), today, 'dinner').out).toBeNull();
});

test('one of two eats out', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
  await ama.api('PUT', '/v1/kitchen/ask');
  await kofi.api('POST', '/v1/kitchen/join');
  const { today } = await meals(ama), page = await open(ama);
  await tab(page, 'Meals');
  await dinner(page).getByRole('button', { name: 'Swap dinner' }).click();
  await tap(page, "I'm eating out");
  const sheet = page.getByRole('dialog', { name: 'Eating out' });
  await expect(sheet).toContainText("Kofi's meal stays, and the market list buys for one.");
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect(dinner(page)).toContainText('Kofi has ');
  const his = at(await meals(kofi), today, 'dinner');
  expect(his).toMatchObject({ out: null, partner_out: true, partner_plate: null });
  expect(his.plate).toBeTruthy();
  await dinner(page).locator('.mrow-main').click();
  await tap(page, 'See that meal');
  await expect(page.getByRole('dialog', { name: 'Dinner' })).toContainText('dinner for Kofi');
  await expect(page.getByRole('dialog', { name: 'Dinner' }).getByRole('button', { name: 'Log it' })).toHaveCount(0);
  await tap(page, 'Back to your meal out');
  await expect(page.getByRole('dialog', { name: 'Dinner' })).toContainText('Nothing is planned or bought for you here.');
  await closeAll(page);
  await dinner(page).getByRole('button', { name: 'Change dinner' }).click();
  await sheet.getByRole('button', { name: 'Both of us' }).click();
  await expect(sheet).toContainText('This changes the day for Kofi too.');
  await sheet.getByRole('button', { name: 'Save' }).click();
  await expect.poll(async () => at(await meals(kofi), today, 'dinner').out).toBeTruthy();
});

test('food that was bought for it already', async ({ ama, open }) => {
  const { today } = await meals(ama), id = at(await meals(ama), today, 'dinner').meal_id;
  const [market, library] = [await ama.api('GET', '/v1/market'), await ama.api('GET', '/v1/food')];
  const foods = library.meals.find(m => m.id === id).ingredients.map(i => i.food), list = market.lists.find(l => l.id === 'week');
  const row = list.rows.find(r => foods.includes(r.id) && !library.foods.find(f => f.id === r.id).spoon);
  await ama.api('POST', '/v1/market/ticks', { ticks: [{ list: row.list, id: row.id, bought: row.amount, on: today }] });
  const page = await open(ama), sheet = page.getByRole('dialog', { name: 'Eating out' });
  await tab(page, 'Meals');
  await dinner(page).getByRole('button', { name: 'Swap dinner' }).click();
  await tap(page, "I'm eating out");
  await expect(sheet).toContainText('You may have bought food for this already.');
  await sheet.getByRole('button', { name: /^Dinner/ }).click();
  await expect(sheet).not.toContainText('You may have bought food');
});
