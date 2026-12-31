import { account, expect, leavePlayer, next, openRow, password, question, says, signIn, tap, test } from '../fitplate.js';

test('a wrong password, then the right one', async ({ ama, open }) => {
  const page = await open(ama, { signIn: false });
  await page.getByLabel('Email').fill(ama.email);
  await page.getByLabel('Password').fill('not the password');
  await tap(page, 'Sign in');
  await expect(page.getByRole('alert')).not.toBeEmpty();
  await signIn(page, ama);
});

test('signing out leaves nothing on the phone', async ({ ama, open }) => {
  const page = await open(ama);
  await account(page);
  await tap(page, 'Sign out');
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter(k => k.startsWith('fitplate')))).toEqual([]);
  await page.reload();
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
});

test('signing out in the middle of a workout asks first', async ({ ama, open }) => {
  const page = await open(ama);
  await tap(page, 'Start workout');
  await next(page, 'Set 1 done');
  await leavePlayer(page);
  await account(page);
  await tap(page, 'Sign out');
  await expect(question(page)).toContainText("You're in the middle of a workout");
  await question(page).getByRole('button', { name: 'Stay signed in' }).click();
  await expect(page.getByRole('heading', { name: 'Settings', exact: true })).toBeVisible();
});

test('changing the password signs out other devices', async ({ ama, open }) => {
  const page = await open(ama), other = await open(ama);
  await account(page);
  await openRow(page, 'Change your password');
  await page.getByLabel('Password now').fill(password);
  await page.getByLabel('New password').fill('another long one 2');
  await tap(page, 'Change password');
  await says(page, 'Password changed');
  await other.reload();
  await expect(other.getByText('Sign in again to sync. Your sets are safe on this phone.')).toBeVisible();
});

test('new equipment changes the weights, and offers new workouts', async ({ ama, open }) => {
  const page = await open(ama);
  await account(page);
  await openRow(page, 'Your equipment');
  const gear = page.getByRole('dialog').last();
  await gear.getByRole('checkbox', { name: /band/i }).click();
  await gear.getByRole('button', { name: 'Set weights' }).click();
  await gear.getByLabel('Weights of one dumbbell, in kg').fill('4, 8 and 12');
  await gear.getByRole('button', { name: 'Save equipment' }).click();
  await expect(question(page)).toContainText('Make new workouts?');
  await question(page).getByRole('button', { name: 'Not now' }).click();
  expect((await ama.api('GET', '/v1/me/equipment')).dumbbell_weights_kg).toEqual([4, 8, 12]);
});
