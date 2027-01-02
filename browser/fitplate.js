// What every test uses: its own server and database, a phone, and a way to put earlier workouts in.
import { test as base, expect } from '@playwright/test';
import { execFileSync, spawn } from 'node:child_process';
import { copyFileSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createServer as createPainter } from 'node:http';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export { expect };
export const MADE = fileURLToPath(new URL('.made', import.meta.url));
export const PROGRAM = join(MADE, 'fitplate'), START = join(MADE, 'start.db');
export const password = 'long enough 1';

// A time zone where it is about midday now, so no test runs across midnight. Chosen once for all workers, because the hour can change during a run.
const ahead = 12 - new Date().getUTCHours();
export const zone = process.env.TEST_ZONE ||= ahead ? `Etc/GMT${ahead > 0 ? '-' : '+'}${Math.abs(ahead)}` : 'UTC';

export const run = (db, args, input) => execFileSync(PROGRAM, args, { env: { ...process.env, FITPLATE_DB: db }, input, encoding: 'utf8' });

const freePort = () => new Promise((yes, no) => {
  const s = createServer().once('error', no).listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => yes(port)); });
});

// Stands in for the service that draws meals and looks at pictures of them. It always draws one of our own drawings, and says what is in `says`, or for a name what is in `names`, and for the words for a plate what is in `plate`. `got` has what it was sent. It answers once `after` is done.
async function startPainter() {
  const painter = { got: [], wrong: false, says: null, names: [], plate: [], after: null }, drawing = readFileSync(new URL('../internal/draw/style/2.jpg', import.meta.url)).toString('base64');
  const service = createPainter((request, answer) => {
    let sent = '';
    request.on('data', part => { sent += part; }).on('end', async () => {
      await painter.after;
      painter.got.push(JSON.parse(sent));
      if (painter.wrong) { answer.statusCode = 400; answer.end('{}'); return; }
      const { type, schema } = painter.got.at(-1).response_format, words = type === 'text', says = schema?.properties.names ? { food_in_picture: painter.names.length > 0, names: painter.names } : schema?.properties.plate && !schema.properties.steps ? { food_in_picture: painter.plate.length > 0, plate: painter.plate } : painter.says;
      answer.end(JSON.stringify({ steps: [{ type: 'model_output', content: [words ? { type: 'text', text: JSON.stringify(says) } : { type: 'image', mime_type: 'image/jpeg', data: drawing }] }] }));
    });
  });
  await new Promise(yes => service.listen(0, '127.0.0.1', yes));
  return Object.assign(painter, { env: { PICTURE_SERVICE: 'gemini', GEMINI_API_KEY: 'pretend', PICTURE_TEST_ADDR: `http://127.0.0.1:${service.address().port}` }, off: () => service.close() });
}

async function startServer(more = {}) {
  const folder = mkdtempSync(join(tmpdir(), 'fitplate-')), db = join(folder, 'test.db'), port = await freePort(), url = `http://127.0.0.1:${port}`;
  copyFileSync(START, db);
  let log = '';
  const child = spawn(PROGRAM, ['serve'], { env: { ...process.env, GEMINI_API_KEY: '', OPENAI_API_KEY: '', ...more, FITPLATE_DB: db, FITPLATE_ADDR: `127.0.0.1:${port}` } });
  child.stderr.on('data', words => { log += words; });
  const over = new Promise(yes => child.once('exit', yes));
  for (let tries = 0; ; tries++) {
    if (await fetch(`${url}/healthz`).then(r => r.ok, () => false)) break;
    if (tries > 100 || child.exitCode !== null) throw new Error(`The server didn't start:\n${log}`);
    await new Promise(yes => setTimeout(yes, 50));
  }
  return {
    url, run: (...args) => run(db, args), problems: () => log.split('\n').filter(l => /"level":"(ERROR|WARN)"/.test(l)),
    async off() { child.kill(); await over; },
    async stop() { child.kill(); await over; rmSync(folder, { recursive: true, force: true }); }
  };
}

// Someone's account through the API, for what happened before the test and to check what was saved.
async function person(url, name) {
  const send = async (method, path, body, token) => {
    const r = await fetch(url + path, { method, headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) }, body: body && JSON.stringify(body) });
    const text = await r.text();
    if (!r.ok) throw new Error(`${method} ${path}: ${r.status} ${text}`);
    return text ? JSON.parse(text) : null;
  };
  const email = `${name.toLowerCase()}@example.com`, { token } = await send('POST', '/v1/auth/login', { email, password, device_name: 'Test' });
  const api = (method, path, body) => send(method, path, body, token);
  return {
    name, email, api,
    // did(4, 'A', { goblet_squat: [20, 12] }): three sets of 12 at 20 kg, four days ago. Use null for body weight.
    async did(ago, label, lifts, felt) {
      const at = Date.now() - ago * 864e5, id = randomUUID();
      await api('PUT', `/v1/workouts/${id}`, {
        revision: 1, label, status: 'finished', started_at: new Date(at - 18e5).toISOString(), finished_at: new Date(at).toISOString(),
        exercises: Object.entries(lifts).map(([exercise_id, [weight_kg, reps, target_reps = reps]]) => ({ exercise_id, ...(felt && { felt }), sets: Array.from({ length: 3 }, () => ({ weight_kg, reps, target_reps })) }))
      });
      return id;
    },
    history: async () => (await api('GET', '/v1/workouts?limit=20')).workouts
  };
}

// Anything that goes wrong on the page fails the test, even when the screen looks right.
// Requests that fail are fine: offline, a wrong password, or a picture that was still on its way. Files that are missing are caught below.
const OFFLINE = /Failed to load resource|FetchEvent\.respondWith received an error|Cannot load \S+\/moves\//;
function watchPage(page, wrong) {
  page.on('pageerror', error => wrong.push(error.stack || error.message));
  page.on('console', m => { if (m.type() === 'error' && !OFFLINE.test(m.text())) wrong.push(m.text()); });
  page.on('response', r => { if (r.status() >= (r.url().includes('/v1/') ? 500 : 400)) wrong.push(`${r.status()} ${r.url()}`); });
}

export const test = base.extend({
  draws: [false, { option: true }], // test.use({ draws: true }) has a service that draws meals, as server.painter
  server: async ({ draws }, use) => {
    const painter = draws ? await startPainter() : null, server = Object.assign(await startServer(painter?.env), { painter });
    await use(server);
    painter?.off();
    const problems = server.problems();
    await server.stop();
    expect(problems, 'problems in the log of the server').toEqual([]);
  },
  // Ama logs by hand without a warm-up, unless a test turns those on.
  ama: async ({ server }, use) => {
    const ama = await person(server.url, 'Ama');
    await ama.api('PATCH', '/v1/me', { warm_up: false, follow_along: false, cool_down: false });
    await use(ama);
  },
  kofi: async ({ server }, use) => {
    const kofi = await person(server.url, 'Kofi');
    await kofi.api('PATCH', '/v1/me', { warm_up: false, follow_along: false, cool_down: false });
    await use(kofi);
  },
  wrong: async ({}, use) => {
    const wrong = [];
    await use(wrong);
    expect(wrong, 'errors on the page').toEqual([]);
  },
  // open(ama) is the app on that person's own phone, signed in.
  open: async ({ browser, server, wrong, contextOptions }, use) => {
    const phones = [];
    await use(async (who, { before, signIn: go = true, clock = true, ...more } = {}) => {
      const context = await browser.newContext({ ...contextOptions, ...more });
      phones.push(context);
      const page = await context.newPage();
      watchPage(page, wrong);
      if (clock) await page.clock.install(); // it runs as usual, and tests can skip ahead. Its frames and the times of events are made up too
      await before?.(page);
      await page.goto(server.url);
      if (go) await signIn(page, who);
      return page;
    });
    for (const phone of phones) await phone.close();
  }
});

export async function signIn(page, who) {
  await page.getByLabel('Email').fill(who.email);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('#top').getByText(new RegExp(`^Good (morning|afternoon), ${who.name}$`))).toBeVisible();
  await expect(page.locator('.tl.meal, .now-block.tang, .panel-card').first()).toBeVisible(); // the day and its meals
}

/* ---- What people tap ---- */
export const tap = (page, name, exact = true) => page.getByRole('button', { name, exact }).click();
export const tab = (page, name) => page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name }).click();
export const says = (page, words) => expect(page.getByRole('status').filter({ hasText: words })).toBeVisible();
// The app itself is on the phone now. `ready` comes a moment before it answers for this page, and the browser sometimes cancels a reload in between.
export const onPhone = page => page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
export const account = page => tap(page, 'Settings');
// What they had, chosen from our meals by its name.
export async function choose(page, name) {
  const sheet = page.getByRole('dialog').last();
  await sheet.getByLabel('What was it?').fill(name);
  await sheet.getByRole('group', { name: 'Meals with that name' }).getByRole('button').first().click();
  await expect(sheet.getByRole('button', { name: /^Choose something else than/ })).toBeVisible();
}
// Opens a row that is folded away.
export const unfold = (page, words) => page.getByRole('dialog').last().locator('summary').filter({ hasText: words }).click();
// Every meal there is: a page of its own on a phone.
export const allMeals = page => page.getByRole('button', { name: /^All \d+ meals/ }).click();
// Closes every sheet, from the top one down.
export async function closeAll(page) {
  const open = page.getByRole('dialog');
  for (let n; (n = await open.count());) { await page.keyboard.press('Escape'); await expect.poll(() => open.count()).toBeLessThan(n); }
}
export const openRow = (page, name) => page.getByRole('button', { name: new RegExp(`^${name}`) }).last().click(); // a row with a few words under its name
export const setsDone = (page, n, of = 12) => expect(page.getByRole('img', { name: `${n} of ${of} sets done` })).toBeVisible();
// In the player, the whole workout and the ways out are one tap away.
export async function session(page, name) {
  await tap(page, 'All exercises and sets');
  if (name) await page.getByRole('dialog', { name: 'This workout' }).getByRole('button', { name, exact: true }).click();
}
export const leavePlayer = page => page.getByRole('button', { name: /^Back to today/ }).click();
// The workout on Today opens with its steps, and with the other choices for today.
export const openWorkout = page => page.locator('.tl.lift .tl-main, .now-block.sky .now-top').first().click();
// The app opens on Today. The steps, options and offers of a workout are under Train.
export async function openTrain(open, who, more) {
  const page = await open(who, more);
  await tab(page, 'Train');
  return page;
}
export const dock = page => page.getByRole('region', { name: 'Next step' });
export const card = (page, heading) => page.locator('section').filter({ has: page.getByRole('heading', { name: heading, exact: true }) }).last();
export const question = page => page.getByRole('alertdialog');
// The app ignores a second tap on the bar at the bottom for a moment, so that one tap never counts twice.
export async function next(page, name) {
  await page.clock.fastForward(500);
  await dock(page).getByRole('button', { name }).click();
}
// The back button of the phone. The app needs a moment after something opened, far less than a person does.
export async function back(page) {
  await page.waitForTimeout(100);
  await page.goBack();
}
// Ticks every set of the workout by hand, and leaves it ready to finish.
export async function everySet(page) {
  const go = dock(page).getByRole('button', { name: /^(Set \d done|Start set \d|Next exercise)/ }), end = dock(page).getByRole('button', { name: 'Finish workout' });
  while (!await end.isVisible()) {
    await go.click();
    await page.clock.fastForward(500);
  }
}
// Someone's plan with body weight only, which each person sets for themselves.
export async function bodyOnly(who) {
  const wishes = { goal: 'stay_fit', minutes: 30, workouts_a_week: 3, experience: 'new', leave_out: [], bodyweight_only: true };
  const { workouts } = await who.api('POST', '/v1/training/plan/drafts', wishes);
  await who.api('PUT', '/v1/training/plan', { ...wishes, workouts: workouts.map(w => ({ label: w.label, exercises: w.exercises.map(({ exercise_id, sets }) => ({ exercise_id, sets })) })) });
}
// Leaves the options of the workout open.
export async function trainTogether(page) {
  await tab(page, 'Train');
  if (await page.getByRole('group', { name: 'Who is training' }).count() === 0) await page.locator('.hero-links .only-narrow').click();
  await page.getByRole('group', { name: 'Who is training' }).getByRole('button', { name: 'Together' }).click();
}
