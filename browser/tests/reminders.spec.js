import { account, expect, onPhone, openRow, openWorkout, says, tap, test } from '../fitplate.js';

// The test browsers can't reach a push service, so this phone makes up an address and nothing is ever sent.
const pushes = page => page.addInitScript(() => {
  let made = null;
  const say = answer => async () => answer;
  Object.defineProperty(window, 'Notification', { configurable: true, value: { permission: 'granted', requestPermission: say('granted') } });
  Object.defineProperty(window, 'PushManager', { configurable: true, value: class {} });
  const address = 'https://fcm.googleapis.com/fcm/send/made-up';
  const pushManager = { getSubscription: async () => made || (localStorage.getItem('test-push') && (made = { endpoint: address, unsubscribe })), subscribe: async () => { localStorage.setItem('test-push', '1'); return made = { endpoint: address, unsubscribe }; } };
  async function unsubscribe() { localStorage.removeItem('test-push'); made = null; }
  const container = navigator.serviceWorker || {};
  Object.defineProperty(container, 'ready', { configurable: true, get: say({ pushManager }) });
  Object.defineProperty(container, 'getRegistration', { configurable: true, value: say({}) });
  if (!navigator.serviceWorker) Object.defineProperty(navigator, 'serviceWorker', { configurable: true, value: Object.assign(container, { register: say({}), addEventListener() {} }) });
});

test('the kitchen reminder is its own choice, with its own time', async ({ ama, open }) => {
  let tried = '';
  const page = await open(ama, { serviceWorkers: 'block', before: async p => {
    await pushes(p);
    await p.route('**/v1/me/reminders/test**', r => { tried = new URL(r.request().url()).search; return r.fulfill({ status: 204 }); });
  } });
  await account(page);
  await openRow(page, 'Reminders');
  const kitchen = page.getByRole('switch', { name: /^Remind me what the kitchen needs/ }), workouts = page.getByRole('switch', { name: /^Remind me on workout days/ });
  await expect(kitchen).not.toBeChecked();
  await expect(page.getByLabel('Time in the evening')).toHaveCount(0);

  await kitchen.click();
  await says(page, 'The reminder is on');
  await expect(kitchen).toBeChecked();
  await expect(workouts).not.toBeChecked();
  await expect(page.getByLabel('Time in the evening')).toHaveValue('19:30');
  await page.getByLabel('Time in the evening').fill('20:15');
  await page.getByLabel('Time in the evening').blur();
  await says(page, 'Reminders saved');
  await page.getByRole('button', { name: 'Send a kitchen reminder now to try it' }).click();
  await says(page, 'Sent. It should show in a few seconds');
  expect(tried).toBe('?kind=kitchen');

  await workouts.click();
  await expect(page.getByLabel('Time', { exact: true })).toHaveValue('18:00');
  await page.reload();
  await account(page);
  await openRow(page, 'Reminders');
  await expect(kitchen).toBeChecked();
  await expect(workouts).toBeChecked();
  await expect(page.getByLabel('Time in the evening')).toHaveValue('20:15');

  await tap(page, 'Done');
  await expect(page.getByRole('button', { name: /^Reminders/ })).toContainText('Workouts 6:00 pm, kitchen 8:15 pm');
  await openRow(page, 'Reminders');
  await workouts.click();
  await says(page, 'The reminder is off on this phone');
  await expect(kitchen).toBeChecked();
  await kitchen.click();
  await expect(page.getByLabel('Time in the evening')).toHaveCount(0);
  await page.reload();
  await account(page);
  await openRow(page, 'Reminders');
  await expect(kitchen).not.toBeChecked();
  await expect(workouts).not.toBeChecked();
});

test('the workout and its reminder are at the same time, whichever one you change', async ({ ama, open }) => {
  await ama.api('PATCH', '/v1/meals/settings', { health_condition: false, hours: { workout: 330 } });
  const page = await open(ama, { serviceWorkers: 'block', before: pushes }), time = page.getByLabel('Time', { exact: true });
  await account(page);
  await openRow(page, 'Reminders');
  await page.getByRole('switch', { name: /^Remind me on workout days/ }).click();
  await says(page, 'The reminder is on');
  await expect(time).toHaveValue('05:30');
  await expect(page.getByText('Monday, Wednesday and Friday')).toBeVisible();
  await tap(page, 'Change the days you train');
  await page.getByRole('group', { name: 'Days you train' }).getByRole('button', { name: 'Saturday' }).click();
  await expect.poll(async () => (await ama.api('GET', '/v1/me/reminders')).days).toEqual([1, 3, 5, 6]);
  await page.getByRole('dialog', { name: 'Your plan' }).getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText('Monday, Wednesday, Friday and Saturday')).toBeVisible();
  await time.fill('06:10');
  await time.blur();
  await says(page, 'Reminders saved');
  await page.reload();
  await expect(page.locator('.tl.lift, .now-block.sky').first()).toContainText('6:10 am');
  await openWorkout(page);
  await tap(page, 'Change when you train');
  await page.getByRole('button', { name: 'Every day' }).click();
  await expect(page.getByText('Your reminder moves with it.')).toBeVisible();
  await time.fill('19:45');
  await tap(page, 'Save');
  await says(page, 'You usually train at 7:45 pm now');
  await page.keyboard.press('Escape');
  await account(page);
  await expect(page.getByRole('button', { name: /^Reminders/ })).toContainText('Workouts 7:45 pm');
  expect((await ama.api('GET', '/v1/me/reminders')).time).toBe('19:45');
});

test('a message shows what the server says, and always something', async ({ ama, open, browserName }) => {
  test.skip(browserName !== 'chromium', 'only there can a test look inside the service worker');
  const page = await open(ama);
  const worker = page.context().serviceWorkers()[0] || await page.context().waitForEvent('serviceworker');
  await onPhone(page);
  const arrives = notices => worker.evaluate(async notices => {
    const real = self.fetch;
    if (notices) self.fetch = async path => path === '/v1/me/reminders/now' ? Response.json({ notices }) : Promise.reject();
    const shown = [];
    self.registration.showNotification = async (title, { body, tag }) => { shown.push(`${tag}, ${title}: ${body}`); }; // the test browser never allows real ones
    const waits = [], event = new PushEvent('push');
    event.waitUntil = x => waits.push(x);
    self.dispatchEvent(event);
    await Promise.all(waits);
    self.fetch = real;
    return shown;
  }, notices);
  expect(await arrives(), 'nothing was sent, so the server has no words').toEqual(['reminder, A reminder from FitPlate: Your workouts and meals are in the app.']);
  expect(await arrives([{ kind: 'kitchen', title: "For tomorrow's cooking", body: 'Soak overnight: black-eyed peas.' }, { kind: 'workouts', title: "It's a workout day", body: 'Ready.' }]))
    .toEqual(["kitchen, For tomorrow's cooking: Soak overnight: black-eyed peas.", "workouts, It's a workout day: Ready."]);
  await page.context().setOffline(true);
  expect(await arrives()).toHaveLength(1);
});

test('the workout is at its place at once, before the reminders are here', async ({ ama, open }) => {
  let held = null, go = () => {};
  await ama.api('PUT', '/v1/training/plan/days', { days: [0, 2].map(n => (new Date().getUTCDay() + n) % 7 + 1).sort() }); // a rest day today
  const page = await open(ama, { serviceWorkers: 'block', before: pushes }), order = () => page.locator('.day-line .line > li').evaluateAll(list => list.map(x => x.className.match(/lift|meal/)?.[0]).filter(Boolean));
  await account(page);
  await openRow(page, 'Reminders');
  await page.getByRole('switch', { name: /^Remind me on workout days/ }).click();
  await says(page, 'The reminder is on');
  await page.getByLabel('Time', { exact: true }).fill('05:30');
  await says(page, 'Reminders saved');

  await page.route('**/v1/me/reminders', async r => { await held; await r.continue(); });
  held = new Promise(done => { go = done; });
  await page.reload();
  await expect(page.locator('.tl.lift')).toContainText('Rest day');
  const first = await order();
  expect(first[0]).toBe('lift');
  const answered = page.waitForResponse('**/v1/me/reminders');
  go();
  await answered;
  await page.waitForTimeout(200);
  expect(await order()).toEqual(first);
});
