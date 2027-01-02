// Meals and foods people add themselves: only their kitchen sees them, and what nobody knows is never made up.
import { randomUUID } from 'node:crypto';
import { allMeals, back, choose, closeAll, expect, question, says, tab, tap, test, unfold } from '../fitplate.js';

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
  await tap(page, /^Type it in/);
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
  // Its own page, to log it or to put it in the week.
  await expect(sheet(page).getByRole('heading', { name: /^Auntie's garden egg stew/ })).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: 'Log it' })).toBeVisible();
  await tap(page, 'Back');
  await expect(sheet(page).getByRole('button', { name: /^Auntie's garden egg stew/ })).toBeVisible();
  const { own, sizes } = await meals(ama), [{ meal, typed, photo }] = own.meals;
  expect(typed).toMatchObject({ suits: 'main', serves: 2, side: 'banku', steps: ['Cut everything.', 'Fry it slowly.', 'Fry it slowly.'], minutes: 35, planned: true });
  expect(photo).toBeTruthy();
  expect(sizes[meal.id].plates.main.kcal).toBeGreaterThan(100);
  await tap(page, 'Done');
  // It is with the other meals, with its photo and its recipe.
  await allMeals(page);
  await page.locator('.library').getByRole('button', { name: /^Auntie's garden egg stew/ }).click();
  await expect.poll(() => page.locator('.meal-top .photo img').evaluate(el => el.naturalWidth)).toBeGreaterThan(0);
  await sheet(page).getByRole('button', { name: 'Cook', exact: true }).click();
  await expect(sheet(page).locator('ol li')).toHaveCount(3);
  await expect(sheet(page).getByText('Smoked catfish')).toBeVisible();
  await closeAll(page);
  await page.getByRole('button', { name: 'Swap dinner', exact: true }).click();
  await sheet(page).getByRole('button', { name: /^Auntie's garden egg stew/ }).click();
  await says(page, 'Meal changed');
  await expect(page.locator('.mrow').filter({ hasText: 'Dinner' })).toContainText("Auntie's garden egg stew");
});

test('other ingredients for one of our meals, and leaving without saving', async ({ ama, open }) => {
  const page = await open(ama);
  await tab(page, 'Meals');
  await allMeals(page);
  await page.locator('.library').getByLabel('Find a meal or a food').fill('jollof');
  await page.locator('.library .meal-card').first().click();
  await tap(page, 'Change the ingredients');
  const name = sheet(page).getByLabel('What do you call it?');
  await expect(name).toHaveValue(/, my way$/);
  await expect(sheet(page).getByLabel(/^How much rice/i)).toBeVisible(); // it cooks in the pot
  await expect(sheet(page).getByLabel('Minutes to make')).toBeHidden(); // a short page
  await back(page); // nothing was changed, so nothing is asked
  await expect(name).toBeHidden();
  await tap(page, 'Change the ingredients');
  await name.fill('Jollof for Sundays');
  await back(page);
  await expect(question(page)).toContainText('Leave without saving?');
  await tap(page, 'Keep editing');
  await expect(name).toHaveValue('Jollof for Sundays');
  await tap(page, 'Change the steps and more');
  await expect(sheet(page).getByLabel('Steps')).toBeFocused();
  await sheet(page).getByLabel('Minutes to make').fill('');
  await tap(page, 'Save this meal');
  await expect(sheet(page).getByRole('alert')).toHaveText('Say how many minutes it takes to make.');
  await sheet(page).getByLabel('Minutes to make').fill('50');
  await tap(page, 'Save this meal');
  await expect(sheet(page).getByRole('heading', { name: 'Jollof for Sundays' })).toBeVisible();
  await tap(page, 'Change this meal');
  await sheet(page).getByLabel('Minutes to make').fill('55');
  await tap(page, 'Save changes');
  await expect(sheet(page).locator('.meal-top')).toContainText('55 min to make');
  await tap(page, 'Change this meal');
  await tap(page, 'Delete this meal');
  await expect(question(page)).toContainText('and the app goes back to Jollof');
  await question(page).getByRole('button', { name: 'Delete' }).click();
  await says(page, 'Meal deleted');
  await expect(page.getByRole('dialog')).toHaveCount(1); // back in the list of all meals
  await closeAll(page);
  expect((await meals(ama)).own.meals).toEqual([]);
});

// The meal of one time tomorrow or later, as the app has it.
const planned = async (who, day, time) => (await meals(who)).weeks.flatMap(w => w.days).find(d => d.date === day).meals.find(m => m.time_id === time).meal_id;
const KONTOMIRE = 'kontomire_agushi';
async function kontomireTonight(ama, open) {
  const page = await open(ama), day = await page.evaluate(() => new Date().toLocaleDateString('en-CA')), last = (await meals(ama)).weeks[1].days[6].date;
  for (const on of [day, last]) await ama.api('PUT', `/v1/meals/plan/${on}/dinner`, { meal_id: KONTOMIRE });
  await page.reload();
  await tab(page, 'Meals');
  await page.locator('.mrow').filter({ hasText: 'Dinner' }).locator('.mrow-main').click();
  return { page, day, last };
}

test('your version of a planned meal takes its place, until you delete it', async ({ ama, open }) => {
  const { page, day, last } = await kontomireTonight(ama, open);
  await tap(page, 'Change the ingredients');
  await expect(sheet(page).getByText('You start from Kontomire & Agushi. The amounts are for a pot that feeds 2 people.')).toBeVisible();
  await tap(page, 'Take out eggs');
  await sheet(page).getByLabel('Add a food').fill('shrimp');
  await page.keyboard.press('Enter');
  await sheet(page).getByLabel(/^How much .*shrimps/i).fill('1');
  await expect(sheet(page).getByText(/One share of the pot has about \d+ kcal and \d+ g of protein, before the plantain\. It was \d+ kcal and \d+ g\./)).toBeVisible();
  await expect(sheet(page).getByRole('radio', { name: /^This one from now on/ })).toHaveAttribute('aria-checked', 'true');
  await tap(page, 'Save this meal');
  await says(page, 'Saved. It takes the place of Kontomire & Agushi');
  // The day it was opened from has it, and so has every other day that had the old one.
  await expect(sheet(page).locator('.meal-top')).toContainText('Kontomire & Agushi, my way');
  const { own: { meals: [{ meal, typed }] } } = await meals(ama);
  expect(typed).toMatchObject({ from: KONTOMIRE, instead: true });
  expect(typed.foods.map(f => f.food)).toContain('shrimps');
  expect(typed.foods.map(f => f.food)).not.toContain('eggs');
  expect([await planned(ama, day, 'dinner'), await planned(ama, last, 'dinner')]).toEqual([meal.id, meal.id]);
  // Changing it once more is as short, and changes the same meal.
  await tap(page, 'Change the ingredients');
  await sheet(page).getByLabel('How much onions').fill('3');
  await tap(page, 'Save changes');
  await says(page, 'Meal saved');
  expect((await meals(ama)).own.meals).toHaveLength(1);
  await page.keyboard.press('Escape');
  // The old one says so.
  await allMeals(page);
  await page.locator('.library').getByRole('button', { name: /^Kontomire & Agushi Stew/ }).click();
  await expect(sheet(page).getByText('The app plans Kontomire & Agushi, my way instead of this one.')).toBeVisible();
  await closeAll(page);
  await tap(page, 'Your own meals and foods');
  const row = sheet(page).getByRole('button', { name: /^Kontomire & Agushi, my way/ });
  await expect(row).toContainText('In place of Kontomire & Agushi');
  await row.click();
  await tap(page, 'Change this meal');
  await tap(page, 'Delete this meal');
  await question(page).getByRole('button', { name: 'Delete' }).click();
  await says(page, 'Meal deleted');
  expect([await planned(ama, day, 'dinner'), await planned(ama, last, 'dinner')]).toEqual([KONTOMIRE, KONTOMIRE]);
});

test('keeping both puts your version only on the day you opened', async ({ ama, open }) => {
  const { page, day, last } = await kontomireTonight(ama, open);
  await tap(page, 'Change the ingredients');
  await sheet(page).getByLabel('How much onions').fill('4');
  await sheet(page).getByRole('radio', { name: /^Keep both/ }).click();
  await expect(sheet(page).getByText('The app can plan either one. Today gets this one.')).toBeVisible();
  await tap(page, 'Save this meal');
  await says(page, 'Meal added');
  await expect(sheet(page).locator('.meal-top')).toContainText('Kontomire & Agushi, my way');
  const { own: { meals: [{ meal, typed }] } } = await meals(ama);
  expect(typed.instead).toBeUndefined();
  expect([await planned(ama, day, 'dinner'), await planned(ama, last, 'dinner')]).toEqual([meal.id, KONTOMIRE]);
});

test('a dinner you logged already stays', async ({ ama, open }) => {
  const { page, day, last } = await kontomireTonight(ama, open);
  await ama.api('PUT', `/v1/meals/logs/${randomUUID()}`, { date: day, time_id: 'dinner', time_name: 'Dinner', planned: true, meal_id: KONTOMIRE, name: 'Kontomire', amount: 'all', kcal: 500, protein_g: 30, carbs_g: 40 });
  await tap(page, 'Change the ingredients');
  await tap(page, 'Save this meal');
  await says(page, 'Saved. What you ate or cooked already stays');
  const { own: { meals: [{ meal }] } } = await meals(ama);
  expect([await planned(ama, day, 'dinner'), await planned(ama, last, 'dinner')]).toEqual([KONTOMIRE, meal.id]);
});

test('a new meal can start from another one', async ({ ama, open }) => {
  const page = await open(ama);
  await openOwn(page);
  await tap(page, 'Add a meal');
  await tap(page, /^Change one of our meals/);
  await sheet(page).getByLabel('Find a meal or a food').fill('agushi');
  await sheet(page).getByRole('button', { name: /^Kontomire & Agushi Stew/ }).click();
  await expect(sheet(page).getByRole('radio', { name: /^Keep both/ })).toHaveAttribute('aria-checked', 'true');
  await sheet(page).getByLabel('What do you call it?').fill('Kontomire with yam');
  await sheet(page).getByLabel('On the side').selectOption('yam');
  await tap(page, 'Back');
  await tap(page, 'Keep editing');
  await tap(page, 'Save this meal');
  await says(page, 'Meal added');
  await tap(page, 'Back');
  // Back on the list, and a copy of a copy gets a name of its own.
  await expect(sheet(page).getByRole('button', { name: /^Kontomire with yam/ })).toBeVisible();
  await tap(page, 'Add a meal');
  await tap(page, /^Change one of our meals/);
  await sheet(page).getByLabel('Find a meal or a food').fill('with yam');
  await sheet(page).getByRole('button', { name: /^Kontomire with yam/ }).click();
  await expect(sheet(page).getByLabel('What do you call it?')).toHaveValue('Kontomire with yam, my way');
  await tap(page, 'Save this meal');
  await says(page, 'Meal added');
  await expect.poll(async () => (await meals(ama)).own.meals.length).toBe(2); // the message may still be the first one's
  const { own } = await meals(ama), [first, second] = own.meals;
  expect(first.typed).toMatchObject({ name: 'Kontomire with yam', side: 'yam', from: KONTOMIRE });
  expect(second.typed).toMatchObject({ side: 'yam', from: first.meal.id, look: first.typed.look });
  await tap(page, 'Back');
  await tap(page, 'Done');
  // On the way to a planned day it lands there.
  await tap(page, 'Swap lunch');
  await tap(page, 'Add your own meal');
  await tap(page, /^Change one of our meals/);
  await sheet(page).getByLabel('Find a meal or a food').fill('agushi');
  await sheet(page).getByRole('button', { name: /^Kontomire & Agushi Stew/ }).click();
  await tap(page, 'Save this meal');
  await says(page, 'Meal changed');
  await expect(page.locator('.mrow').filter({ hasText: 'Lunch' })).toContainText('Kontomire & Agushi, my way');
});

test('food values nobody knows are never shown as figures, and never logged', async ({ ama, open }) => {
  const food = randomUUID(), meal = randomUUID();
  await ama.api('PUT', `/v1/kitchen/foods/${food}`, paste);
  await ama.api('PUT', `/v1/kitchen/meals/${meal}`, { ...stew, foods: [...stew.foods, { food, amount: 3 }] });
  const page = await open(ama), date = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
  await tab(page, 'Meals');
  await allMeals(page);
  await expect(page.locator('.library').getByRole('button', { name: /^Auntie's okro stew/ })).toContainText('Food values not known, 40 min');
  await closeAll(page);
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
  await expect(sheet(page)).not.toContainText(figures);
  await tap(page, 'Change this meal');
  await expect(sheet(page).getByLabel('Minutes to make')).toHaveValue('40');
  await expect(sheet(page)).not.toContainText(figures);
  await tap(page, 'Back');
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
  await allMeals(page);
  await expect(page.locator('.library').getByRole('button', { name: /^Okro/ }).first()).toBeVisible();
  await expect(page.locator('.library').getByRole('button', { name: /^Auntie's okro stew/ })).toHaveCount(0);
  await closeAll(page);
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
  await tap(page, 'Change this meal');
  await sheet(page).getByLabel('Minutes to make').fill('50');
  await tap(page, 'Save changes');
  await expect(sheet(page).getByRole('alert')).toHaveText('No connection. Try again when you are online.');
  await page.context().setOffline(false);
  await tap(page, 'Save changes');
  await says(page, 'Meal saved');
});

test('the plate shows a meal as it is eaten, and the recipe what goes in the pot', async ({ ama, open }) => {
  await ama.api('PUT', `/v1/kitchen/meals/${randomUUID()}`, { name: 'Plantain and chicken', suits: 'main', serves: 1, steps: ['Fry it.'], minutes: 40, planned: false, foods: [{ food: 'chicken', amount: 300 }, { food: 'plantain', amount: 2 }, { food: 'cucumber', amount: 0.5 }, { food: 'ginger', amount: 1 }, { food: 'cooking_oil', amount: 6 }] });
  const page = await open(ama), plate = sheet(page).locator('.served');
  await tab(page, 'Meals');
  await allMeals(page);
  await page.locator('.library').getByRole('button', { name: /^Plantain and chicken/ }).click();
  await expect(plate.locator('dt')).toHaveText(['Protein', 'Starch', 'Veg']);
  await expect(plate.locator('dd').first()).toContainText(/Skinless chicken\s*About \d+ g cooked, without bones/);
  await expect(plate.locator('dd')).toHaveCount(3);
  await expect(plate).toContainText('Also in it: ginger and cooking oil.');
  await tap(page, 'Cook');
  await expect(plate).toHaveCount(0);
  const raw = sheet(page).locator('.food-row');
  await expect(raw).toHaveCount(5);
  await expect(raw.filter({ hasText: 'Cooking oil' })).toContainText(/tsp|tbsp/);
  await expect(raw.first()).not.toContainText('cooked');
  // Koose is made from beans, and nobody sees the beans.
  await back(page);
  await page.locator('.library').getByRole('button', { name: /Pan-Baked Koose/ }).click();
  await tap(page, 'Plate');
  await expect(plate.locator('dd').first()).toContainText(/Koose\s*Made with .* of dry black-eyed peas/);
});

test('two people with a plate of the same meal each see how much is theirs', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
  await ama.api('PUT', '/v1/kitchen/ask');
  await kofi.api('POST', '/v1/kitchen/join');
  const page = await open(ama), date = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
  await ama.api('PUT', `/v1/meals/plan/${date}/breakfast`, { meal_id: 'hausa_koko_egg' });
  await page.reload();
  await tab(page, 'Meals');
  await page.locator('.mrow').filter({ hasText: 'Breakfast' }).locator('.mrow-main').click();
  const plate = sheet(page).locator('.served');
  await expect(plate.getByRole('heading', { name: 'On your plates' })).toBeVisible();
  await expect(plate.locator('dd').filter({ hasText: 'Eggs' })).toContainText(/Each of you: \d|You: .*Kofi: /s);
  await expect(plate.locator('dd').filter({ hasText: 'koko' })).toContainText(/Each of you: .*cup|You: .*cup.*Kofi: .*cup/s);
});

test('what is on the plate can be said in their own words', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
  await ama.api('PUT', '/v1/kitchen/ask');
  await kofi.api('POST', '/v1/kitchen/join');
  const id = randomUUID();
  await ama.api('PUT', `/v1/kitchen/meals/${id}`, { ...stew, planned: false });
  const page = await open(ama), date = await page.evaluate(() => new Date().toLocaleDateString('en-CA')), plate = sheet(page).locator('.parts');
  await ama.api('PUT', `/v1/meals/plan/${date}/lunch`, { meal_id: id });
  await page.reload();
  await tab(page, 'Meals');
  await page.locator('.mrow').filter({ hasText: 'Lunch' }).locator('.mrow-main').click();
  await tap(page, 'Say what is on the plate');
  await sheet(page).getByLabel('Starch', { exact: true }).fill('A soft ball of banku');
  await sheet(page).getByLabel('How much of the plate is starch').selectOption({ label: 'Three quarters' });
  await sheet(page).getByLabel('Veg, fruit or sauce', { exact: true }).fill('Okro stew with smoked mackerel');
  await sheet(page).getByLabel('How much of the plate is veg, fruit or sauce').selectOption({ label: 'Half' });
  await tap(page, 'Save changes');
  await expect(sheet(page).getByRole('alert')).toContainText('more than one plate');
  await sheet(page).getByLabel('How much of the plate is veg, fruit or sauce').selectOption({ label: 'A quarter' });
  await tap(page, 'Save changes');
  await expect(plate.locator('dt')).toHaveText(['Three quarters starch, both of you', 'A quarter veg, both of you']);
  await expect(plate).toContainText(/You\s*.*small balls?.*Kofi\s*.*small balls?/s);
  // What they didn't describe is still there, food by food.
  await expect(sheet(page).locator('.served')).toContainText(/Protein\s*Smoked mackerel/);
  expect((await meals(kofi)).own.meals[0].typed.plate).toEqual([{ part: 'starch', words: 'A soft ball of banku', quarters: 3 }, { part: 'veg', words: 'Okro stew with smoked mackerel', quarters: 1 }]);
});

test('every meal says which eating plans it suits, also their own, and the list can show one plan', async ({ ama, open }) => {
  const add = (name, foods) => ama.api('PUT', `/v1/kitchen/meals/${randomUUID()}`, { name, suits: 'main', serves: 2, steps: ['Fry it.'], minutes: 40, planned: false, foods });
  await add('Fried yam and chicken', [{ food: 'chicken', amount: 350 }, { food: 'yam', amount: 1 }, { food: 'cooking_oil', amount: 6 }]);
  await add('Chicken and cabbage', [{ food: 'chicken', amount: 350 }, { food: 'cabbage', amount: 0.5 }]);
  const page = await open(ama), library = page.locator('.library').filter({ visible: true }), suits = page.locator('.suits').filter({ visible: true }), meal = name => library.getByRole('button', { name });
  await tab(page, 'Meals');
  await allMeals(page);
  await meal(/^Fried yam and chicken/).click();
  await expect(suits.getByRole('listitem')).toHaveText(['Balanced', 'High protein']);
  await back(page);
  await meal(/^Charcoal Grilled Tilapia/).click();
  await expect(suits.getByRole('listitem')).toHaveText(['Balanced', 'High protein', 'Low carb, with a small portion of banku', 'Keto, with avocado instead of banku']);
  await back(page);
  const only = library.getByRole('group', { name: 'Only meals for an eating plan' });
  await only.getByRole('button', { name: 'Keto' }).click();
  await expect(meal(/^Chicken and cabbage/)).toBeVisible();
  await expect(meal(/^Fried yam and chicken/)).toHaveCount(0);
  await expect(library).toContainText(/\d+ meals\. Open one/);
  await only.getByRole('button', { name: 'All' }).click();
  await expect(meal(/^Fried yam and chicken/)).toBeVisible();
  // Not for everyone with a health condition.
  await ama.api('PATCH', '/v1/meals/settings', { health_condition: true });
  await page.reload();
  await tab(page, 'Meals');
  await allMeals(page);
  await expect(only.getByRole('button')).toHaveText(['All', 'Vegetarian']);
  await meal(/^Chicken and cabbage/).click();
  await expect(suits.getByRole('listitem')).toHaveText(['Balanced']);
});

test('something bought ready: a name and a label, one of it in the day and on the market list, and nothing to cook', async ({ ama, open }) => {
  const page = await open(ama);
  await openOwn(page);
  await tap(page, 'Add a meal');
  await tap(page, /^Something ready/);
  await expect(sheet(page).getByRole('heading', { name: 'Add something ready' })).toBeVisible();
  await expect(sheet(page).getByLabel('Steps')).toHaveCount(0);
  await tap(page, 'Save it');
  await expect(sheet(page).getByRole('alert')).toContainText('Type all four figures');
  for (const [label, n] of [['Calories (kcal)', 180], ['Protein (g)', 0], ['Fat (g)', 0], ['Carbs (g)', 10.6]]) await sheet(page).getByLabel(label).fill(String(n));
  await expect(sheet(page).getByText(/figure in kJ/)).toBeVisible();
  await sheet(page).getByLabel('Calories (kcal)').fill('42');
  await tap(page, 'Save it');
  await expect(sheet(page).getByRole('alert')).toContainText('Say how much is in one.');
  await expect(sheet(page).getByLabel(/^How much is in one/)).toBeFocused();
  await page.keyboard.type('330');
  await expect(sheet(page).getByText('One has about 140 kcal, 0 g of protein, 35 g of carbs and 0 g of fat.')).toBeVisible();
  await tap(page, 'Save it');
  await expect(sheet(page).getByRole('alert')).toContainText('name');
  await sheet(page).getByLabel('What is it called?').fill('Bottle of malt');
  await tap(page, 'Save it');
  await says(page, 'Meal added');
  await expect(sheet(page).getByText('There is nothing to cook.')).toBeVisible();
  await tap(page, 'Back');
  const row = sheet(page).getByRole('button', { name: /^Bottle of malt/ });
  await expect(row).toContainText(/140 kcal.*ready to have/);
  const { own: { meals: [{ meal }] } } = await meals(ama);

  // It isn't a food to cook with, and no meal to start from.
  await tap(page, 'Add a meal');
  await tap(page, /^Change one of our meals/);
  await sheet(page).getByLabel('Find a meal or a food').fill('malt');
  await expect(sheet(page).getByRole('button', { name: /Bottle of malt/ })).toHaveCount(0);
  await tap(page, 'Back');
  await tap(page, 'Back');
  await tap(page, 'Done');

  // In the week it is one bottle, and the market knows.
  const today = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
  await ama.api('PUT', `/v1/meals/plan/${today}/dinner`, { meal_id: meal.id });
  await page.waitForTimeout(100); // the page just closed goes back in the history first
  await page.reload();
  await tab(page, 'Meals');
  await page.locator('.mrow-main').filter({ hasText: 'Bottle of malt' }).first().click();
  await expect(sheet(page).getByText('One for you. There is nothing to cook.')).toBeVisible();
  for (const name of ['Cook', 'Plate', 'Change the ingredients']) await expect(sheet(page).getByRole('button', { name, exact: true })).toHaveCount(0);
  await closeAll(page);

  // And one more, as something extra.
  await tap(page, 'Log something else');
  await choose(page, 'Bottle of malt');
  await sheet(page).getByRole('button', { name: /^Save/ }).click();
  await expect.poll(async () => (await meals(ama)).logs?.map(l => [l.meal_id, l.kcal, l.carbs_g])).toEqual([[meal.id, 140, 35]]);

  await tab(page, 'Market');
  await expect(page.getByText('Bottle of malt').first()).toBeVisible();
  await page.getByText('Bottle of malt').first().scrollIntoViewIfNeeded();

  // Changing it starts from what was typed.
  await openOwn(page);
  await sheet(page).getByRole('button', { name: /^Bottle of malt/ }).click();
  await tap(page, 'Change this meal');
  await expect(sheet(page).getByLabel(/^How much is in one/)).toHaveValue('330');
  await tap(page, "I don't know");
  await tap(page, 'Save changes');
  await tap(page, 'Back');
  await expect(sheet(page).getByRole('button', { name: /^Bottle of malt/ })).not.toContainText('kcal');
});

test('from its own page a meal is logged, or takes the place of a planned one', async ({ ama, open }) => {
  const id = randomUUID();
  await ama.api('PUT', `/v1/kitchen/meals/${id}`, { ...stew, planned: false });
  const page = await open(ama), today = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
  const at = async time => (await meals(ama)).weeks.flatMap(w => w.days).find(d => d.date === today).meals.find(m => m.time_id === time)?.meal_id;
  await openOwn(page);
  await sheet(page).getByRole('button', { name: /^Auntie's okro stew/ }).click();
  await tap(page, 'Put it in my week');
  await expect(sheet(page).getByLabel('Which day')).toHaveValue(today);
  await sheet(page).getByRole('button', { name: /^Dinner/ }).click();
  await says(page, "Auntie's okro stew is today's dinner now");
  expect(await at('dinner')).toBe(id);
  await tap(page, 'Put it in my week');
  await expect(sheet(page).getByRole('button', { name: /^Dinner/ })).toBeDisabled(); // it is there
  await page.keyboard.press('Escape');

  // As dinner it is the planned one, as lunch it is something else.
  await tap(page, 'Log it');
  const which = sheet(page).getByLabel('Which meal');
  await which.selectOption('dinner');
  await expect(sheet(page).getByText(/^Auntie's okro stew/)).toBeVisible();
  await which.selectOption('lunch');
  await sheet(page).getByRole('button', { name: 'About half' }).click();
  await which.selectOption('dinner');
  await expect(sheet(page).getByRole('button', { name: 'About half' })).toHaveAttribute('aria-pressed', 'true'); // what they filled in stays
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(async () => (await meals(ama)).logs.map(l => [l.time_id, l.meal_id, l.planned, l.amount])).toEqual([['dinner', id, true, 'half']]);

  // One of ours, from all meals.
  await allMeals(page);
  await page.locator('.library').getByRole('button', { name: /^Jollof/ }).first().click();
  await tap(page, 'Log it');
  await expect(which.locator('option[value="dinner"]')).toHaveCount(0); // logged already
  await which.selectOption('lunch');
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(async () => (await meals(ama)).logs.map(l => [l.time_id, l.planned]).sort()).toEqual([['dinner', true], ['lunch', false]]);
});

test('one box for what it was: meals with that name, all of them, or just the words', async ({ ama, open }) => {
  await ama.api('PUT', `/v1/kitchen/meals/${randomUUID()}`, { ...stew, name: 'Our waakye', side: undefined });
  const page = await open(ama), box = sheet(page).getByLabel('What was it?'), hits = sheet(page).getByRole('group', { name: 'Meals with that name' }).getByRole('button');
  await tab(page, 'Meals');
  await tap(page, 'Log something else');
  await box.fill('waakye');
  await expect(hits.first()).toContainText('Our waakye'); // their own comes first
  await expect(hits.nth(1)).toContainText('Waakye');
  await hits.nth(1).click();
  await expect(sheet(page).getByText('How much of it?')).toBeVisible();
  await tap(page, /^Choose something else than/);
  await expect(box).toBeFocused();
  await tap(page, 'Choose from all meals');
  expect(await sheet(page).getByRole('group', { name: 'All meals' }).getByRole('button').count()).toBeGreaterThan(50);
  await tap(page, 'Close the list');
  await box.fill('Kelewele by the road');
  await expect(hits).toHaveCount(0);
  await sheet(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect.poll(async () => (await meals(ama)).logs.map(l => [l.name, l.meal_id])).toEqual([['Kelewele by the road', null]]);
});
