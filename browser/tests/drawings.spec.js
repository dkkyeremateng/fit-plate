// Pictures of meals that become drawings: the question first, what is sent, what shows, and the ways back.
import { account, allMeals, closeAll, expect, openRow, tab, tap, test } from '../fitplate.js';

test.use({ draws: true });
const sheet = page => page.getByRole('dialog').last();
const logs = async who => (await who.api('GET', '/v1/meals/logs')).logs;
const DOT = { name: 'lunch.png', mimeType: 'image/png', buffer: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAgAAAAICAIAAABLbSncAAAAE0lEQVR4nGO4eUkBK2KglwTU0gBlWCQBhzQyOQAAAABJRU5ErkJggg==', 'base64') };
async function lunch(page, name) {
  await page.getByRole('button', { name: 'Log lunch' }).click();
  await page.getByRole('radio', { name: /^Something else/ }).click();
  await page.getByLabel('What was it?').fill(name);
  await sheet(page).locator('.file input').setInputFiles(DOT);
  await expect(sheet(page).getByAltText('What you had')).toBeVisible();
}
const shows = (place, what) => expect(place.locator('.dish.photo img')).toHaveAttribute('src', what === 'drawing' ? /\/drawing\?v=/ : /^blob:|\/photo\?v=/);
const ready = who => expect.poll(async () => (await logs(who)).map(l => l.drawing?.state)).toEqual(['ready']);

test('a picture becomes a drawing after they agree, and the photo is one tap away', async ({ ama, open, server }) => {
  const page = await open(ama), ask = page.getByRole('group', { name: 'Meal drawings' });
  await tab(page, 'Meals');
  await lunch(page, 'Wedding jollof');
  await expect(ask).toContainText('go to Google');
  await expect(ask).toContainText('up to 55 days');
  await ask.scrollIntoViewIfNeeded();
  await tap(page, 'Yes, draw them');
  await expect(ask).toBeHidden();
  await expect(sheet(page)).toContainText('After you save, your meal gets a drawing.');
  await tap(page, 'Save');
  await ready(ama);
  const sent = server.painter.got[0];
  expect(server.painter.got.length).toBe(1);
  expect(sent.store).toBe(false);
  expect(sent.input.map(x => x.type)).toEqual(['text', ...Array(7).fill('image')]);
  expect(sent.input[0].text).toContain('The person calls this meal: "Wedding jollof"');
  expect(sent.input[0].text).not.toContain(ama.name);
  // The app sees it without being opened again.
  const cell = page.locator('.board .today .bd').filter({ has: page.locator('.tock') });
  const arrives = () => expect.poll(async () => { await page.clock.fastForward(10_000); return cell.locator('img').getAttribute('src'); }).toContain('/drawing?v=');
  await arrives();
  await expect.poll(() => cell.locator('img').evaluate(img => img.naturalWidth)).toBe(560);
  // Its plate is as big as the ones we draw, and in the same place.
  for (const place of ['.mrow', '.board .bd']) {
    const plates = await page.locator(`${place} .dish:visible`).evaluateAll(all => all.map(dish => {
      const plate = dish.querySelector('img, circle[r="93"]')?.getBoundingClientRect(), box = dish.getBoundingClientRect();
      return plate && { img: !!dish.querySelector('img'), at: [plate.width, plate.height, plate.x - box.x, plate.y - box.y].map(n => n / box.width) };
    }).filter(Boolean));
    const ours = plates.find(x => !x.img).at, theirs = plates.find(x => x.img).at;
    ours.forEach((n, i) => expect(theirs[i]).toBeCloseTo(n, 1.7));
  }
  await page.locator('.mrow.done .mrow-main').click();

  const choice = sheet(page).getByRole('group', { name: 'What shows for this meal' });
  await shows(sheet(page).locator('.meal-top'), 'drawing');
  await choice.getByRole('button', { name: 'My photo' }).click();
  await expect(sheet(page).getByAltText('Your picture of Wedding jollof')).toBeVisible();
  await shows(cell, 'photo');
  await choice.getByRole('button', { name: 'Drawing' }).click();
  await shows(cell, 'drawing');
  const first = (await logs(ama))[0].drawing.tag;
  await tap(page, 'Draw it again');
  await expect(sheet(page)).toContainText('Your meal is being drawn.');

  await expect.poll(async () => (await logs(ama))[0].drawing.tag).not.toBe(first);
  await ready(ama);
  // Another change of the log leaves the drawing alone.
  await tap(page, 'Edit log');
  await sheet(page).getByLabel('What was it?').fill('Jollof at a wedding');
  await tap(page, 'Save changes');
  await expect.poll(async () => (await logs(ama))[0].name).toBe('Jollof at a wedding');
  await arrives();
  expect(server.painter.got.length).toBe(2);
});

test('someone who says no keeps photos, and can change their mind under Settings', async ({ ama, open, server }) => {
  const page = await open(ama);
  await tab(page, 'Meals');
  await lunch(page, 'Kenkey and fish');
  await tap(page, 'No, keep photos');
  await tap(page, 'Save');
  await expect.poll(async () => !!(await logs(ama))[0]?.photo).toBe(true);
  await page.locator('.mrow.done .mrow-main').click();
  await expect(sheet(page).getByAltText('Your picture of Kenkey and fish')).toBeVisible();
  await expect(sheet(page).getByText(/drawing/i)).toHaveCount(0);
  await closeAll(page);
  await tab(page, 'Today');
  await account(page);
  await openRow(page, 'What FitPlate keeps');
  await expect(sheet(page)).toContainText('go to Google, which makes the drawing');
  await page.keyboard.press('Escape');
  await openRow(page, 'Meal pictures');
  const on = sheet(page).getByRole('switch', { name: /^Turn my meal pictures into drawings/ });
  await expect(on).toHaveAttribute('aria-checked', 'false');

  await on.click();
  await expect.poll(async () => (await ama.api('GET', '/v1/me')).draw_with).toBe('gemini');
  await closeAll(page);
  expect(server.painter.got.length).toBe(0); // a photo from before is only sent when they ask for it
  await tab(page, 'Meals');
  await page.locator('.mrow.done .mrow-main').click();
  server.painter.wrong = true;
  await tap(page, 'Make a drawing of it');
  await expect.poll(async () => { await page.clock.fastForward(10_000); return sheet(page).getByText("The drawing didn't work this time").isVisible(); }).toBe(true);

  server.painter.wrong = false;
  server.problems = () => []; // the warning about that one belongs here
  await tap(page, 'Try again');
  await ready(ama);
});

test('a meal of the app uses the drawing it has, and sends nothing', async ({ ama, open, server }) => {
  await ama.api('PATCH', '/v1/me', { draw_with: 'gemini' });
  const page = await open(ama);
  await tab(page, 'Meals');
  await page.getByRole('button', { name: 'Log lunch' }).click();
  await sheet(page).locator('.file input').setInputFiles(DOT);
  await expect(sheet(page)).toContainText('Our drawing of this meal shows in your day.');
  await tap(page, 'Save');
  await expect.poll(async () => (await logs(ama))[0]?.drawn).toBe(true);
  await page.locator('.mrow.done .mrow-main').click();
  const top = sheet(page).locator('.meal-top');
  await expect(top.locator('.dish svg')).toBeVisible();
  await sheet(page).getByRole('group', { name: 'What shows for this meal' }).getByRole('button', { name: 'My photo' }).click();
  await expect(top.getByAltText(/^Your picture of/)).toBeVisible();
  expect(server.painter.got.length).toBe(0);
});

test('the photo of a meal of your own becomes a drawing too', async ({ ama, open, server }) => {
  await ama.api('PATCH', '/v1/me', { draw_with: 'gemini' });
  const page = await open(ama), own = async () => (await ama.api('GET', '/v1/meals')).own.meals[0];
  await tab(page, 'Meals');
  await tap(page, 'Your own meals and foods');
  await tap(page, 'Add a meal');
  await tap(page, 'Start from scratch');
  await sheet(page).getByLabel('What do you call it?').fill('Saturday waakye');
  await sheet(page).getByLabel('Add a food').fill('Onions');
  await sheet(page).getByRole('button', { name: 'Onions', exact: true }).click();
  await page.keyboard.type('2');
  await sheet(page).getByLabel('Steps').fill('Cook it all.');
  await sheet(page).getByLabel('Minutes to make').fill('35');
  await sheet(page).locator('.file input').setInputFiles(DOT);
  await expect(sheet(page)).toContainText('Google gets it if it draws the meal.');
  await tap(page, 'Save this meal');
  await expect.poll(async () => (await own())?.drawing?.state).toBe('ready');
  expect(server.painter.got[0].input[0].text).toContain('"Saturday waakye"');
  await page.reload();
  await tab(page, 'Meals');
  await allMeals(page);
  await page.locator('.library').getByRole('button', { name: /^Saturday waakye/ }).click();
  await shows(sheet(page).locator('.meal-top'), 'drawing');
  // Logged with a photo later, it uses the same drawing.
  await closeAll(page);
  await page.getByRole('button', { name: 'Log lunch' }).click();
  await page.getByRole('radio', { name: /^Something else/ }).click();
  await sheet(page).getByRole('combobox').first().selectOption({ label: 'Saturday waakye' });
  await sheet(page).locator('.file input').setInputFiles(DOT);
  await tap(page, 'Save');
  await ready(ama);
  expect(server.painter.got.length).toBe(1);
});

test('without the switch for this person, nothing is offered', async ({ kofi, open, server }) => {
  const page = await open(kofi);
  await tab(page, 'Meals');
  await lunch(page, 'Banku');
  await expect(page.getByRole('group', { name: 'Meal drawings' })).toHaveCount(0);
  await tap(page, 'Save');
  await expect.poll(async () => !!(await logs(kofi))[0]?.photo).toBe(true);
  await tab(page, 'Today');
  await account(page);
  await expect(page.getByRole('button', { name: /^Your plan/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Meal pictures/ })).toHaveCount(0);
  await openRow(page, 'What FitPlate keeps');
  await expect(sheet(page)).not.toContainText('makes the drawing');
  expect(server.painter.got.length).toBe(0);
});
