// Meals and foods people add themselves: only their kitchen sees them, and what nobody knows is never made up.
import { randomUUID } from 'node:crypto';
import { back, expect, question, says, tab, tap, test } from '../fitplate.js';

const sheet = page => page.getByRole('dialog').last();
const meals = who => who.api('GET', '/v1/meals');
const DOT = { name: 'stew.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAE0lEQVR4nGO4eUkBK2KglwTU0gBlWCQBhzQyOQAAAABJRU5ErkJggg==', 'base64') };
const openOwn = async page => { await tab(page, 'Meals'); await tap(page, 'Your own meals and foods'); };
const stew = { name: "Auntie's okro stew", suits: 'main', serves: 4, side: 'banku', steps: ['Cut the okro.', 'Cook it all together.'], minutes: 40, planned: true, foods: [{ food: 'okro', amount: 2 }, { food: 'tomatoes', amount: 4 }, { food: 'palm_oil', amount: 4 }, { food: 'smoked_mackerel', amount: 2 }] };
const paste = { name: 'Abemudro', category: 'Dry Goods & Oils', count: 'tbsp', has: [], keep: { place: 'cupboard', days: 28 } }; // nobody knows its values
async function put(page, food, amount) {
  await sheet(page).getByLabel('Add a food').fill(food);
  await sheet(page).getByRole('button', { name: food, exact: true }).click();
  await expect(sheet(page).getByLabel(new RegExp(`^How much ${food}`, 'i'))).toBeFocused();
  await page.keyboard.type(String(amount));
}

test('a meal of your own: what is missing, a new food on the way, a photo, and choosing it', async ({ ama, open }) => {
  const page = await open(ama);
  await openOwn(page);
  await expect(sheet(page).getByText(/Only you can see it, unless you ask to add it for everyone\./)).toBeVisible();
  await tap(page, 'Add a meal');
  await tap(page, 'Save this meal');
  await expect(sheet(page).getByRole('alert')).toHaveText('Give the meal a name of 2 to 50 letters.');
  await expect(sheet(page).getByLabel('What do you call it?')).toBeFocused();
  await page.keyboard.type("Auntie's garden egg stew");
  await put(page, 'Onions', 2);
  await sheet(page).getByLabel('Add a food').fill('Okro');
  await page.keyboard.press('Enter');
  await tap(page, 'Save this meal');
  await expect(sheet(page).getByRole('alert')).toHaveText('Say how much okro goes in.');
  await page.keyboard.type('2');
  // A food the app doesn't have. It goes back to the meal by itself.
  await sheet(page).getByLabel('Add a food').fill('smoked catfish');
  await tap(page, 'Add "smoked catfish" as a new food');
  await expect(sheet(page).getByLabel('What is it called?')).toHaveValue('Smoked catfish');
  await sheet(page).getByLabel('Where does it go on your list?').selectOption('Proteins');
  await sheet(page).getByLabel('Which food is it most like?').selectOption('smoked_mackerel');
  await expect(sheet(page).getByRole('button', { name: 'Fish', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await tap(page, 'Save this food');
  await expect(sheet(page).getByRole('alert')).toContainText('Say about how many grams one weighs');
  await page.keyboard.type('200');
  await tap(page, 'Save this food');
  await expect(sheet(page).getByLabel('How much smoked catfish')).toBeFocused();
  await page.keyboard.type('1');
  await expect(sheet(page).getByText(/One share of the pot has about \d+ kcal and \d+ g of protein/)).toBeVisible();
  await sheet(page).getByLabel('On the side').selectOption('banku');
  await expect(sheet(page).getByText(/, before the banku\./)).toBeVisible();
  await sheet(page).getByLabel('Steps').fill('1. Cut everything.\n\n2) Fry it slowly.\nFry it slowly.');
  await sheet(page).getByLabel('Minutes to make').fill('35');
  await sheet(page).locator('input[type="file"]').setInputFiles(DOT);
  await expect(sheet(page).getByText('Only you can see your photo.')).toBeVisible();
  await tap(page, 'Save this meal');
  await says(page, 'Meal added');
  await expect(sheet(page).getByRole('button', { name: /^Auntie's garden egg stew/ })).toBeVisible();
  const { own, sizes } = await meals(ama), [{ meal, typed, photo }] = own.meals;
  expect(typed).toMatchObject({ suits: 'main', serves: 2, side: 'banku', steps: ['Cut everything.', 'Fry it slowly.', 'Fry it slowly.'], minutes: 35, planned: true });
  expect(photo).toBeTruthy();
  expect(sizes[meal.id].plates.main.kcal).toBeGreaterThan(100);
  await tap(page, 'Done');
  // It is with the other meals, with its photo and its recipe.
  await page.locator('.library').getByRole('button', { name: /^Auntie's garden egg stew/ }).click();
  await expect.poll(() => page.locator('.meal-top .photo img').evaluate(el => el.naturalWidth)).toBeGreaterThan(0);
  await sheet(page).getByRole('button', { name: 'Cook', exact: true }).click();
  await expect(sheet(page).locator('ol li')).toHaveCount(3);
  await expect(sheet(page).getByText('Smoked catfish')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Swap dinner', exact: true }).click();
  await sheet(page).getByRole('button', { name: /^Auntie's garden egg stew/ }).click();
  await says(page, 'Meal changed');
  await expect(page.locator('.mrow').filter({ hasText: 'Dinner' })).toContainText("Auntie's garden egg stew");
});

test('a copy of one of our meals, and leaving without saving', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'Meals');
  await page.locator('.library').getByLabel('Find a meal or a food').fill('jollof');
  await page.locator('.library .meal-card').first().click();
  await tap(page, 'Copy it and make it yours');
  const name = sheet(page).getByLabel('What do you call it?');
  await expect(name).toHaveValue(/, my way$/);
  await expect(sheet(page).getByLabel(/^How much rice/i)).toBeVisible(); // it cooks in the pot
  await back(page); // nothing was changed, so nothing is asked
  await expect(name).toBeHidden();
  await tap(page, 'Copy it and make it yours');
  await name.fill('Jollof for Sundays');
  await back(page);
  await expect(question(page)).toContainText('Leave without saving?');
  await tap(page, 'Keep editing');
  await expect(name).toHaveValue('Jollof for Sundays');
  await tap(page, 'Save this meal');
  await expect(sheet(page).getByRole('heading', { name: 'Jollof for Sundays' })).toBeVisible();
  await tap(page, 'Change this meal');
  await sheet(page).getByLabel('Minutes to make').fill('55');
  await tap(page, 'Save changes');
  await expect(sheet(page).locator('.meal-top')).toContainText('55 min to make');
  await tap(page, 'Change this meal');
  await tap(page, 'Delete this meal');
  await question(page).getByRole('button', { name: 'Delete' }).click();
  await says(page, 'Meal deleted');
  await expect(page.getByRole('dialog')).toBeHidden();
  expect((await meals(ama)).own.meals).toEqual([]);
});

test('food values nobody knows are never shown as figures, and never logged', async ({ ama, open }) => {
  const food = randomUUID(), meal = randomUUID();
  await ama.api('PUT', `/v1/kitchen/foods/${food}`, paste);
  await ama.api('PUT', `/v1/kitchen/meals/${meal}`, { ...stew, foods: [...stew.foods, { food, amount: 3 }] });
  const page = await open(ama), date = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
  await tab(page, 'Meals');
  await expect(page.locator('.library').getByRole('button', { name: /^Auntie's okro stew/ })).toContainText('Food values not known, 40 min');
  await tap(page, 'Swap lunch');
  await sheet(page).getByRole('button', { name: /^Auntie's okro stew/ }).click();
  const row = page.locator('.mrow').filter({ hasText: 'Lunch' });
  await expect(row).toContainText('Calories not known, 40 min');
  await expect(page.getByText("Some food values of Auntie's okro stew aren't known, so these figures are too low.")).toBeVisible();
  await row.locator('.mrow-main').click();
  await expect(sheet(page)).toContainText("We don't know the food values of Abemudro");
  await expect(sheet(page)).not.toContainText(/\d+ kcal/);
  // The way to add them: the meal, and then the food.
  await tap(page, 'Change this meal');
  await tap(page, 'Change abemudro');
  await expect(sheet(page).getByLabel('What is it called?')).toHaveValue('Abemudro');
  await tap(page, 'Back');
  await expect(sheet(page).getByLabel('What do you call it?')).toHaveValue(stew.name);
  await tap(page, 'Cancel');
  await tap(page, 'Log it');
  await expect(sheet(page).getByRole('radio', { name: /^Auntie's okro stew/ })).toContainText('The planned meal');
  await tap(page, 'Save');
  await says(page, 'Lunch logged');
  await expect.poll(async () => (await ama.api('GET', '/v1/meals/logs')).logs.map(l => [l.date, l.meal_id, l.name, l.kcal, l.protein_g])).toEqual([[date, meal, stew.name, null, null]]);
});

test('a food of your own on the market: its keeping time, what is wrong with a packet, and deleting it', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'Market');
  await tap(page, 'How long your food lasts');
  await tap(page, 'Add a food of your own');
  await sheet(page).getByLabel('What is it called?').fill('Groundnut brittle');
  await tap(page, 'On the packet');
  await tap(page, 'Save this food');
  await expect(sheet(page).getByRole('alert')).toContainText('Type all four figures');
  for (const [label, n] of [['Calories (kcal)', 2100], ['Protein (g)', 15], ['Fat (g)', 27], ['Carbs (g)', 50]]) await sheet(page).getByLabel(label).fill(String(n));
  await sheet(page).getByLabel(/^About how many grams/).fill('40');
  await tap(page, 'Save this food');
  await expect(sheet(page).getByRole('alert')).toHaveText('Calories for 100 g are between 0 and 900.');
  await expect(sheet(page).getByLabel('Calories (kcal)')).toBeFocused();
  await sheet(page).getByLabel('Calories (kcal)').fill('900');
  await tap(page, 'Save this food');
  await expect(sheet(page).getByRole('alert')).toContainText('in kcal, not kJ');
  await sheet(page).getByLabel('Calories (kcal)').fill('505');
  await sheet(page).getByRole('button', { name: 'Groundnuts', exact: true }).click();
  await tap(page, 'Save this food');
  await says(page, 'Food added');
  await sheet(page).getByRole('button', { name: /^Groundnut brittle/ }).click();
  await tap(page, 'Change this food');
  await expect(sheet(page).getByLabel('Protein (g)')).toHaveValue('15');
  await sheet(page).getByLabel('How long does it last there?').selectOption('14');
  await tap(page, 'Save changes');
  await expect(sheet(page).getByRole('button', { name: '2 weeks', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await tap(page, 'Change this food');
  await tap(page, 'Delete this food');
  await question(page).getByRole('button', { name: 'Delete' }).click();
  await says(page, 'Food deleted');
  await expect(sheet(page).getByRole('heading', { name: 'How long food lasts' })).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: /^Groundnut brittle/ })).toHaveCount(0);
  expect((await meals(ama)).own.foods).toEqual([]);
});

test('with a health condition the pages for your own food show no figures', async ({ ama, open }) => {
  await ama.api('PATCH', '/v1/meals/settings', { health_condition: true });
  await ama.api('PUT', `/v1/kitchen/meals/${randomUUID()}`, stew);
  const page = await open(ama), figures = /\d+ (kcal|g of protein|g protein)/;
  await openOwn(page);
  await expect(sheet(page)).not.toContainText(figures);
  await sheet(page).getByRole('button', { name: /^Auntie's okro stew/ }).click();
  await expect(sheet(page).getByLabel('Minutes to make')).toHaveValue('40');
  await expect(sheet(page)).not.toContainText(figures);
  await tap(page, 'Back');
  await tap(page, 'Add a food');
  await expect(sheet(page).getByRole('button', { name: 'On the packet' })).toHaveCount(0);
});

test('two kitchens: a partner sees the name of a planned meal, and nothing more of it', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
  const meal = randomUUID();
  await kofi.api('PUT', '/v1/partner/sharing', { workouts: true, weight: false, log_for_me: true, meals: true });
  await kofi.api('PUT', `/v1/kitchen/meals/${meal}`, { ...stew, planned: false });
  const page = await open(ama), date = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
  await kofi.api('GET', '/v1/meals');
  await kofi.api('PUT', `/v1/meals/plan/${date}/lunch`, { meal_id: meal });
  await page.reload();
  await tab(page, 'Meals');
  await tap(page, "Kofi's meals");
  const theirs = page.locator('.their-day').first().locator('li').filter({ hasText: stew.name });
  await expect(theirs).toContainText('Their own meal');
  await expect(theirs.getByRole('button')).toHaveCount(0);
  await tap(page, 'Your meals');
  await expect(page.locator('.library').getByRole('button', { name: /^Auntie's okro stew/ })).toHaveCount(0);
  // One kitchen: both have it.
  await ama.api('PUT', '/v1/kitchen/ask');
  await kofi.api('POST', '/v1/kitchen/join');
  await page.reload();
  await openOwn(page);
  await expect(sheet(page).getByText(/Only you and Kofi can see it, unless you ask to add it for everyone\./)).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: /^Auntie's okro stew/ })).toBeVisible();
});

test('without a connection your own meal is still there, and saving says why it cannot', async ({ ama, open }) => {
  await ama.api('PUT', `/v1/kitchen/meals/${randomUUID()}`, stew);
  const page = await open(ama);
  await openOwn(page);
  await page.context().setOffline(true);
  await sheet(page).getByRole('button', { name: /^Auntie's okro stew/ }).click();
  await sheet(page).getByLabel('Minutes to make').fill('50');
  await tap(page, 'Save changes');
  await expect(sheet(page).getByRole('alert')).toHaveText('No connection. Try again when you are online.');
  await page.context().setOffline(false);
  await tap(page, 'Save changes');
  await says(page, 'Meal saved');
});
