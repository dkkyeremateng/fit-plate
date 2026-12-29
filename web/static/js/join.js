// Making an account from a link someone sent, and what FitPlate keeps about people.
import { call, why } from './api.js';
import { state } from './store.js';
import { $, act, actions, ask, button, esc, openSheet } from './ui.js';
import { startAs, zone } from './account.js';
import { app } from './hub.js';

// The code is after the #, so it never reaches the server's logs or a preview of the link in a chat.
const codeIn = address => address.match(/^#join=([\w-]{10,80})$/)?.[1] || '';
let code = '', from = null, trouble = null; // from: who made the link, once the API says it works

export const joining = () => !!code && !state.me;
const drop = () => { code = ''; history.replaceState(history.state, '', '/'); };
export async function readLink() {
  const found = codeIn(location.hash);
  if (!found) return;
  if (state.me) {
    drop();
    return ask({ title: `You're signed in as ${state.me.name}`, body: 'This link makes an account for someone new, and still works. Send it to them, or sign out first to use it on this phone.', no: 'OK' });
  }
  [code, from, trouble] = [found, null, null];
  app.render();
  try { from = await call('POST', '/v1/auth/signup/check', { code }); } catch (error) { trouble = error; }
  if (joining()) app.render();
}
addEventListener('hashchange', readLink);
actions.readLink = readLink;
actions.leaveJoin = () => { drop(); app.render(); };

export function joinHTML() {
  const already = button('I already have an account', act('leaveJoin'), 'quiet');
  if (trouble) return `<section class="slab"><p role="alert">${esc(trouble.status === 0 ? 'No connection. You need to be online to make an account.' : why(trouble))}</p>${trouble.later ? button('Try again', act('readLink')) : ''}${already}</section>`;
  if (!from) return '<section class="slab"><p>Checking your link.</p></section>';
  return `
    <section class="hero on-dark"><h2>${esc(from.name)} invited you</h2><p class="muted" style="margin-top:8px">FitPlate makes workouts that fit your equipment and your time, shows you each move, and raises the weights as you get stronger.</p></section>
    <form data-do="join" id="join-form" class="slab">
      <label class="field-l">Your first name<input id="join-name" autocomplete="given-name" required maxlength="40" class="input" /></label>
      <label class="field-l">Email<input id="join-email" type="email" autocomplete="username" autocapitalize="off" spellcheck="false" required maxlength="254" class="input" /></label>
      <div class="stack" style="gap:4px"><label class="field-l">Password, at least 10 characters<input id="join-password" type="password" autocomplete="new-password" minlength="10" maxlength="200" required class="input" /></label>
        <button type="button" ${act('showPassword', 'join-password')} aria-pressed="false" class="link flush">Show password</button></div>
      <div class="rule"><label class="tick-row"><input id="join-adult" type="checkbox" required /><span>I'm 18 or over</span></label>
        <label class="tick-row"><input id="join-agrees" type="checkbox" required /><span>I agree to FitPlate keeping my details, workouts and weights</span></label></div>
      <button type="button" ${act('openPrivacy')} class="link flush">What FitPlate keeps, and who can see it</button>
      <p id="join-error" role="alert" class="err"></p>
      <button type="submit" class="btn big">Make my account</button></form>
    ${already}`;
}
actions.showPassword = (id, el) => {
  const show = $(id).type === 'password';
  $(id).type = show ? 'text' : 'password';
  el.setAttribute('aria-pressed', show);
};
actions.join = async form => {
  const go = form.querySelector('[type=submit]');
  if (go.disabled) return;
  go.disabled = true;
  $('join-error').textContent = '';
  try {
    await startAs('/v1/auth/signup', {
      code, name: $('join-name').value, email: $('join-email').value, password: $('join-password').value, timezone: zone || 'Africa/Accra', adult: $('join-adult').checked, agrees: $('join-agrees').checked
    }, drop);
  } catch (error) {
    if ($('join-error')) $('join-error').textContent = why(error);
  }
  go.disabled = false;
};

/* ---- What it keeps ---- Keep this true: change it whenever something new is saved, sent or shown to someone. */
const NOTE = [
  ['What it keeps', 'Your name, email and time zone. Your equipment, plan, workouts and settings. Weights, walks, notes and reminders, if you add them. Your password is scrambled, so nobody can read it.'],
  ['What it uses them for', 'Making your workouts and showing your progress. Your email is only for signing in. Nothing is sold or used for ads, and there are no trackers.'],
  ['Where it is', "On one server, and on the phones you sign in on. If you turn on reminders, Apple, Google or your browser's maker passes on an empty message that says nothing about you."],
  ['Who can see it', 'You. A partner too, but only if you link with one, and only what you switch on. Whoever looks after the server can get to the files on it. The person who invited you can see that their link was used, and nothing else.'],
  ['Deleting it', 'You can delete your account at any time, under Your account. Everything goes from the app straight away. Safety copies on the server can still have it until newer copies replace them.'],
  ['Questions', 'Ask the person who invited you.']
];
actions.openPrivacy = () => openSheet('privacy', { title: 'What FitPlate keeps', body: `<section class="slab">${NOTE.map(([title, words]) => `<div><h3>${title}</h3><p class="muted" style="margin-top:4px">${words}</p></div>`).join('')}</section>` });
