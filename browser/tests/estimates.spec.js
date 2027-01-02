// Figures and recipes from a picture of a meal: the question first, what is sent, correcting it, and what is saved.
import { randomUUID } from 'node:crypto';
import { account, allMeals, closeAll, expect, openRow, tab, tap, test, unfold } from '../fitplate.js';

test.use({ draws: true });
const sheet = page => page.getByRole('dialog').last();
const logs = async who => (await who.api('GET', '/v1/meals/logs')).logs;
const DOT = { name: 'lunch.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAE0lEQVR4nGO4eUkBK2KglwTU0gBlWCQBhzQyOQAAAABJRU5ErkJggg==', 'base64') };
const seen = (foods, questions = []) => ({ food_in_picture: true, size_from: 'the fork', questions, foods: foods.map(([name, grams, id, missing = []]) => ({ name, grams, missing, made_of: id ? [{ id, grams }] : [] })) });
const PLATE = seen([['Boiled eggs', 100, 'eggs'], ['Boiled rice', 200, 'cooked_rice', ['salad cream']], ['Cassava crisps', 30, null]], ['How many eggs were there?']);
const RECIPE = {
  food_in_picture: true, suits: 'main', minutes: 45, side: 'none', missing: ['1 tbsp soy sauce'], unsure: ['Whether there is fish in the stew.'],
  foods: [{ food: 'rice', amount: 1.5 }, { food: 'tomatoes', amount: 3 }, { food: 'eggs', amount: 2 }], steps: ['Wash the rice.', 'Cook it in the tomatoes.'],
  plate: [{ part: 'starch', words: 'Rice cooked in tomatoes', quarters: 3 }, { part: 'protein', words: 'Two boiled eggs', quarters: 1 }]
};
const ask = page => page.getByRole('group', { name: 'Figures and recipes from a picture' });
const agreed = who => who.api('PATCH', '/v1/me', { estimate_with: 'gemini', draw_with: 'no' });
const picture = (page, words = 'What you had') => sheet(page).locator('.file input').setInputFiles(DOT).then(() => expect(sheet(page).getByAltText(words)).toBeVisible());
async function lunch(page, name) {
  await page.getByRole('button', { name: 'Log lunch' }).click();
  await page.getByRole('radio', { name: /^Something else/ }).click();
  if (name) await page.getByLabel('What was it?').fill(name);
}

test('the figures come from the picture after they agree, and follow what they correct', async ({ ama, open, server }) => {
  await ama.api('PATCH', '/v1/me', { draw_with: 'no' });
  const page = await open(ama), kcal = sheet(page).getByLabel('Calories, if you know them'), total = sheet(page).getByRole('status').filter({ hasText: 'It is an estimate' });
  server.painter.says = PLATE;
  await tab(page, 'Meals');
  await lunch(page, 'Eggs and rice');
  await picture(page);
  await expect(ask(page)).toContainText('go to Google');
  await expect(ask(page)).toContainText('up to 55 days');
  expect(server.painter.got.length).toBe(0);
  await tap(page, 'Yes, go ahead');
  await expect(sheet(page).getByText('What is in your picture')).toBeVisible();
  expect((await ama.api('GET', '/v1/me')).estimate_with).toBe('gemini');
  const sent = server.painter.got[0], words = JSON.stringify(sent.input.filter(x => x.type === 'text'));
  expect(sent.store).toBe(false);
  expect(sent.input.filter(x => x.type === 'image').length).toBe(1);
  expect(words).toContain('Eggs and rice');
  expect(words).not.toContain(ama.name);

  await expect(sheet(page).getByText('Not counted: salad cream')).toBeVisible();
  await expect(sheet(page).getByText("Not counted, we don't have its food values")).toBeVisible();
  const before = Number(await kcal.inputValue());
  expect(before).toBeGreaterThan(300);
  await expect(total).toContainText(`About ${before} kcal`);
  // Twice the eggs, and no crisps.
  await sheet(page).getByLabel('How much boiled eggs, in grams').fill('200');
  await expect.poll(async () => Number(await kcal.inputValue())).toBe(before + 150);
  await tap(page, 'Take out cassava crisps');
  await expect(sheet(page).getByText('Cassava crisps')).toHaveCount(0);
  // In words.
  await unfold(page, 'Answer 1 question');
  await sheet(page).getByLabel('How many eggs were there?').fill('one, a big one');
  server.painter.says = seen([['Boiled egg', 50, 'eggs'], ['Boiled rice', 200, 'cooked_rice']]);
  await sheet(page).getByLabel('Is anything else different?').fill('Only one egg');
  await tap(page, 'Work it out again');
  await expect.poll(async () => Number(await kcal.inputValue())).toBeLessThan(before);
  const again = server.painter.got[1];
  expect(again.input.filter(x => x.type === 'image').length).toBe(0);
  expect(JSON.stringify(again.input)).toContain('Question: How many eggs were there? Answer: one, a big one. Only one egg');
  await expect(sheet(page).getByLabel('What is different?')).toHaveValue(''); // no questions left
  expect(JSON.stringify(again.input)).not.toContain('crisps');

  const last = Number(await kcal.inputValue());
  await tap(page, 'Save');
  await expect.poll(async () => (await logs(ama))[0]).toMatchObject({ name: 'Eggs and rice', kcal: last, estimated: true });
  await expect(page.locator('.mrow.done')).toContainText(new RegExp(`about ${last} kcal`, 'i'));
  await page.locator('.mrow.done .mrow-main').click();
  await expect(sheet(page)).toContainText('These figures are an estimate from your picture.');
  // Their own figure isn't an estimate.
  await tap(page, 'Edit log');
  await unfold(page, 'Calories and grams');
  await sheet(page).getByLabel('Calories, if you know them').fill('410');
  await tap(page, 'Save changes');
  await expect.poll(async () => (await logs(ama))[0]).toMatchObject({ kcal: 410, estimated: false });
});

const COKE = { ...seen([]), questions: ['Did you drink the whole bottle?'], foods: [{ name: 'Coca-Cola', grams: 330, missing: [], made_of: [], label: { from: 'known', unit: 'ml', kcal: 42, protein_g: 0, carbs_g: 10.6, fat_g: 0 } }] };

test('a bottle or a packet goes by its label', async ({ ama, open, server }) => {
  await agreed(ama);
  const page = await open(ama), kcal = sheet(page).getByLabel('Calories, if you know them');
  server.painter.says = COKE;
  await tab(page, 'Meals');
  await lunch(page, 'Coca-Cola');
  await picture(page);
  await expect(sheet(page).getByText('The usual figures for this product. Check them with the label')).toBeVisible();
  await expect(kcal).toHaveValue('140');
  await expect(sheet(page).getByLabel('Carbs', { exact: true })).toHaveValue('35');
  // Half the bottle.
  const much = sheet(page).getByLabel('How much coca-cola, in ml'), [box, unit] = await Promise.all([much, much.locator('xpath=following-sibling::span')].map(x => x.boundingBox()));
  expect(Math.abs(unit.y + unit.height / 2 - box.y - box.height / 2)).toBeLessThan(2); // the unit is in the box, behind the number
  expect(unit.x + unit.width).toBeLessThan(box.x + box.width - 8);
  await much.fill('165');
  await expect(kcal).toHaveValue('70');
  await tap(page, 'Save');
  await expect.poll(async () => (await logs(ama))[0]).toMatchObject({ name: 'Coca-Cola', kcal: 70, carbs_g: 18, protein_g: 0 });
});

test('something ready gets its label from the picture, to check', async ({ ama, open, server }) => {
  await agreed(ama);
  const page = await open(ama), fill = sheet(page).getByRole('button', { name: 'Fill it in from the picture' });
  Object.assign(server.painter, { says: { ...COKE, foods: [{ ...COKE.foods[0], label: { ...COKE.foods[0].label, from: 'label' } }] }, names: ['Coca-Cola'] });
  await tab(page, 'Meals');
  await tap(page, 'Your own meals and foods');
  await tap(page, 'Add a meal');
  await tap(page, /^Something ready/);
  await expect(fill).toHaveCount(0);
  await picture(page, 'What you buy');
  await expect(sheet(page).getByLabel('What is it called?')).toHaveValue('Coca-Cola'); // and the rest follows by itself
  await expect(sheet(page).getByText('From the label in your picture.')).toBeVisible();
  await expect(sheet(page).getByLabel('Calories (kcal)')).toHaveValue('42');
  await expect(sheet(page).getByLabel('Carbs (g)')).toHaveValue('10.6');
  await expect(sheet(page).getByLabel(/^How much is in one/)).toHaveValue('330');
  // Without a label there is an estimate for all of it, or nothing.
  server.painter.says = seen([['Meat pie', 120, 'eggs']]);
  await fill.click();
  await expect(sheet(page).getByText(/^An estimate from your picture/)).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: 'For all of it' })).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet(page).getByLabel('Calories (kcal)')).toHaveValue('180');
  server.painter.says = seen([['Crisps', 30, null]]);
  await fill.click();
  await expect(sheet(page).getByRole('alert')).toContainText("The picture doesn't tell what is in it.");
  await expect(sheet(page).getByLabel('Calories (kcal)')).toHaveValue('180');
  server.painter.says = COKE;
  await fill.click();
  await expect(sheet(page).getByText(/^The usual figures for this product/)).toBeVisible();
  await tap(page, 'Save it');
  await expect.poll(async () => (await ama.api('GET', '/v1/meals')).own.meals[0]?.typed.ready).toMatchObject({ size: 330, values: { kcal: 42, protein: 0, fat: 0, carbs: 10.6 } });
});

test('when the name is clear, the picture is enough for it and the figures', async ({ ama, open, server }) => {
  await agreed(ama);
  const page = await open(ama), what = page.getByLabel('What was it?'), kcal = sheet(page).getByLabel('Calories, if you know them'), again = sheet(page).getByRole('button', { name: 'Estimate again with the new name' });
  Object.assign(server.painter, { says: COKE, names: ['Coca-Cola'] });
  await tab(page, 'Meals');
  await lunch(page);
  await picture(page);
  await expect(kcal).toHaveValue('140');
  await expect(what).toHaveValue('Coca-Cola');
  await expect(again).toHaveCount(0);
  // The name was wrong after all.
  server.painter.says = { ...COKE, foods: [{ ...COKE.foods[0], name: 'Coca-Cola Zero', label: { ...COKE.foods[0].label, kcal: 0, carbs_g: 0 } }] };
  await what.fill('Coca-Cola Zero');
  await expect(sheet(page).getByText('These figures were made for Coca-Cola.')).toBeVisible();
  await again.click();
  await expect(kcal).toHaveValue('0');
  await expect(again).toHaveCount(0);
  expect(server.painter.got.length).toBe(3);
});

test('without a name they get some to choose from, before anything is estimated', async ({ ama, open, server }) => {
  await agreed(ama);
  const page = await open(ama), what = page.getByLabel('What was it?'), ideas = page.getByRole('radiogroup', { name: 'Which one is it' });
  Object.assign(server.painter, { says: PLATE, names: ['Palm nut soup', 'Light soup'] });
  await tab(page, 'Meals');
  await lunch(page);
  await picture(page);
  await expect(ideas.getByRole('radio', { name: 'Palm nut soup' })).toHaveAttribute('aria-checked', 'false');
  await expect(what).toHaveValue('');
  await expect(sheet(page).getByText('What is in your picture')).toHaveCount(0);
  await ideas.getByRole('radio', { name: 'Light soup' }).click();
  await expect(what).toHaveValue('Light soup'); // choosing is enough
  await expect(sheet(page).getByText('What is in your picture')).toBeVisible();
  expect(server.painter.got.length).toBe(2);
  expect(JSON.stringify(server.painter.got[1].input)).toContain('Light soup');
  // Another picture is another meal, so the name that came with this one goes.
  await picture(page);
  await expect(ideas.getByRole('radio', { name: 'Light soup' })).toHaveAttribute('aria-checked', 'false');
  await expect(what).toHaveValue('');
  // No name to be had.
  server.painter.names = [];
  await picture(page);
  await expect(sheet(page).getByRole('alert').filter({ hasText: /\w/ })).toBeVisible();
  await expect(what).toBeFocused();
});

test('a picture can come last, and a picture without food says so', async ({ ama, open, server }) => {
  await agreed(ama);
  const page = await open(ama);
  await tab(page, 'Meals');
  await lunch(page, 'Eggs and rice');
  server.painter.says = { food_in_picture: false, size_from: '', questions: [], foods: [] };
  await picture(page);
  await expect(sheet(page).getByRole('alert').filter({ hasText: /\w/ })).toBeVisible();
  expect(server.painter.got.length).toBe(1);
  server.painter.says = PLATE;
  await tap(page, 'Estimate from the picture');
  await expect(sheet(page).getByText('What is in your picture')).toBeVisible();
  // Another picture is another plate.
  server.painter.says = seen([['Kenkey', 300, 'cooked_rice']]);
  await picture(page);
  await expect(sheet(page).getByLabel('How much kenkey, in grams')).toBeVisible();
  await expect(sheet(page).getByLabel('How much boiled eggs, in grams')).toHaveCount(0);
  // And none at all takes the button for it away.
  await tap(page, 'Remove picture');
  await expect(page.getByRole('button', { name: 'Estimate from the picture' })).toHaveCount(0);
});

test('a service that is down leaves the rest of the form alone', async ({ ama, open, server, wrong }) => {
  await agreed(ama);
  const page = await open(ama);
  await tab(page, 'Meals');
  await lunch(page, 'Eggs and rice');
  server.painter.wrong = true;
  server.problems = () => []; // the warning about it belongs here
  await picture(page);
  await expect(sheet(page).getByRole('alert').filter({ hasText: /\w/ })).toBeVisible();
  expect(wrong.splice(0)).toEqual([expect.stringMatching(/^502 .*\/v1\/meals\/estimate$/)]);
  await sheet(page).getByLabel('Calories, if you know them').fill('500');
  await tap(page, 'Save');
  await expect.poll(async () => (await logs(ama))[0]).toMatchObject({ kcal: 500, estimated: false });
});

test('no means no, until they turn it on in Settings', async ({ ama, open, server }) => {
  await ama.api('PATCH', '/v1/me', { draw_with: 'no' });
  const page = await open(ama);
  await tab(page, 'Meals');
  await lunch(page, 'Eggs and rice');
  await picture(page);
  await ask(page).getByRole('button', { name: 'No thanks' }).click();
  await expect(page.getByRole('button', { name: /^Estimate from/ })).toHaveCount(0);
  await expect(sheet(page)).toContainText("The app doesn't guess calories from them.");
  await tap(page, 'Save');
  await page.locator('.mrow.done .mrow-main').click();
  await expect(sheet(page).getByRole('heading', { name: 'Eggs and rice' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Write the recipe' })).toHaveCount(0);
  await closeAll(page);
  await tab(page, 'Today');
  await account(page);
  await openRow(page, 'Meal pictures');
  const on = sheet(page).getByRole('switch', { name: /^Suggest names, figures and recipes/ });
  await expect(on).toHaveAttribute('aria-checked', 'false');
  await on.click();
  await expect.poll(async () => (await ama.api('GET', '/v1/me')).estimate_with).toBe('gemini');
  await page.keyboard.press('Escape');
  await openRow(page, 'What FitPlate keeps');
  await expect(sheet(page)).toContainText('names, figures and recipes from pictures');
  await closeAll(page);
  await tab(page, 'Meals');
  await page.locator('.mrow.done .mrow-main').click();
  await expect(page.getByRole('button', { name: 'Write the recipe' })).toBeVisible();
  expect(server.painter.got.length).toBe(0);
});

test('with a health condition there is no estimate, but there can be a recipe', async ({ ama, open, server }) => {
  await agreed(ama);
  await ama.api('PATCH', '/v1/meals/settings', { health_condition: true });
  const page = await open(ama);
  await tab(page, 'Meals');
  await lunch(page, 'Eggs and rice');
  await picture(page);
  await expect(page.getByRole('button', { name: /^Estimate from/ })).toHaveCount(0);
  await tap(page, 'Save');
  await page.locator('.mrow.done .mrow-main').click();
  server.painter.says = RECIPE;
  await tap(page, 'Write the recipe');
  await expect(sheet(page)).toContainText('Check this recipe before you cook it.');
  await expect(sheet(page)).not.toContainText(/kcal|figures/);
});

test('a recipe from a meal they logged is a draft until they save it', async ({ ama, open, server }) => {
  await ama.api('PATCH', '/v1/me', { draw_with: 'no' });
  const page = await open(ama), own = async () => (await ama.api('GET', '/v1/meals')).own.meals.map(x => ({ ...x.typed, pictured: !!(x.photo || x.meal.photo) }));
  await tab(page, 'Meals');
  await lunch(page, 'Tomato rice');
  await picture(page); // the question can wait
  await tap(page, 'Save');
  await expect.poll(async () => !!(await logs(ama))[0]?.photo).toBe(true);
  await page.locator('.mrow.done .mrow-main').click();
  server.painter.says = RECIPE;
  await tap(page, 'Write the recipe');
  await expect(ask(page)).toBeVisible();
  expect(server.painter.got.length).toBe(0);
  await tap(page, 'Yes, go ahead');
  await expect(sheet(page)).toContainText('Check this recipe before you cook it.');
  await expect(sheet(page)).toContainText('Not in our foods: 1 tbsp soy sauce.');
  await expect(sheet(page)).toContainText('Whether there is fish in the stew.');
  await expect(sheet(page).getByLabel('What do you call it?')).toHaveValue('Tomato rice');
  await expect(sheet(page).getByLabel('Steps')).toHaveValue('Wash the rice.\nCook it in the tomatoes.');
  await expect(sheet(page).getByLabel('Minutes to make')).toHaveValue('45');
  expect(await own()).toEqual([]);
  await sheet(page).getByLabel('How much fresh tomatoes').fill('4');
  await tap(page, 'Save this meal');
  await expect.poll(async () => (await own())[0]).toMatchObject({ name: 'Tomato rice', planned: false, minutes: 45, steps: ['Wash the rice.', 'Cook it in the tomatoes.'] });
  expect((await own())[0].foods).toContainEqual({ food: 'tomatoes', amount: 4 });
  expect((await own())[0].plate).toEqual(RECIPE.plate);
  await expect.poll(async () => (await own())[0].pictured).toBe(true);
  // What they logged has the recipe and its figures now, and still its own photo.
  const meal = (await ama.api('GET', '/v1/meals')).own.meals[0].meal, photo = (await logs(ama))[0].photo;
  await expect.poll(async () => (await logs(ama))[0]).toMatchObject({ meal_id: meal.id, name: 'Tomato rice', photo });
  const { kcal, protein_g } = (await logs(ama))[0];
  expect(kcal).toBeGreaterThan(100);
  await expect(sheet(page).getByText(`${kcal} kcal`).first()).toBeVisible();
  await expect(sheet(page).getByText(`${protein_g} g`, { exact: true }).first()).toBeVisible();
  await expect(sheet(page).getByAltText('Your picture of Tomato rice')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Write the recipe' })).toHaveCount(0);
  await tap(page, 'Cook');
  await expect(sheet(page).getByText('Cook it in the tomatoes.')).toBeVisible();
});

test('a recipe they already had for what they logged shows with it, and can fill in its figures', async ({ ama, open }) => {
  await ama.api('PATCH', '/v1/me', { draw_with: 'no' });
  await ama.api('PUT', `/v1/kitchen/meals/${randomUUID()}`, { name: 'Tomato Rice', suits: 'main', serves: 2, steps: ['Cook it in the tomatoes.'], minutes: 45, planned: false, foods: [{ food: 'rice', amount: 1.5 }, { food: 'tomatoes', amount: 3 }] });
  const page = await open(ama);
  await tab(page, 'Meals');
  await lunch(page, 'Tomato rice');
  await tap(page, 'Save');
  await page.locator('.mrow.done .mrow-main').click();
  await expect(sheet(page)).toContainText('Your recipe for this is below.');
  await tap(page, 'Cook');
  await expect(sheet(page).getByText('Cook it in the tomatoes.')).toBeVisible();
  await tap(page, "Use the recipe's figures");
  await expect(page.getByRole('button', { name: "Use the recipe's figures" })).toHaveCount(0);
  await expect.poll(async () => (await logs(ama))[0]?.kcal ?? 0).toBeGreaterThan(100);
});

test('figures they already had stay when the recipe comes, also under another name', async ({ ama, open, server }) => {
  await agreed(ama);
  const page = await open(ama);
  await tab(page, 'Meals');
  await lunch(page, 'Tomato rice');
  await unfold(page, 'Calories and grams');
  await sheet(page).getByLabel('Calories, if you know them').fill('410');
  await picture(page);
  expect(server.painter.got.length).toBe(0); // they have figures already
  await expect(page.getByRole('button', { name: 'Estimate from the picture' })).toBeVisible();
  await tap(page, 'Save');
  await page.locator('.mrow.done .mrow-main').click();
  server.painter.says = RECIPE;
  await tap(page, 'Write the recipe');
  await sheet(page).getByLabel('What do you call it?').fill('Red rice');
  await tap(page, 'Save this meal');
  await expect.poll(async () => (await logs(ama))[0]).toMatchObject({ name: 'Red rice', meal_id: null, kcal: 410 });
  await tap(page, 'Cook');
  await expect(sheet(page).getByText('Cook it in the tomatoes.')).toBeVisible();
});

test('a recipe starts with the picture, then a name to check', async ({ ama, open, server }) => {
  await ama.api('PATCH', '/v1/me', { draw_with: 'no' });
  const page = await open(ama), start = async () => { await tap(page, 'Your own meals and foods'); await tap(page, 'Add a meal'); await tap(page, /^From a picture/); };
  const name = sheet(page).getByLabel('What do you call it?'), write = page.getByRole('button', { name: 'Write the recipe' });
  Object.assign(server.painter, { says: RECIPE, names: ['Jollof rice', 'Tomato rice'] });
  await tab(page, 'Meals');
  await start();
  await expect(name).toHaveCount(0);
  await expect(write).toHaveCount(0);
  await picture(page, 'Your dish');
  await expect(ask(page)).toContainText('go to Google');
  expect(server.painter.got.length).toBe(0);
  await tap(page, 'Yes, go ahead');
  await expect(name).toHaveValue('Jollof rice');
  expect(server.painter.got.length).toBe(1); // no recipe before they checked it
  await page.getByRole('radio', { name: 'Tomato rice' }).click();
  await expect(name).toHaveValue('Tomato rice');
  await name.fill('');
  await expect(write).toHaveCount(0);
  await name.fill('Red rice');
  server.painter.says = { ...RECIPE, food_in_picture: false };
  await write.click();
  await expect(sheet(page).getByRole('alert')).toContainText(/\w/);
  server.painter.says = { ...RECIPE, missing: [], unsure: [] };
  await write.click();
  await expect(sheet(page)).toContainText('Check this recipe before you cook it.');
  await expect(sheet(page)).not.toContainText('Not in our foods');
  await expect(name).toHaveValue('Red rice');
  expect(JSON.stringify(server.painter.got.at(-1).input)).toContain('Red rice');
  await away(page);
  await start();
  await tap(page, 'Fill it in myself');
  await expect(sheet(page).getByLabel('Steps')).toHaveValue('');
});

test('no thanks on the way to a recipe keeps the picture for the form', async ({ ama, open, server }) => {
  await ama.api('PATCH', '/v1/me', { draw_with: 'no' });
  const page = await open(ama);
  await tab(page, 'Meals');
  for (const name of ['Your own meals and foods', 'Add a meal', /^From a picture/]) await tap(page, name);
  await picture(page, 'Your dish');
  await ask(page).getByRole('button', { name: 'No thanks' }).click();
  await expect(sheet(page).getByLabel('Steps')).toHaveValue('');
  await expect(sheet(page).getByAltText('Your dish')).toBeVisible();
  expect(server.painter.got.length).toBe(0);
});

test('without a suggestion they type the name', async ({ ama, open, server, wrong }) => {
  await agreed(ama);
  const page = await open(ama), start = async () => { await tap(page, 'Your own meals and foods'); await tap(page, 'Add a meal'); await tap(page, /^From a picture/); };
  await tab(page, 'Meals');
  await start();
  server.painter.wrong = true;
  server.problems = () => []; // the warning about it belongs here
  await picture(page, 'Your dish');
  await expect(sheet(page).getByRole('alert')).toContainText('We have no name for it now.');
  expect(wrong.splice(0)).toEqual([expect.stringMatching(/^502 .*\/v1\/meals\/name$/)]);
  await sheet(page).getByLabel('What do you call it?').fill('Tomato rice');
  await expect(sheet(page).getByRole('alert')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Write the recipe' })).toBeVisible();
});

test('a bottle they logged is kept for next time, with its label', async ({ ama, open, server }) => {
  await agreed(ama);
  const page = await open(ama), own = async () => (await ama.api('GET', '/v1/meals')).own.meals;
  Object.assign(server.painter, { says: COKE, names: ['Coca-Cola'] });
  await tab(page, 'Meals');
  await tap(page, 'Log something else');
  await picture(page);
  await sheet(page).getByLabel('How much coca-cola, in ml').fill('165'); // half of it
  await tap(page, 'Save');
  await expect.poll(async () => (await logs(ama))[0]).toMatchObject({ kcal: 70, label: { from: 'known', unit: 'ml', size: 330, kcal: 42, carbs_g: 10.6 } });
  const row = page.locator('.mrow-main').filter({ hasText: 'Coca-Cola' });
  await row.click();
  await expect(page.getByRole('button', { name: 'Write the recipe' })).toHaveCount(0);
  await tap(page, 'Keep it for next time');
  await expect(sheet(page).getByLabel('What is it called?')).toHaveValue('Coca-Cola');
  await expect(sheet(page).getByLabel(/^How much is in one/)).toHaveValue('330');
  await expect(sheet(page).getByAltText('What you buy')).toBeVisible();
  await tap(page, 'Save it');
  await expect.poll(async () => (await own())[0]?.typed).toMatchObject({ name: 'Coca-Cola', planned: false, ready: { size: 330, values: { kcal: 42, protein: 0, fat: 0, carbs: 10.6 } } });
  await expect(page.getByRole('button', { name: 'Keep it for next time' })).toHaveCount(0);
  expect((await logs(ama))[0]).toMatchObject({ kcal: 70, meal_id: null }); // half of one stays half of one
  await closeAll(page);
  // Next time its name is enough.
  await tap(page, 'Log something else');
  await sheet(page).getByLabel('What was it?').fill('coca');
  await sheet(page).getByRole('group', { name: 'Meals with that name' }).getByRole('button', { name: /^Coca-Cola/ }).click();
  await tap(page, 'Save');
  await expect.poll(async () => (await logs(ama)).map(l => l.kcal).sort()).toEqual([140, 70]);
  const { id } = (await own())[0].meal;
  expect((await logs(ama)).find(l => l.kcal === 140)).toMatchObject({ meal_id: id, label: null });
});

test('all of a bottle they logged becomes that meal, and something without a label can be kept too', async ({ ama, open, server }) => {
  await agreed(ama);
  const page = await open(ama);
  Object.assign(server.painter, { says: COKE, names: ['Coca-Cola'] });
  await tab(page, 'Meals');
  await tap(page, 'Log something else');
  await picture(page);
  await expect(sheet(page).getByText('What is in your picture')).toBeVisible();
  await tap(page, 'Save');
  await page.locator('.mrow-main').filter({ hasText: 'Coca-Cola' }).click();
  await tap(page, 'Keep it for next time');
  await tap(page, 'Save it');
  await expect.poll(async () => { const { logs: [log], own: { meals: [x] } } = await ama.api('GET', '/v1/meals'); return !!x && log.meal_id === x.meal.id && !log.estimated && log.kcal; }).toBe(140);
  await closeAll(page);
  server.painter.says = seen([['Meat pie', 120, 'eggs']]);
  await lunch(page, 'Meat pie');
  await picture(page);
  await expect(sheet(page).getByText('What is in your picture')).toBeVisible();
  await tap(page, 'Save');
  await page.locator('.mrow-main').filter({ hasText: 'Meat pie' }).click();
  await tap(page, 'It was bought ready, keep it for next time');
  await expect(sheet(page).getByRole('button', { name: 'For all of it' })).toHaveAttribute('aria-pressed', 'true');
  await expect(sheet(page).getByLabel('Calories (kcal)')).toHaveValue('180');
});

test('they need not wait for the picture', async ({ ama, open, server }) => {
  await agreed(ama);
  const page = await open(ama, { serviceWorkers: 'block' });
  let go; const held = new Promise(done => { go = done; });
  await page.route('**/v1/meals/estimate', async route => { await held; await route.abort(); });
  Object.assign(server.painter, { says: COKE, names: ['Coca-Cola'] });
  await tab(page, 'Meals');
  await lunch(page, 'Eggs and rice');
  await picture(page);
  await expect(sheet(page).getByRole('button', { name: 'Save', exact: true })).toBeDisabled();
  await tap(page, 'Fill it in myself');
  await sheet(page).getByLabel('Calories, if you know them').fill('500');
  await tap(page, 'Save');
  await expect.poll(async () => (await logs(ama))[0]).toMatchObject({ name: 'Eggs and rice', kcal: 500, estimated: false });
  go();
});

// It asks about what would be lost, and goes back one page at a time.
async function away(page) {
  await page.keyboard.press('Escape');
  await page.getByRole('alertdialog').getByRole('button', { name: 'Leave' }).click();
  await expect.poll(async () => { await page.keyboard.press('Escape'); return page.getByRole('dialog').count(); }).toBe(0);
}

test('without the switch for this person, nothing is offered', async ({ kofi, open }) => {
  await kofi.api('PUT', `/v1/meals/logs/${randomUUID()}`, { date: new Date().toISOString().slice(0, 10), time_id: 'breakfast', time_name: 'Breakfast', planned: false, meal_id: null, name: 'Koko', amount: 'all', kcal: null, protein_g: null, carbs_g: null });
  const page = await open(kofi);
  await tab(page, 'Meals');
  await lunch(page, 'Eggs and rice');
  await picture(page);
  await expect(page.getByRole('button', { name: /^Estimate from/ })).toHaveCount(0);
  await away(page);
  await tap(page, 'Your own meals and foods');
  await tap(page, 'Add a meal');
  await expect(page.getByRole('button', { name: /^Type it in/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^From a picture/ })).toHaveCount(0);
});

test('what is on the plate comes from the picture, in words to correct', async ({ ama, open, server }) => {
  await agreed(ama);
  const id = randomUUID(), yam = { name: 'Fried yam and chicken', suits: 'main', serves: 2, steps: ['Fry it.', 'Serve it.'], minutes: 45, planned: false, foods: [{ food: 'chicken', amount: 350 }, { food: 'yam', amount: 1 }, { food: 'green_pepper', amount: 0.5 }, { food: 'cooking_oil', amount: 6 }] };
  await ama.api('PUT', `/v1/kitchen/meals/${id}`, yam);
  const page = await open(ama), plate = sheet(page).locator('.parts');
  await tab(page, 'Meals');
  await tap(page, 'Your own meals and foods');
  await sheet(page).getByRole('button', { name: /^Fried yam and chicken/ }).click();
  await tap(page, 'Change this meal');
  await picture(page, 'Your dish');
  await tap(page, 'Save changes');
  await expect(sheet(page).getByRole('button', { name: 'Put it in my week' })).toBeVisible(); // its own page again
  await expect.poll(async () => (await ama.api('GET', '/v1/meals')).own.meals[0].photo).toBeTruthy();
  await tap(page, 'Back');
  await tap(page, 'Done');
  await allMeals(page);
  await page.locator('.library').getByRole('button', { name: /^Fried yam and chicken/ }).click();
  await expect(plate).toHaveCount(0);
  server.painter.plate = [{ part: 'starch', words: 'Fried yam, cut in thick sticks', quarters: 2 }, { part: 'protein', words: 'Fried chicken with onion rings', quarters: 1 }, { part: 'veg', words: 'Shito in a cup', quarters: 1 }];
  const before = server.painter.got.length;
  await tap(page, 'Describe it from the picture');
  const veg = sheet(page).getByLabel('Veg, fruit or sauce', { exact: true });
  await expect(veg).toHaveValue('Shito in a cup');
  expect(server.painter.got.length).toBe(before + 1);
  await veg.fill('Green pepper sauce');
  await tap(page, 'Save changes');
  // The way the app's own meals are described, with the amounts they have.
  await expect(plate.locator('dt')).toHaveText(['Half starch', 'A quarter protein', 'A quarter veg']);
  await expect(plate).toContainText('Fried yam, cut in thick sticks');
  await expect(plate).toContainText(/Your portion\s*About .* medium slices/);
  await expect(plate).toContainText(/Fried chicken with onion rings\s*About \d+ g cooked/);
  await expect(plate).toContainText('Green pepper sauce');
  await expect(page.locator('.served')).toHaveCount(0);
});
