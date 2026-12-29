// Signing in and out, and your account.
import { call, why } from './api.js';
import { state, sub, forget, signedInAs } from './store.js';
import { changeMe, refresh, sync, waiting } from './sync.js';
import { $, act, actions, ask, button, choice, closeSheet, esc, fillSheet, openSheet, plural, toast } from './ui.js';
import { gearRowHTML, onGear } from './gear.js';
import { loadReminders, remindersHTML, stopHere } from './reminders.js';
import { view } from './session.js';
import { app } from './hub.js';

/* ---- Sign in ---- */
export const signInHTML = () => `
  <form data-do="signIn" class="slab sign-in">
    <label class="field-l">Email<input id="in-email" type="email" autocomplete="username" autocapitalize="off" spellcheck="false" required maxlength="254" value="${esc(state.me?.email)}" class="input" /></label>
    <label class="field-l">Password<input id="in-password" type="password" autocomplete="current-password" required maxlength="200" class="input" /></label>
    <p id="in-error" role="alert" class="err"></p>
    <button type="submit" class="btn big">Sign in</button></form>`;
actions.openSignIn = () => openSheet('signin', { title: 'Sign in again', close: 'Not now', pop: true, body: signInHTML() });
const device = () => (navigator.userAgent.match(/iPhone|iPad|Android|Mac|Windows|Linux/)?.[0] || 'Browser') + (matchMedia('(display-mode: standalone)').matches ? ' app' : ' browser');
actions.signIn = async (form) => {
  const go = form.querySelector('[type=submit]');
  if (go.disabled) return;
  go.disabled = true;
  $('in-error').textContent = '';
  try {
    const { user } = await call('POST', '/v1/auth/login', { email: $('in-email').value, password: $('in-password').value, device_name: device(), use_cookie: true });
    app.stopTimers();
    signedInAs(user);
    closeSheet('signin');
    app.render();
    navigator.storage?.persist?.(); // asks the phone not to clear unsent sets
    await refresh(true);
    app.render();
  } catch (error) {
    if ($('in-error')) $('in-error').textContent = error.status === 0 ? 'No connection. You need to be online to sign in.' : why(error);
  }
  go.disabled = false;
};

/* ---- Your account ---- */
export const LEVELS = [['new', 'New'], ['some', 'Some'], ['regular', 'Regular']];
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
function accountHTML() {
  const { me, partner } = state, unsent = waiting().length;
  return `
    <form data-do="saveMe" class="slab"><label class="field-l">Your name<input id="me-name" maxlength="40" required value="${esc(me.name)}" autocomplete="given-name" class="input" /></label>
      <div class="stack" style="gap:8px"><p class="b">Lifting experience</p>${choice('Lifting experience', LEVELS, me.experience, v => act('setLevel', v))}</div>
      <button type="submit" class="btn">Save name</button>
      ${zone && zone !== me.timezone ? `<p class="sm muted">Your days follow ${esc(me.timezone)}. This phone is on ${esc(zone)}.</p>${button("Use this phone's time zone", act('useZone'), 'quiet')}` : ''}</form>
    ${gearRowHTML()}
    ${remindersHTML()}
    <section class="slab"><div><h3>Partner</h3><p class="muted" style="margin-top:4px">${partner ? `Linked with ${esc(partner.name)}. ${partner.can_log_for_them ? 'You can log their sets on this phone.' : 'You can\'t log for them.'} ${partner.they_can_log_for_you ? 'They can log yours on theirs.' : ''}` : 'Nobody is linked with you yet.'}</p></div></section>
    <details class="slab"><summary class="b">Change your password</summary><form data-do="savePassword" class="stack">
      <input type="email" autocomplete="username" value="${esc(me.email)}" class="hidden" readonly />
      <label class="field-l">Password now<input id="pw-now" type="password" autocomplete="current-password" required class="input" /></label>
      <label class="field-l">New password, at least 10 characters<input id="pw-new" type="password" autocomplete="new-password" minlength="10" maxlength="200" required class="input" /></label>
      <p id="pw-error" role="alert" class="err"></p><button type="submit" class="btn">Change password</button></form></details>
    <section class="slab"><p class="sm muted">Signed in as ${esc(me.email)}. ${unsent ? `${plural(unsent, 'workout')} on this phone still needs to sync.` : 'Everything is synced.'}</p>
      ${window.isSecureContext ? '' : '<p class="note">This address isn\'t secure (https), so FitPlate can\'t open without a connection or keep your screen on. Your sets are still saved on this phone while the page is open.</p>'}
      ${button('Sign out', act('signOut', false), 'quiet')}${button('Sign out on every device', act('signOut', true), 'quiet')}</section>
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
actions.signOut = async everywhere => {
  await sync();
  const unsent = waiting().length, under = !!state.draft;
  const leave = async () => {
    try {
      await call('POST', '/v1/auth/logout', { everywhere });
    } catch (error) {
      if (error.status !== 401) return toast(why(error)); // signing out offline would leave the sign-in open
    }
    stopHere().catch(error => console.warn('This phone kept its notification address', error));
    app.stopTimers();
    closeSheet('account');
    forget();
    Object.assign(sub, { signedOut: false });
    Object.assign(view, { label: null, again: false, setup: false });
    app.render();
  };
  if (!unsent && !under) return leave();
  ask({ title: 'Sign out now?', body: unsent ? `${plural(unsent, 'workout')} on this phone hasn't synced and will be lost.` : "You're in the middle of a workout. The sets so far are saved to your account, but it won't be in your history.", yes: 'Sign out', no: 'Stay signed in', danger: true, onYes: leave });
};
