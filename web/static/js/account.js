// Signing in and out, and your account.
import { call, why } from './api.js';
import { state, sub, forget, signedInAs } from './store.js';
import { changeMe, refresh, sync, unsentWords } from './sync.js';
import { $, act, actions, ask, button, choice, closeSheet, esc, fillSheet, openSheet, toast } from './ui.js';
import { gearRowHTML, onGear } from './gear.js';
import { partnerRowHTML } from './partner.js';
import { loadReminders, remindersHTML, stopHere } from './reminders.js';
import { invitesRowHTML } from './invites.js';
import { view } from './session.js';
import { app } from './hub.js';

/* ---- Sign in ---- */
export const signInHTML = () => `
  <form data-do="signIn" class="slab sign-in">
    <label class="field-l">Email<input id="in-email" type="email" autocomplete="username" autocapitalize="off" spellcheck="false" required maxlength="254" value="${esc(state.me?.email)}" class="input" /></label>
    <label class="field-l">Password<input id="in-password" type="password" autocomplete="current-password" required maxlength="200" class="input" /></label>
    <p id="in-error" role="alert" class="err"></p>
    <button type="submit" class="btn big">Sign in</button></form>
  <p class="sm muted">${state.me ? '' : 'New here? You need an invite link to make an account. '}Forgot your password? Ask the person who invited you to set a new one.</p>`;
actions.openSignIn = () => openSheet('signin', { title: 'Sign in again', close: 'Not now', pop: true, body: signInHTML() });
const device = () => (navigator.userAgent.match(/iPhone|iPad|Android|Mac|Windows|Linux/)?.[0] || 'Browser') + (matchMedia('(display-mode: standalone)').matches ? ' app' : ' browser');
// Signs in or makes an account, then fetches everything.
export async function startAs(path, body, done) {
  const { user } = await call('POST', path, { ...body, device_name: device(), use_cookie: true });
  done?.();
  app.stopTimers();
  signedInAs(user);
  closeSheet('signin');
  app.render();
  scrollTo({ top: 0 });
  navigator.storage?.persist?.(); // asks the phone not to clear unsent sets
  await refresh(true);
  app.render();
}
actions.signIn = async (form) => {
  const go = form.querySelector('[type=submit]');
  if (go.disabled) return;
  go.disabled = true;
  $('in-error').textContent = '';
  try {
    await startAs('/v1/auth/login', { email: $('in-email').value, password: $('in-password').value });
  } catch (error) {
    if ($('in-error')) $('in-error').textContent = error.status === 0 ? 'No connection. You need to be online to sign in.' : why(error);
  }
  go.disabled = false;
};

/* ---- Your account ---- */
export const LEVELS = [['new', 'New'], ['some', 'Some'], ['regular', 'Regular']];
export const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
function accountHTML() {
  const { me } = state, unsent = unsentWords();
  return `
    <form data-do="saveMe" class="slab"><label class="field-l">Your name<input id="me-name" maxlength="40" required value="${esc(me.name)}" autocomplete="given-name" class="input" /></label>
      <div class="stack" style="gap:8px"><p class="b">Lifting experience</p>${choice('Lifting experience', LEVELS, me.experience, v => act('setLevel', v))}</div>
      <button type="submit" class="btn">Save name</button>
      ${zone && zone !== me.timezone ? `<p class="sm muted">Your days follow ${esc(me.timezone)}. This phone is on ${esc(zone)}.</p>${button("Use this phone's time zone", act('useZone'), 'quiet')}` : ''}</form>
    ${gearRowHTML()}
    ${remindersHTML()}
    ${partnerRowHTML()}
    ${invitesRowHTML()}
    <details class="slab"><summary class="b">Change your password</summary><form data-do="savePassword" class="stack">
      <input type="email" autocomplete="username" value="${esc(me.email)}" class="hidden" readonly />
      <label class="field-l">Password now<input id="pw-now" type="password" autocomplete="current-password" required class="input" /></label>
      <label class="field-l">New password, at least 10 characters<input id="pw-new" type="password" autocomplete="new-password" minlength="10" maxlength="200" required class="input" /></label>
      <p id="pw-error" role="alert" class="err"></p><button type="submit" class="btn">Change password</button></form></details>
    <section class="slab"><p class="sm muted">Signed in as ${esc(me.email)}. ${unsent ? `${unsent} on this phone still to sync.` : 'Everything is synced.'}</p>
      ${window.isSecureContext ? '' : '<p class="note">This address isn\'t secure (https), so FitPlate can\'t open without a connection or keep your screen on. Your sets are still saved on this phone while the page is open.</p>'}
      ${button('Sign out', act('signOut', false), 'quiet')}${button('Sign out on every device', act('signOut', true), 'quiet')}</section>
    <button type="button" ${act('openPrivacy')} class="slab-link"><span class="b grow">What FitPlate keeps, and who can see it</span><span class="b" style="color:var(--blue);flex:none">Read</span></button>
    <details class="slab"><summary class="b">Delete your account</summary><form data-do="deleteAccount" class="stack">
      <p class="muted">This deletes your workouts, weights, plan and settings, here and on the server. It can't be undone.${state.partner ? ` ${esc(state.partner.name)} keeps their own workouts.` : ''}</p>
      <input type="email" autocomplete="username" value="${esc(me.email)}" class="hidden" readonly />
      <label class="field-l">Your password<input id="delete-password" type="password" autocomplete="current-password" required maxlength="200" class="input" /></label>
      <p id="delete-error" role="alert" class="err"></p><button type="submit" class="btn danger">Delete my account</button></form></details>
    <p class="sm muted">Exercise pictures changed from the <a href="https://github.com/laurentwu/open-exercises-dataset" target="_blank" rel="noreferrer">Open Exercises Dataset</a> by Laurent Wu, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noreferrer">CC BY 4.0</a>.</p>`;
}
actions.openAccount = () => {
  openSheet('account', { title: 'Your account', body: accountHTML() });
  loadReminders();
};
const redraw = () => fillSheet('account', accountHTML());
onGear(redraw);
actions.setLevel = experience => { changeMe({ experience }); redraw(); app.render(); };
actions.useZone = () => { changeMe({ timezone: zone }); redraw(); app.render(); };
actions.saveMe = () => {
  const name = $('me-name').value.trim();
  if (!name) return;
  changeMe({ name });
  app.render();
  toast('Name saved');
};
actions.savePassword = async form => {
  try {
    await call('PUT', '/v1/me/password', { current_password: $('pw-now').value, new_password: $('pw-new').value });
    form.reset();
    form.closest('details').open = false;
    toast('Password changed. Other devices are signed out');
  } catch (error) { $('pw-error').textContent = why(error); }
};
// Takes this account off the phone.
function leavePhone() {
  stopHere().catch(error => console.warn('This phone kept its notification address', error));
  app.stopTimers();
  closeSheet('account');
  $('sheets').replaceChildren(); // closed ones still have their words in them
  forget();
  Object.assign(sub, { signedOut: false });
  Object.assign(view, { label: null, again: false, setup: false });
  app.render();
  scrollTo({ top: 0 });
}
actions.deleteAccount = async form => {
  const go = form.querySelector('[type=submit]');
  go.disabled = true;
  try {
    await call('POST', '/v1/me/delete', { password: $('delete-password').value });
    leavePhone();
    toast('Your account is deleted');
  } catch (error) { if ($('delete-error')) $('delete-error').textContent = why(error); }
  go.disabled = false;
};
actions.signOut = async everywhere => {
  await sync();
  const unsent = unsentWords(), under = !!state.draft;
  const leave = async () => {
    try {
      await call('POST', '/v1/auth/logout', { everywhere });
    } catch (error) {
      if (error.status !== 401) return toast(why(error)); // signing out offline would leave the sign-in open
    }
    leavePhone();
  };
  if (!unsent && !under) return leave();
  ask({ title: 'Sign out now?', body: unsent ? `Not synced yet and will be lost: ${unsent}.` : "You're in the middle of a workout. The sets so far are saved to your account, but it won't be in your history.", yes: 'Sign out', no: 'Stay signed in', danger: true, onYes: leave });
};
