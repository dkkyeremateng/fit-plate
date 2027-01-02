// Signing in and out, making an account from a link, and your account.
import { call, why } from './api';
import { data, forget, signedInAs, sub } from './store.svelte';
import { drawer, WHO } from './drawings.svelte';
import { looker } from './estimates.svelte';
import { changeMe, refresh, sync, unsentWords } from './sync.svelte';
import { ask, closeAll, closeSheet, openSheet, toast, toTop, ui } from './ui.svelte';
import { loadReminders, stopHere } from './reminders.svelte';
import { stopTimers } from './workout.svelte';
import { forgetFood } from './food.svelte';
import { dropMine } from './mine';
import { checking } from './review.svelte';
import { dropPictures, isPicture, placeOf } from './photos';
import { view } from './session.svelte';
import { lookForUpdate } from './update.svelte';

const device = () => (navigator.userAgent.match(/iPhone|iPad|Android|Mac|Windows|Linux/)?.[0] || 'Browser') + (matchMedia('(display-mode: standalone)').matches ? ' app' : ' browser');
// Signs in or makes an account, then fetches everything.
async function startAs(path: string, body: object, done?: () => void) {
  const { user } = await call('POST', path, { ...body, device_name: device(), use_cookie: true });
  done?.();
  stopTimers();
  signedInAs(user);
  closeSheet('signin');
  toTop();
  navigator.storage?.persist?.(); // asks the phone not to clear unsent sets
  await refresh(true);
}
// These give back what went wrong, or nothing.
export async function signIn(email: string, password: string) {
  try { await startAs('/v1/auth/login', { email, password }); } catch (error: any) { return error.status === 0 ? 'No connection. You need to be online to sign in.' : why(error); }
  return '';
}
export const openSignIn = () => openSheet('signin', { title: 'Sign in again', close: 'Not now', pop: true });

/* ---- Joining ---- The code is after the #, so it never reaches the server's logs or a preview of the link in a chat. */
export const joining = $state<{ code: string; from: any; trouble: any }>({ code: '', from: null, trouble: null }); // from: who made the link, once the API says it works
const drop = () => { joining.code = ''; history.replaceState(history.state, '', '/'); };
export async function readLink() {
  const found = location.hash.match(/^#join=([\w-]{10,80})$/)?.[1];
  if (!found) return;
  if (data.me) {
    drop();
    return ask({ title: `You're signed in as ${data.me.name}`, body: 'This link makes an account for someone new, and still works. Send it to them, or sign out first to use it on this phone.', no: 'OK' });
  }
  Object.assign(joining, { code: found, from: null, trouble: null });
  try { joining.from = await call('POST', '/v1/auth/signup/check', { code: found }); } catch (error) { joining.trouble = error; }
}
addEventListener('hashchange', readLink);
export const leaveJoin = drop;
export const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
export async function join(who: { name: string; email: string; password: string; adult: boolean; agrees: boolean }) {
  try { await startAs('/v1/auth/signup', { code: joining.code, timezone: zone || 'Africa/Accra', ...who }, drop); } catch (error) { return why(error); }
  return '';
}

/* ---- What it keeps ---- Keep this true: change it whenever something new is saved, sent or shown to someone. */
// Drawings and estimates are only in it for who has them, or had them.
export function notes(): [string, string][] {
  const by = drawer() || (data.me?.draw_with === 'openai' ? WHO.openai : data.me?.draw_with === 'gemini' ? WHO.gemini : undefined);
  const looks = looker() || WHO[data.me?.estimate_with as keyof typeof WHO] as typeof WHO.gemini | undefined, gone = by || looks;
  return [
    ['What it keeps', 'Your name, email and time zone. Your equipment, plan, workouts and settings. Weights, waist measurements, walks, sleep, how you feel, soreness, stretches, rest days, when you want to train and on which days, notes and reminders, if you add them. For your meals: what you eat and avoid, the meals you want more often or never, your meal times, fasting hours, planned meals and when you eat out. For the market: what you ticked and added, how long food lasts in your kitchen, and whether you have a freezer. Meals and foods you add yourself, with a photo if you choose one. If you give them, also your answer to the health question, your sex, birth year, height, how active you are and your calorie target. The meals you log, with their pictures, the ones you skipped, when you finished eating if you fast and tell it, and if you had them with your partner. Pictures are made smaller, and where and when they were taken is left out.' + (by ? ' If you turn on meal drawings, also the drawings made from them.' : '') + (looks ? ' If you have figures estimated from a picture, that the entry is an estimate. The rest of the answer is not kept.' : '') + ' Your password is scrambled, so nobody can read it.'],
    ['What it uses them for', 'Making your workouts, planning and sizing your meals, and showing your progress. Your email is only for signing in. Nothing is sold or used for ads, and there are no trackers.'],
    ['Where it is', "On one server, and on the phones you sign in on. If you turn on reminders, Apple, Google or your browser's maker passes on an empty message that says nothing about you. Your phone then gets the words from the app's own server." + (by ? ` If you turn on meal drawings, a picture you add to a meal and the name you give that meal go to ${by.name}, which makes the drawing. Nothing else about you goes with them. ${by.name} says it keeps them for up to ${by.days} days to check for misuse, and doesn't train on them.` : '') + (looks ? ` If you turn on names, figures and recipes from pictures, the picture, the name of the meal and what you type to correct it go to ${looks.name} each time you ask for one. Nothing else about you goes with them, and it keeps them in the same way, for up to ${looks.days} days.` : '')],
    ['Who can see it', 'You. A partner too, but only if you link with one, and only what you switch on, a workout you choose to send, a meal you mark as had together, or a cheer. Of that meal they see the name and the time, its picture if you say so, and their part of the calories, protein, carbs and fat if you say you shared one plate. They never see your sleep, how you feel, soreness, rest days, notes, health answer, calories, the meals you skipped, or anything else you logged. If you both choose to share a kitchen, you both see the planned meals, when either of you eats out, the market list, the meals and foods either of you added, the portions of each side, which meals either of you wants more often or never, and when a meal does not suit one of you. If you ask to add a food or a meal for everyone, the person who checks it sees it with your name, but not your photo. Once it is added, everyone gets a copy without your name. Whoever looks after the server can get to the files on it. The person who invited you can see that their link was used, and nothing else.'],
    ['Deleting it', 'You can delete your account at any time, under Settings. Everything goes from the app straight away, apart from foods and meals of yours that were added for everyone. Those copies are without your name. ' + (gone ? `What ${gone.name} got goes there after those ${gone.days} days. ` : '') + 'Safety copies on the server can still have it until newer copies replace them.'],
    ['Questions', 'Ask the person who invited you.']
  ];
}
export const openPrivacy = () => openSheet('privacy', { title: 'What FitPlate keeps', pop: true });

/* ---- Your account ---- */
export function openAccount() {
  openSheet('account', { title: 'Settings' });
  loadReminders();
  lookForUpdate();
}
export const setZone = () => changeMe({ timezone: zone });
export const openName = () => openSheet('name', { title: 'Your name', close: 'Cancel', pop: true });
export function saveName(typed: string) {
  const name = typed.trim();
  if (!name) return toast('Enter a name');
  closeSheet('name');
  if (name === data.me!.name) return;
  changeMe({ name });
  toast('Name saved');
}
export async function savePassword(current_password: string, new_password: string) {
  try { await call('PUT', '/v1/me/password', { current_password, new_password }); } catch (error) { return why(error); }
  toast('Password changed. Other devices are signed out');
  return '';
}
// Takes this account off the phone.
function leavePhone() {
  stopHere().catch(error => console.warn('This phone kept its notification address', error));
  stopTimers();
  closeAll();
  const waiting = Object.entries(data.mealPics).filter(([, mark]) => isPicture(mark)).map(([id, mark]) => placeOf(id, mark));
  forget();
  forgetFood();
  checking.now = null;
  Promise.all([dropPictures(waiting), dropMine()]).catch(error => console.warn('Pictures of meals may still be on this phone', error));
  sub.signedOut = false;
  ui.tab = 'today';
  Object.assign(view, { label: null, again: false, setup: false });
  toTop();
}
export async function deleteAccount(password: string) {
  try { await call('POST', '/v1/me/delete', { password }); } catch (error) { return why(error); }
  leavePhone();
  toast('Your account is deleted');
  return '';
}
export async function signOut(everywhere: boolean) {
  await sync();
  const unsent = unsentWords(), under = !!data.draft;
  const leave = async () => {
    try {
      await call('POST', '/v1/auth/logout', { everywhere });
    } catch (error: any) {
      if (error.status !== 401) return toast(why(error)); // signing out offline would leave the sign-in open
    }
    leavePhone();
  };
  if (everywhere) return ask({
    title: 'Sign out on every device?', body: `You will have to sign in again on each one, and on this one.${unsent ? ` Not synced yet and will be lost: ${unsent}.` : ''}${under ? " You're in the middle of a workout. The sets so far are saved to your account, but it won't be in your history." : ''}`,
    yes: 'Sign out everywhere', no: 'Stay signed in', danger: true, onYes: leave
  });
  if (!unsent && !under) return leave();
  ask({ title: 'Sign out now?', body: unsent ? `Not synced yet and will be lost: ${unsent}.` : "You're in the middle of a workout. The sets so far are saved to your account, but it won't be in your history.", yes: 'Sign out', no: 'Stay signed in', danger: true, onYes: leave });
}
