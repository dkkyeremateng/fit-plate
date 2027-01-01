// A friend's first minutes: a link, their own account, a few questions, and the first workout.
import { account, back, expect, leavePlayer, next, openRow, password, question, says, session, tab, tap, test } from '../fitplate.js';

const invite = async (ama, label = '') => { const { code } = await ama.api('POST', '/v1/invites', { label }); return `/#join=${code}`; };
const newPhone = { before: null, signIn: false };
async function fill(page, name, email) {
  await page.getByLabel('Your first name').fill(name);
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password, at least 10 characters').fill(password);
  for (const words of ["I'm 18 or over", /^I agree/]) if (!await page.getByRole('checkbox', { name: words }).isChecked()) await page.getByText(words).click();
  await tap(page, 'Make my account');
}
const step = (page, name) => expect(page.getByRole('heading', { level: 1, name })).toBeVisible();

test('from a link to a first workout', async ({ ama, server, open }) => {
  const hers = await open(ama, { before: page => page.addInitScript(() => {
    Object.defineProperty(navigator, 'share', { value: undefined });
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: async words => { window.copied = words; } } });
  }) });
  await account(hers);
  await hers.getByRole('button', { name: /^Invite friends/ }).click();
  await hers.getByLabel('Who is it for?').fill('Esi from work');
  await tap(hers, 'Make a link');
  await expect(hers.getByText('Not used yet. Works until')).toBeVisible();
  await tap(hers, 'Copy link');
  await says(hers, 'Link copied');
  const link = await hers.evaluate(() => window.copied);

  const page = await open(null, newPhone);
  await page.goto(link);
  await expect(page.getByText('Ama invited you')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Make your account' })).toBeVisible();
  await tap(page, 'What FitPlate keeps, and who can see it');
  await expect(page.getByRole('dialog')).toContainText('Whoever looks after the server can get to the files on it');
  await tap(page, 'Close');
  await fill(page, 'Esi', 'esi@example.com');
  await step(page, 'Your equipment');
  expect(new URL(page.url()).hash).toBe('');
  await expect(page.getByRole('navigation', { name: 'Main' })).toBeHidden();
  await page.getByRole('checkbox', { name: /dumbbells/i }).click();
  await page.getByRole('button', { name: 'Set weights' }).click();
  await tap(page, 'Continue');
  await expect(page.getByRole('alert')).toContainText('List the dumbbell weights you have');
  await page.getByLabel('Weights of one dumbbell, in kg').fill('5, 10');
  await tap(page, 'Continue');
  await step(page, 'Your training');
  await page.getByRole('button', { name: '30', exact: true }).click();
  await tap(page, 'Make my workouts');
  await step(page, 'Your workouts');

  // Back goes one step back, and the answers stay.
  await back(page);
  await step(page, 'Your training');
  await expect(page.getByRole('button', { name: '30', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await back(page);
  await step(page, 'Your equipment');
  await expect(page.getByLabel('Weights of one dumbbell, in kg')).toHaveValue('5, 10');
  await tap(page, 'Continue');
  await tap(page, 'Make my workouts');
  await step(page, 'Your workouts');
  await tap(page, 'Try other exercises');
  await tap(page, 'Use these workouts');
  await expect(page.getByRole('heading', { name: 'Put FitPlate on your phone' })).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await expect(page.getByText(/^Good (morning|afternoon), Esi$/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => history.state?.steps || 0)).toBe(0); // closing takes a step back in the browser, and that cancels a reload
  await page.reload();
  await tap(page, 'Start workout');
  await expect(page.getByRole('region', { name: 'Next step' })).toBeVisible();

  await tap(hers, 'Done');
  await hers.getByRole('button', { name: /^Invite friends/ }).click();
  await expect(hers.getByRole('dialog').last()).toContainText('Esi from work');
  await expect(hers.getByText('Joined today')).toBeVisible();
  const again = await open(null, newPhone);
  await again.goto(server.url + new URL(link).hash.replace('#', '/#'));
  await expect(again.getByRole('alert')).toContainText("This link doesn't work any more");
  await tap(again, 'I already have an account');
  await expect(again.getByRole('button', { name: 'Sign in' })).toBeVisible();
});

test('one link for a group', async ({ ama, server, open }) => {
  const hers = await open(ama);
  await account(hers);
  await hers.getByRole('button', { name: /^Invite friends/ }).click();
  await hers.getByLabel('Who is it for?').fill('Gym group');
  await hers.getByRole('group', { name: 'How many people can join?' }).getByRole('button', { name: '5', exact: true }).click();
  await expect(hers.getByText('Anyone who gets this link can join until it is full')).toBeVisible();
  await expect(hers.getByLabel('Who is it for?')).toHaveValue('Gym group');
  await tap(hers, 'Make a link');
  await expect(hers.getByText('0 of 5 joined. Works until')).toBeVisible();
  const code = await hers.evaluate(() => Object.values(JSON.parse(localStorage[Object.keys(localStorage).find(k => k.endsWith(':own'))]).linkCodes)[0]);
  for (const name of ['Esi', 'Yaw']) {
    const page = await open(null, newPhone);
    await page.goto(`${server.url}/#join=${code}`);
    await fill(page, name, `${name.toLowerCase()}@example.com`);
    await step(page, 'Your equipment');
  }
  await tap(hers, 'Done');
  await hers.getByRole('button', { name: /^Invite friends/ }).click();
  await expect(hers.getByText('2 of 5 joined. Works until')).toBeVisible();
  await expect(hers.getByRole('button', { name: 'Copy link' })).toBeVisible(); // it can still be sent
  await expect(hers.getByText('Esi')).toHaveCount(0);
  await tap(hers, 'Cancel the link for Gym group');
  await expect(question(hers)).toContainText('Anyone who already joined keeps their account');
  await question(hers).getByRole('button', { name: 'Cancel link' }).click();
  await expect(hers.getByText('Gym group')).toHaveCount(0);
});

test('without equipment, and carrying on after leaving halfway', async ({ ama, server, open }) => {
  const page = await open(null, newPhone);
  await page.goto(server.url + await invite(ama));
  await fill(page, 'Esi', 'ama@example.com');
  await expect(page.getByRole('alert')).toContainText('There is already an account with that email');
  await expect(page.getByLabel('Your first name')).toHaveValue('Esi');
  await fill(page, 'Esi', 'esi@example.com');
  await step(page, 'Your equipment');
  await tap(page, 'Continue');
  await step(page, 'Your training');
  await page.reload();
  await step(page, 'Your equipment');
  await tap(page, 'Sign out');
  await page.getByLabel('Email').fill('esi@example.com');
  await page.getByLabel('Password').fill(password);
  await tap(page, 'Sign in');
  await step(page, 'Your equipment');
  await tap(page, 'Continue');
  await tap(page, 'Make my workouts');
  await tap(page, 'Use these workouts');
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  await expect(page.getByText('Make new workouts?')).toHaveCount(0);
});

test('a link on a phone that is already signed in', async ({ ama, kofi, server, open }) => {
  const link = await invite(ama), page = await open(kofi);
  await page.evaluate(to => { location.href = to; }, link);
  await expect(question(page)).toContainText("You're signed in as Kofi");
  await question(page).getByRole('button', { name: 'OK' }).click();
  await expect(page.getByRole('button', { name: 'Start workout' })).toBeVisible();
  await account(page);
  await expect(page.getByRole('button', { name: /^Invite friends/ })).toHaveCount(0); // only for the first account
  const other = await open(null, newPhone);
  await other.goto(server.url + link);
  await expect(other.getByText('Ama invited you')).toBeVisible(); // it wasn't used up
});

test('deleting an account, and what a partner keeps', async ({ ama, kofi, server, open }) => {
  server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
  const page = await open(kofi);
  await tab(page, 'Train');
  await tap(page, 'By hand');
  await page.getByRole('group', { name: 'Who is training' }).getByRole('button', { name: 'Together' }).click();
  await tap(page, 'Done');
  await tap(page, 'Start workout');
  await next(page, 'Kofi: Set 1 done');
  const his = await open(ama);
  await ama.did(1, 'A', { goblet_squat: [9, 11, 10] });
  await account(his);
  await tap(his, 'Delete your account');
  await his.getByLabel('Your password').fill('not the password');
  await tap(his, 'Delete my account');
  await expect(his.getByRole('alert').filter({ hasText: "isn't right" })).toBeVisible();
  await his.getByLabel('Your password').fill(password);
  await tap(his, 'Delete my account');
  await says(his, 'Your account is deleted');
  expect(await his.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fitplate')))).toEqual([]);
  expect(await his.content()).not.toContain(ama.email);
  await his.getByLabel('Email').fill(ama.email);
  await his.getByLabel('Password').fill(password);
  await tap(his, 'Sign in');
  await expect(his.getByRole('alert')).toContainText("don't match");
  // Kofi was in the middle of a workout with her. The sets done so far are kept.
  await page.reload();
  await session(page, 'Finish workout');
  await question(page).getByRole('button', { name: 'Finish workout' }).click();
  await expect.poll(async () => (await kofi.history())[0]?.exercises.map(e => e.sets.length)).toEqual([1]);
  await tab(page, 'You');
  await expect(page.getByRole('button', { name: /^Link a partner/ })).toBeVisible();
});
