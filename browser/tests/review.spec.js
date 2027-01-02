// Asking to add something for everyone, and the page of the person who checks it. Ama runs this app.
import { randomUUID } from 'node:crypto';
import { account, allMeals, back, closeAll, expect, openRow, question, says, tab, tap, test } from '../fitplate.js';

const sheet = page => page.getByRole('dialog').last();
const catfish = { name: 'Smoked catfish', category: 'Proteins', count: 'one', has: ['fish'], like: 'smoked_mackerel', grams: 200, keep: { place: 'fridge', days: 7 } };
const stew = fish => ({ name: "Auntie's okro stew", suits: 'main', serves: 4, side: 'banku', steps: ['Cut the okro.', 'Cook it all together.'], minutes: 40, planned: true, foods: [{ food: 'okro', amount: 2 }, { food: 'tomatoes', amount: 4 }, { food: fish, amount: 2 }] });
const openOwn = async page => { await tab(page, 'Meals'); await page.getByRole('button', { name: /^Your own meals and foods/ }).click(); };
const openReview = async page => { await tab(page, 'Today'); await page.getByRole('button', { name: /^Settings/ }).click(); await openRow(page, 'Meals and foods to check'); };
const row = (page, name) => sheet(page).getByRole('button', { name: new RegExp(`^${name}`) });
const request = who => who.api('GET', '/v1/meals').then(m => m.own.meals[0].request);

async function sends(who, meal = randomUUID(), fish = randomUUID()) {
  await who.api('PUT', `/v1/kitchen/foods/${fish}`, catfish);
  await who.api('PUT', `/v1/kitchen/meals/${meal}`, stew(fish));
  return { meal, fish };
}

test('asking, taking it back, and saving something nobody could cook from', async ({ kofi, open }) => {
  await sends(kofi);
  const page = await open(kofi);
  await openOwn(page);
  await row(page, "Auntie's okro stew").click();
  await tap(page, 'Change this meal');
  await expect(sheet(page).getByText('Smoked catfish goes with it.')).toBeVisible();
  await sheet(page).getByLabel('Minutes to make').fill('45');
  await tap(page, 'Ask to add it for everyone');
  await says(page, 'Save your changes first');
  expect(await request(kofi)).toBe(null);
  await sheet(page).getByLabel('Minutes to make').fill('40');
  await tap(page, 'Ask to add it for everyone');
  await says(page, 'Request sent');
  await expect(sheet(page).getByText('You asked today. It is waiting to be checked.')).toBeVisible();
  await tap(page, 'Back');
  await tap(page, 'Back');
  await expect(row(page, "Auntie's okro stew")).toContainText('Waiting to be checked');
  await row(page, "Auntie's okro stew").click();
  await tap(page, 'Change this meal');
  await tap(page, 'Take back the request');
  await says(page, 'Request taken back');
  await tap(page, 'Ask to add it for everyone');
  await says(page, 'Request sent');
  await sheet(page).getByLabel('Steps').fill('Cook it.');
  await tap(page, 'Save changes');
  await says(page, "Saved. The request for Auntie's okro stew was taken back");
  await tap(page, 'Change this meal');
  await expect(sheet(page).getByText('To ask, first add two steps or more.')).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: 'Ask to add it for everyone' })).toBeHidden();
  expect(await request(kofi)).toBe(null);
  // Only the people who run the app get the other side of it.
  for (let n = 0; n < 3; n++) await page.keyboard.press('Escape');
  await tab(page, 'Today');
  await account(page);
  await expect(page.getByRole('button', { name: /^Meals and foods to check/ })).toBeHidden();
});

test('checking a meal: a look at what we have, a correction, a new food, and then everyone has it', async ({ ama, kofi, open }) => {
  const { meal, fish } = await sends(kofi);
  await kofi.api('PUT', `/v1/kitchen/meals/${meal}/request`);
  const page = await open(ama);
  await expect(page.getByRole('button', { name: 'Settings, 1 to check' })).toBeVisible();
  await openReview(page);
  await expect(row(page, "Auntie's okro stew")).toContainText('From Kofi, today, with 1 new food');
  await row(page, "Auntie's okro stew").click();
  await expect(sheet(page).getByRole('heading', { name: 'Check this meal' })).toBeVisible();
  await expect(sheet(page).getByText('Kofi asked today.')).toBeVisible();
  await expect(sheet(page).getByRole('button', { name: /^Let the app put it in everyone's weeks/ })).toHaveAttribute('aria-pressed', 'false');
  const share = sheet(page).getByText(/One share of the pot has about/), before = await share.textContent();

  // The new food: wrong at first, then right. The figures of the meal follow.
  await tap(page, 'Check smoked catfish');
  await sheet(page).getByLabel('What is it called?').fill('Eggs');
  await sheet(page).getByLabel(/^About how many grams/).fill('400');
  await tap(page, 'Done');
  await expect(share).not.toHaveText(before);
  await tap(page, 'Add it for everyone');
  await expect(sheet(page).getByRole('alert')).toHaveText('Eggs is already in the list.');
  await expect(sheet(page).getByRole('button', { name: 'Check eggs' })).toBeFocused();
  await tap(page, 'Check eggs');
  await sheet(page).getByLabel('What is it called?').fill('Catfish, smoked');
  await tap(page, 'Done');
  await back(page);
  await expect(question(page)).toContainText('Leave without saving?');
  await tap(page, 'Keep editing');
  await sheet(page).getByLabel('What do you call it?').fill('Okro stew with catfish');
  await sheet(page).getByLabel('How much okro').fill('');
  await tap(page, 'Add it for everyone');
  await expect(sheet(page).getByRole('alert')).toHaveText('Say how much okro goes in.');
  await page.keyboard.type('3');
  await tap(page, 'Add it for everyone');
  await says(page, 'Everyone has Okro stew with catfish now');
  await expect(sheet(page).getByText('Nothing now.')).toBeVisible();
  await expect(sheet(page).locator('.own-said')).toContainText("Auntie's okro stewAdded today by Ama. From Kofi.");
  await tap(page, 'Done');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: 'Settings', exact: true })).toBeVisible();

  // It is one of the meals now, on her phone too.
  await tab(page, 'Meals');
  await allMeals(page);
  await page.locator('.library').getByRole('button', { name: /^Okro stew with catfish/ }).click();
  await expect(sheet(page).getByText('Someone who uses the app added this meal.')).toBeVisible();
  // One that was added for everyone can be changed too, for yourself.
  await tap(page, 'Change the ingredients');
  await tap(page, 'Save this meal');
  await expect(sheet(page).getByRole('heading', { name: 'Okro stew with catfish, my way' })).toBeVisible();
  await tap(page, 'Change this meal');
  await tap(page, 'Delete this meal');
  await question(page).getByRole('button', { name: 'Delete' }).click();
  await says(page, 'Meal deleted');
  const { meals, foods } = await ama.api('GET', '/v1/food');
  expect(meals.find(m => m.id === meal)).toMatchObject({ name: 'Okro stew with catfish', shared: true, only_chosen: true });
  expect(foods.find(f => f.id === fish)).toMatchObject({ name: 'Catfish, smoked', per: { grams: 400 } });

  // Kofi keeps his own, and sees the answer once.
  const his = await open(kofi);
  await tab(his, 'Meals');
  await allMeals(his);
  await expect(his.locator('.library .meal-card').first()).toBeVisible();
  await expect(his.locator('.library').getByRole('button', { name: /^Okro stew with catfish/ })).toBeHidden();
  await closeAll(his);
  await expect(his.getByRole('button', { name: 'Your own meals and foods, with an answer' })).toBeVisible();
  await openOwn(his);
  await expect(row(his, "Auntie's okro stew")).toContainText('Everyone has it');
  await row(his, "Auntie's okro stew").click();
  await tap(his, 'Change this meal');
  await expect(sheet(his).getByText('It was added today. What you change here stays yours.')).toBeVisible();
  await tap(his, 'Back');
  await tap(his, 'Back');
  await tap(his, 'Done');
  await expect(his.getByRole('button', { name: 'Your own meals and foods', exact: true })).toBeVisible();
});

test('one of our foods in place of a new one, and taking something out again', async ({ ama, kofi, open }) => {
  const { meal, fish } = await sends(kofi);
  await kofi.api('PUT', `/v1/kitchen/meals/${meal}/request`);
  const page = await open(ama);
  await openReview(page);
  await row(page, "Auntie's okro stew").click();
  await tap(page, 'Check smoked catfish');
  await expect(sheet(page).getByRole('heading', { name: 'Is it one of these?' })).toBeVisible();
  const ours = sheet(page).locator('.note .own-item').first(), name = await ours.innerText();
  await ours.click();
  await expect(sheet(page).getByText(/g of protein in 100 g/)).toBeVisible();
  await tap(page, 'Use this in the meal');
  await expect(sheet(page).getByLabel(new RegExp(`^How much ${name.replace(/[()]/g, '.')}`, 'i'))).toBeFocused();
  if (await sheet(page).locator(':focus').inputValue() === '') await page.keyboard.type('2');
  await tap(page, "Let the app put it in everyone's weeks", false);
  await tap(page, 'Add it for everyone');
  await says(page, "Everyone has Auntie's okro stew now");
  const food = await ama.api('GET', '/v1/food');
  expect(food.foods.some(f => f.id === fish)).toBe(false);
  expect(food.meals.find(m => m.id === meal).only_chosen).toBeUndefined();

  await row(page, "Auntie's okro stew").click();
  await expect(sheet(page).getByRole('heading', { name: 'Change this meal' })).toBeVisible();
  await sheet(page).getByLabel('Minutes to make').fill('50');
  await tap(page, 'Save for everyone');
  await says(page, 'Changed for everyone');
  await expect(row(page, "Auntie's okro stew")).toContainText('Changed today');
  await row(page, "Auntie's okro stew").click();
  await tap(page, 'Take it out for everyone');
  await tap(page, 'Take it out for everyone');
  await expect(sheet(page).getByRole('alert')).toHaveText('Say why, in at most 300 letters. They see what you write.');
  await tap(page, 'We already have this one.');
  await tap(page, 'Take it out for everyone');
  await says(page, 'Taken out for everyone');
  await expect(sheet(page).getByRole('heading', { name: 'Added for everyone' })).toBeHidden();
  expect(await request(kofi)).toMatchObject({ state: 'removed', reason: 'We already have this one.' });
});

test('saying no, with a reason they can do something with, and a request that changed meanwhile', async ({ ama, kofi, open }) => {
  const { meal, fish } = await sends(kofi);
  await kofi.api('PUT', `/v1/kitchen/foods/${fish}/request`);
  await kofi.api('PUT', `/v1/kitchen/meals/${meal}/request`);
  const page = await open(ama);
  await openReview(page);
  await row(page, 'Smoked catfish').click();
  await expect(sheet(page).getByRole('heading', { name: 'Check this food' })).toBeVisible();
  await kofi.api('PUT', `/v1/kitchen/foods/${fish}`, { ...catfish, grams: 250 });
  await tap(page, 'Add it for everyone');
  await says(page, 'This was changed, taken back or answered a moment ago.');
  await row(page, 'Smoked catfish').click();
  await expect(sheet(page).getByLabel(/^About how many grams/)).toHaveValue('250');
  await tap(page, 'Add it for everyone');
  await says(page, 'Everyone has Smoked catfish now');
  await expect(row(page, "Auntie's okro stew")).not.toContainText('new food');

  await row(page, "Auntie's okro stew").click();
  await tap(page, "Don't add it");
  await expect(sheet(page).getByLabel('Why? Kofi sees this')).toBeFocused();
  await tap(page, 'The steps need more detail.');
  await back(page);
  await tap(page, 'Keep editing');
  await tap(page, 'Send this answer');
  await says(page, 'Answer sent');
  const his = await open(kofi);
  await openOwn(his);
  await expect(row(his, "Auntie's okro stew")).toContainText('Not added for everyone. Tap to see why');
  await row(his, "Auntie's okro stew").click();
  await expect(sheet(his).getByText("It wasn't added today: The steps need more detail.")).toBeVisible();
  await tap(his, 'Ask again');
  await says(his, 'Request sent');
  expect(await request(kofi)).toMatchObject({ state: 'waiting' });
});
