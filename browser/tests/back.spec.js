// The back button of the phone. It has to close what is on top, and never the whole app by surprise.
import { back, expect, question, tab, tap, test } from '../fitplate.js';

test('Back closes the account and goes back to the first page', async ({ ama, open }) => {
  const page = await open(ama);
  await tap(page, 'Settings');
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await back(page);
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  await tab(page, 'You');
  await expect(page.getByRole('heading', { name: 'Your progress', level: 1 })).toBeVisible();
  await back(page);
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
});

test('the installed Android app asks before it closes', async ({ ama, open }, { project }) => {
  test.skip(project.name !== 'android', 'An iPhone has no back button.');
  const page = await open(ama, { before: p => p.addInitScript(() => { // as when it is opened from the Home Screen
    const real = window.matchMedia.bind(window);
    window.matchMedia = q => q === '(display-mode: standalone)' ? { matches: true, media: q, addEventListener() {}, removeEventListener() {} } : real(q);
  }) });
  await page.getByRole('heading', { level: 1 }).click(); // any tap
  for (let times = 0; times < 2; times++) { // the same question every time
    await back(page);
    await expect(question(page)).toContainText('Close FitPlate?');
    await question(page).getByRole('button', { name: 'Stay' }).click();
    await expect(question(page)).toBeHidden();
  }
  await tab(page, 'You'); // and the same after visiting another page
  await back(page);
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  await back(page);
  await expect(question(page)).toContainText('Close FitPlate?');
});

test('a wrong count of steps after a reload never leaves the app', async ({ ama, open }) => {
  const page = await open(ama);
  await page.evaluate(() => history.replaceState({ steps: 1 }, '')); // what a reload in the middle of opening something can leave
  await page.reload();
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  await page.waitForTimeout(300);
  expect(page.url()).toContain('127.0.0.1');
  await tap(page, 'Settings');
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
  await back(page);
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeHidden();
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
});
