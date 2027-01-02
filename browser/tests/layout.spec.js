// Nothing may stick out at the side, on small phones, large ones and with the phone's largest text.
import { randomUUID } from 'node:crypto';
import { bodyOnly, closeAll, expect, next, tab, tap, test, trainTogether, unfold } from '../fitplate.js';

const out = page => page.evaluate(() => {
  const wide = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth <= wide) return [];
  return [...document.querySelectorAll('#app *, .sheet *')].filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.right > wide + 1 || r.left < -1); }).slice(0, 5).map(el => `${el.tagName}.${el.className}: ${el.textContent.trim().slice(0, 40)}`);
});

// The largest text a phone can be set to.
const bigText = (p, text) => p.addInitScript(size => {
  if (size > 100) new MutationObserver(() => { const root = document.documentElement; if (root && root.style.fontSize !== `${16 * size / 100}px`) { root.style.fontSize = `${16 * size / 100}px`; root.classList.add('large-text'); } }).observe(document, { childList: true, subtree: true });
}, text);

for (const [width, height, text] of [[320, 568, 100], [320, 568, 200], [390, 844, 100], [390, 844, 200], [1280, 800, 100]]) {
  test(`meals with long names that were logged, ${width} wide with ${text}% text`, async ({ ama, kofi, server, open }) => {
    server.run('partner', 'link', ama.email, kofi.email);
    const page = await open(ama, { viewport: { width, height }, before: p => bigText(p, text) }), date = await page.evaluate(() => new Date().toLocaleDateString('en-CA'));
    const fits = async where => expect(await out(page), where).toEqual([]), long = 'Smokedandsaltedbarracudawithgroundnutsoup';
    await kofi.api('PUT', `/v1/meals/logs/${randomUUID()}`, { date, time_id: 'lunch', time_name: 'Lunch', planned: false, meal_id: null, name: `${long}, omo tuo and pepper`, amount: 'all', kcal: null, protein_g: null, carbs_g: null, with_partner: true });
    await ama.api('PUT', `/v1/meals/logs/${randomUUID()}`, { date, time_id: 'breakfast', time_name: 'Breakfast', planned: false, meal_id: null, name: long, amount: 'all', kcal: null, protein_g: 100, carbs_g: 1000, fat_g: 100 });
    await page.reload();
    await expect(page.getByText('Kofi says you had this together')).toBeVisible();
    await expect(page.getByText(long, { exact: true }).filter({ visible: true }).first()).toBeVisible();
    await fits('Today');
    await tap(page, 'Add to my day');
    await expect(page.getByRole('dialog')).toBeVisible();
    await fits('adding theirs');
    await tap(page, 'Cancel');
    await expect(page.getByRole('dialog')).toBeHidden();
    await tab(page, 'Meals');
    await fits('Meals');
    await page.locator(width < 1100 ? '.mrow.done .mrow-main' : '.b-col.today .b-cell.done .b-main').click();
    await expect(page.getByRole('heading', { name: long })).toBeVisible();
    await fits('what they had');
    await tap(page, 'Edit log');
    for (const name of [/^Kofi had it too/, /^We shared one plate/]) await page.getByRole('switch', { name }).click();
    await expect(page.getByText('50 g protein, 500 g carbs and 50 g fat go in your day.')).toBeVisible();
    await fits('one plate for two');
  });
}

for (const [width, height, text] of [[320, 568, 100], [320, 568, 200], [390, 844, 100], [390, 844, 200], [1280, 800, 100]]) {
  test(`${width} wide with ${text}% text`, async ({ ama, kofi, server, open }) => {
    test.setTimeout(60_000); // it opens every page
    server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
    const food = randomUUID();
    await ama.api('PUT', `/v1/kitchen/foods/${food}`, { name: 'Smoked, salted barracuda from the coast', category: 'Proteins', count: 'packet', has: ['fish'], keep: { place: 'fridge', days: 7 } });
    await ama.api('PUT', `/v1/kitchen/meals/${randomUUID()}`, { name: "Grandmother's groundnutsoupwithsmokedbarracuda", suits: 'main', serves: 6, side: 'omo_tuo', steps: ['Cook.'], minutes: 90, planned: true, plate: [{ part: 'veg', words: 'Groundnutsoupwithsmokedbarracudaandturkeyberries, served in a deep bowl', quarters: 3 }, { part: 'protein', words: 'Smoked barracuda', quarters: 1 }], foods: [{ food, amount: 1234.5 }, { food: 'groundnut_paste', amount: 2 }] });
    // Something to check, from someone with a long name for it.
    const theirs = randomUUID(), fish = randomUUID();
    await kofi.api('PUT', `/v1/kitchen/foods/${fish}`, { name: 'Smokedandsaltedbarracuda, for the soup', category: 'Proteins', count: 'packet', has: ['fish'], like: 'smoked_mackerel', grams: 200, keep: { place: 'fridge', days: 7 } });
    await kofi.api('PUT', `/v1/kitchen/meals/${theirs}`, { name: "Grandfather's groundnutsoupwithsmokedbarracuda", suits: 'main', serves: 6, side: 'omo_tuo', steps: ['Cook the fish.', 'Add the rest.'], minutes: 90, planned: true, foods: [{ food: fish, amount: 1234.5 }, { food: 'groundnut_paste', amount: 2 }] });
    await kofi.api('PUT', `/v1/kitchen/meals/${theirs}/request`);
    await ama.did(4, 'A', { goblet_squat: [20, 12, 10] });
    await ama.did(2, 'B', { rdl: [9, 11, 10] });
    const page = await open(ama, { viewport: { width, height }, before: p => bigText(p, text) });
    const fits = async where => expect(await out(page), where).toEqual([]);
    const close = async () => { await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toBeHidden(); };
    const look = async (name, where = String(name)) => {
      await page.getByRole('button', { name }).filter({ visible: true }).first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await fits(where);
      await close();
    };
    await fits('Today');
    await tap(page, 'Settings, 1 to check');
    await page.getByRole('button', { name: /^Meals and foods to check/ }).click();
    await fits('the list to check');
    await page.getByRole('dialog').getByRole('button', { name: /^Grandfather/ }).click();
    await fits('checking a meal');
    await tap(page, /^Check smokedandsalted/);
    await fits('checking a food');
    await tap(page, 'Back');
    await tap(page, "Don't add it");
    await fits('saying why');
    for (const name of ['Back', 'Back', 'Done']) await tap(page, name);
    await close();
    await tab(page, 'Train');
    await fits('Train');
    await tab(page, 'Recovery');
    await fits('Recovery');
    await tap(page, 'Glutes and hips');
    await fits('a sore muscle');
    await tab(page, 'Today');
    await fits('Today with advice');
    await tab(page, 'Meals');
    await fits('Meals');
    if (width < 1100) for (const view of ['Plate', 'Cook']) {
      await page.locator('.mrow-main').nth(1).click();
      await page.getByRole('dialog').getByRole('button', { name: view, exact: true }).click();
      await fits(view);
      await close();
    }
    // Every page of the food settings, then cooking once a week.
    await tap(page, /^Your food settings/);
    for (const name of ['Health', 'Daily calories', 'Meals in a day', 'What you eat', 'Fasting']) {
      await tap(page, new RegExp(`^${name}`));
      await fits(name);
      await page.getByRole('dialog').last().getByRole('button', { name: 'Done' }).click();
    }
    await tap(page, /^Cooking and shopping/);
    await tap(page, /^How often you cook/);
    await page.getByRole('radio', { name: /^Once a week/ }).click();
    await fits('how often you cook');
    await page.getByRole('dialog').last().getByRole('switch', { name: /^We have a freezer/ }).click();
    await tap(page, 'Save');
    await closeAll(page);
    await expect(page.getByRole('dialog')).toBeHidden();
    await fits('Meals with pots');
    await page.locator('.cook-row').first().click();
    await fits('a pot');
    if (width < 1100) await close();
    // Your own meals and foods, with long names.
    await tap(page, 'Your own meals and foods');
    await fits('your own list');
    await tap(page, 'Add a meal');
    await fits('how to start');
    await tap(page, /^Change one of our meals/);
    await fits('what to start from');
    await page.getByRole('dialog').getByRole('button', { name: /^Grandmother/ }).click();
    await page.getByLabel(/^Take out/).first().click();
    await fits('other ingredients');
    for (const name of ['Back', 'Leave', 'Back', 'Back']) await tap(page, name);
    await page.getByRole('dialog').getByRole('button', { name: /^Grandmother/ }).click();
    await fits('its own page');
    await tap(page, 'Put it in my week');
    await fits('where to put it');
    await page.keyboard.press('Escape');
    await tap(page, 'Change this meal');
    await page.getByLabel('Add a food').fill('Supercalifragilisticexpialidocious');
    await unfold(page, 'Its drawing');
    await fits('your own meal');
    await tap(page, /^Add "Super/);
    await tap(page, 'On the packet');
    await fits('your own food');
    for (const name of ['Back', 'Leave', 'Back', 'Back', 'Done']) await tap(page, name);
    await tap(page, 'Next week');
    await fits('Next week');
    await tab(page, 'Market');
    await fits('Market');
    await tap(page, 'Next week');
    await fits('the list for next week');
    await tap(page, 'Cooking and shopping');
    await page.getByRole('radio', { name: /^Every month/ }).click();
    await expect(page.getByRole('radio', { name: /^Every month/ })).toBeChecked();
    await fits('cooking and shopping');
    await tap(page, 'Done');
    await fits('Month');
    await tab(page, 'Meals');
    await page.getByRole('group', { name: 'Which week' }).getByRole('button').last().click();
    await fits('the last week of the month');
    await tab(page, 'Us');
    await fits('Us');
    for (const name of ['Just me', ...(width < 1100 ? ['Food', 'Training'] : []), 'Kofi']) {
      await tap(page, name);
      await fits(name);
    }
    await tap(page, 'Just me');
    await tab(page, 'Train');
    await tap(page, 'Start workout');
    await fits('an exercise');
    await next(page, /Set 1 done/);
    await fits('a rest');
    await tap(page, 'Change weight or reps for the next set');
    await tap(page, 'Go hands-free');
    await fits('hands-free');
  });
}

// Two names, two exercises and two sets of buttons next to each other.
for (const [width, height, text] of [[320, 568, 100], [320, 568, 200], [390, 844, 100], [844, 390, 100], [1280, 800, 100]]) {
  test(`each their own version, ${width} wide with ${text}% text`, async ({ ama, kofi, server, open }) => {
    server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
    await bodyOnly(kofi);
    await kofi.api('PATCH', '/v1/me', { name: 'Nana Kwabena Asamoah-Boateng' });
    const page = await open(ama, { viewport: { width, height }, before: p => bigText(p, text) });
    const fits = async where => expect(await out(page), where).toEqual([]);
    await trainTogether(page);
    await fits('the options');
    if (width < 1100) await tap(page, 'Done');
    await fits('Train');
    await tap(page, 'Start workout');
    await fits('an exercise');
    if (width < 1100) {
      await tap(page, 'All exercises and sets');
      await fits('the list');
      await page.keyboard.press('Escape');
    }
    await tap(page, 'Go hands-free');
    await fits('before a set');
    await tap(page, 'More reps for Ama');
    await tap(page, 'Start now');
    await fits('a set');
  });
}

test('both figures stay big enough to follow in a browser with its bars', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
  await bodyOnly(kofi);
  const page = await open(ama, { viewport: { width: 402, height: 714 } });
  await trainTogether(page);
  await tap(page, 'Done');
  await tap(page, 'Start workout');
  await expect(page.locator('.p-figs .stage-fig')).toHaveCount(2);
  for (const fig of await page.locator('.p-figs .stage-fig').all()) expect((await fig.boundingBox()).height).toBeGreaterThan(80);
});

test.describe('from a picture', () => {
  test.use({ draws: true });
  for (const [width, height, text] of [[320, 568, 100], [320, 568, 200], [390, 844, 100], [390, 844, 200], [1280, 800, 100]]) {
    test(`figures and a recipe from a picture, ${width} wide with ${text}% text`, async ({ ama, server, open }) => {
      await ama.api('PATCH', '/v1/me', { draw_with: 'no' });
      const page = await open(ama, { viewport: { width, height }, before: p => bigText(p, text) }), long = 'Smokedandsaltedbarracudawithgroundnutsoup', box = page.getByRole('dialog').last();
      const fits = async where => expect(await out(page), where).toEqual([]);
      const dot = { name: 'lunch.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAE0lEQVR4nGO4eUkBK2KglwTU0gBlWCQBhzQyOQAAAABJRU5ErkJggg==', 'base64') };
      await tab(page, 'Meals');
      await page.getByRole('button', { name: 'Log lunch' }).filter({ visible: true }).first().click();
      await page.getByRole('radio', { name: /^Something else/ }).click();
      await page.getByLabel('What was it?').fill(long);
      await box.locator('.file input').setInputFiles(dot);
      await expect(page.getByRole('group', { name: 'Figures and recipes from a picture' })).toBeVisible();
      await page.getByRole('group', { name: 'Figures and recipes from a picture' }).scrollIntoViewIfNeeded();
      await fits('the question');
      server.painter.says = { food_in_picture: true, size_from: 'the fork', questions: ['How many eggs were there, and was the rice cooked with oil or only with water?'], foods: [{ name: long, grams: 1234, missing: [long, 'salad cream'], made_of: [{ id: 'eggs', grams: 1234 }] }, { name: 'Jollof rice', grams: 250, missing: [], made_of: [{ id: 'cooked_rice', grams: 250 }] }, { name: 'Cassava crisps', grams: 30, missing: [], made_of: [] }] };
      await tap(page, 'Yes, go ahead');
      await expect(page.getByText('What is in your picture')).toBeVisible();
      await fits('what is in it');
      await page.getByText('What is in your picture').evaluate(el => el.scrollIntoView());
      await unfold(page, 'Answer 1 question');
      await unfold(page, 'Type the figures yourself');
      await fits('the questions and the figures');
      await page.getByLabel('Is anything else different?').evaluate(el => el.scrollIntoView());
      await tap(page, 'Save');
      await page.locator(width < 1100 ? '.mrow.done .mrow-main' : '.b-col.today .b-cell.done .b-main').click();
      await expect(page.getByText('These figures are an estimate from your picture.')).toBeVisible();
      await fits('what they had');
      await page.getByRole('button', { name: 'Write the recipe' }).scrollIntoViewIfNeeded();
      server.painter.says = { food_in_picture: true, suits: 'main', minutes: 45, side: 'none', missing: [long, '1 tbsp soy sauce'], unsure: [`Whether there is ${long} in it.`], foods: [{ food: 'rice', amount: 1.5 }, { food: 'tomatoes', amount: 3 }], steps: [`Cook the ${long}.`, 'Cook the rice.'] };
      await tap(page, 'Write the recipe');
      await expect(page.getByText('Check this recipe before you cook it.')).toBeVisible();
      await fits('the recipe');
      await page.keyboard.press('Escape');
      await page.getByRole('alertdialog').getByRole('button', { name: 'Leave' }).click();
      await closeAll(page);
      await tap(page, 'Your own meals and foods');
      await tap(page, 'Add a meal');
      await tap(page, /^From a picture/);
      await fits('starting from a picture');
      server.painter.names = ['Fried plantain with shito and fried chicken wings', long, 'Waakye with stew, shito and fried fish'];
      await box.locator('.file input').setInputFiles(dot);
      await expect(page.getByRole('radio', { name: long })).toBeVisible();
      await fits('the names');
      await page.keyboard.press('Escape');
      await page.getByRole('alertdialog').getByRole('button', { name: 'Leave' }).click();
      await expect.poll(async () => { await page.keyboard.press('Escape'); return page.getByRole('dialog').count(); }).toBe(0);
      await tab(page, 'Today');
      await tap(page, 'Settings');
      await page.getByRole('button', { name: /^Meal pictures/ }).click();
      await fits('the switches');
    });
  }
});
