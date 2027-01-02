// The screen while the app opens.
import { expect, onPhone, password, test } from '../fitplate.js';

const splash = page => page.locator('#splash');

test('a slow first visit shows that the app is opening', async ({ ama, open }) => {
  let go;
  const held = new Promise(done => { go = done; });
  const page = await open(ama, { signIn: false, serviceWorkers: 'block' });
  await page.route('**/build/app.js', async route => { await held; await route.continue(); });
  await page.reload({ waitUntil: 'commit' });
  await expect(splash(page)).toContainText('Opening FitPlate');
  await expect(splash(page).getByText('The first time takes a moment.')).toBeVisible();
  await page.waitForTimeout(1000);
  go();
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect(splash(page)).toBeHidden();
});

test('it says when the app could not be fetched', async ({ ama, open, wrong }) => {
  let down = true;
  const page = await open(ama, { signIn: false, serviceWorkers: 'block', before: page => page.route('**/build/app.js', route => down ? route.abort() : route.continue()) });
  await expect(splash(page)).toContainText("FitPlate couldn't open");
  await expect(splash(page)).toContainText('Check your connection, then try again.');
  down = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await expect(page.getByLabel('Email')).toBeVisible();
  await expect(splash(page)).toBeHidden();
  wrong.splice(0); // the browser says it couldn't fetch a file
});

test('a new phone waits for everything, and nothing under it can be used', async ({ ama, open }) => {
  let go;
  const held = new Promise(done => { go = done; });
  const page = await open(ama, { signIn: false, serviceWorkers: 'block', before: page => page.route('**/v1/training/plan', async route => { await held; await route.continue(); }) });
  await page.getByLabel('Email').fill(ama.email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(splash(page)).toContainText('Getting your things');
  await expect(splash(page)).toBeVisible();
  await expect(page.locator('#app')).toHaveAttribute('inert'); // nothing under it can be used
  go();
  await expect(splash(page)).toBeHidden();
  await expect(page.locator('#app')).not.toHaveAttribute('inert');
  await expect(page.locator('#top').getByText(/^Good /)).toBeVisible();
});

test('once the app is on the phone it opens at once, and a reload shows nothing in between', async ({ ama, open }, { project }) => {
  const page = await open(ama, { clock: false }); // about what is really drawn
  await onPhone(page);
  await page.addInitScript(() => {
    window.seen = { words: false };
    new PerformanceObserver(list => { window.seen.drawn ??= list.getEntries()[0].startTime; }).observe({ type: 'paint', buffered: true });
    new MutationObserver(() => { if (document.getElementById('app')) window.seen.app ??= performance.now(); }).observe(document, { childList: true, subtree: true });
    const look = () => {
      const words = document.querySelector('#splash > div');
      window.seen.words ||= !!words && getComputedStyle(words).display !== 'none' && getComputedStyle(words).opacity !== '0';
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.reload();
  await expect(page.locator('#top').getByText(/^Good /)).toBeVisible();
  await expect(splash(page)).toBeHidden();
  await expect(page.locator('.dish svg').first()).toBeVisible();
  expect(await page.evaluate(() => window.seen.words)).toBe(false);
  if (project.name === 'android') { // other browsers may draw the plain ground first
    await expect.poll(() => page.evaluate(() => window.seen.drawn)).toBeGreaterThan(0);
    const { app, drawn } = await page.evaluate(() => window.seen);
    expect(app).toBeGreaterThan(0);
    expect(drawn).toBeGreaterThan(app);
  }
  expect(await page.evaluate(() => 'first' in document.documentElement.dataset)).toBe(false);
});

test('the words of a slow opening are never on top of the page', async ({ ama, open }) => {
  let go;
  const held = new Promise(done => { go = done; });
  const page = await open(ama, { serviceWorkers: 'block' }), words = page.locator('#splash > div');
  await page.route('**/build/app.js', async route => { await held; await route.continue(); });
  await page.reload({ waitUntil: 'commit' });
  await expect(words).toHaveCSS('opacity', '1');
  await page.evaluate(() => {
    window.both = false;
    const look = () => { window.both ||= !!document.querySelector('#app h1') && getComputedStyle(document.querySelector('#splash > div')).display !== 'none'; requestAnimationFrame(look); };
    requestAnimationFrame(look);
  });
  go();
  await expect(page.locator('#top').getByText(/^Good /)).toBeVisible();
  await expect(splash(page)).toBeHidden();
  expect(await page.evaluate(() => window.both)).toBe(false);
});
