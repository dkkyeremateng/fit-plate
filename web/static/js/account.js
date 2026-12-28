// Signing in and out, and your account.
import { call, why } from './api.js';
import { state, sub, forget, saveCopies, signedInAs } from './store.js';
import { changeMe, refresh, sync, waiting } from './sync.js';
import { $, act, actions, ask, button, choice, closeSheet, esc, fillSheet, openSheet, plural, toast } from './ui.js';
import { gearIcon } from './views.js';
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
let gear = null; // what is being changed: { items, kind: 'any' | 'fixed' | 'plates', fixed, bells, bar, ends, plates: [{ kg, n }] }
const LEVELS = [['new', 'New'], ['some', 'Some'], ['regular', 'Regular']];
function startGear() {
  const g = state.gear;
  gear = {
    items: [...g.items], kind: g.plates ? 'plates' : g.dumbbell_weights_kg.length ? 'fixed' : 'any', fixed: g.plates ? '' : g.dumbbell_weights_kg.join(', '), bells: g.kettlebell_weights_kg.join(', '),
    bar: g.plates?.bar_kg ?? '', ends: g.plates?.max_per_end ?? 4, plates: g.plates?.plates.map(p => ({ kg: p.plate_kg, n: p.quantity })) || [{ kg: '', n: '' }]
  };
}
const gearHTML = () => `
  <div><h3>Your equipment</h3><p class="sm muted" style="margin-top:4px">Workouts, weights and swaps only use what you have.</p></div>
  <div class="rule">${state.catalogue.equipment.map(e => `<button type="button" role="checkbox" aria-checked="${gear.items.includes(e.id)}" ${act('gearItem', e.id)} class="opt">${gearIcon(e.id)}<span class="grow b">${esc(e.name)}</span><span class="tick">${gear.items.includes(e.id) ? '<svg fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>' : ''}</span></button>`).join('')}</div>
  ${gear.items.includes('dumbbells') ? `
    <div class="stack" style="gap:10px"><p class="b">Your dumbbells</p>${choice('Your dumbbells', [['plates', 'Bars with plates'], ['fixed', 'Set weights'], ['any', 'Not sure']], gear.kind, v => act('gearKind', v))}
      ${gear.kind === 'any' ? '<p class="sm muted">Weights go up in steps of 0.5 kg.</p>' : ''}
      ${gear.kind === 'fixed' ? `<label class="field-l">Weights of one dumbbell, in kg<input id="gear-fixed" data-oninput="typeGear" value="${esc(gear.fixed)}" inputmode="decimal" placeholder="5, 7.5, 10" autocomplete="off" class="input" /></label>` : ''}
      ${gear.kind === 'plates' ? `
        <div class="pair"><label class="field-l">One bar with collars, kg<input id="gear-bar" data-oninput="typeGear" value="${esc(gear.bar)}" type="number" inputmode="decimal" step="any" min="0" class="input" /></label>
          <label class="field-l">Most plates on one end<input id="gear-ends" data-oninput="typeGear" value="${esc(gear.ends)}" type="number" inputmode="numeric" min="1" max="8" class="input" /></label></div>
        <p class="sm muted">Count the plates for both dumbbells together.</p>
        <div class="stack" style="gap:8px"><div class="past-set two sm muted" aria-hidden="true"><span>Plate, kg</span><span>How many</span></div>
          ${gear.plates.map((p, i) => `<div class="past-set two"><input id="gear-kg-${i}" data-oninput="typeGear" value="${esc(p.kg)}" type="number" inputmode="decimal" step="any" min="0" aria-label="Plate size ${i + 1}, kg" class="input" /><input id="gear-n-${i}" data-oninput="typeGear" value="${esc(p.n)}" type="number" inputmode="numeric" min="1" aria-label="How many plates of size ${i + 1}" class="input" /><button type="button" ${act('gearDropPlate', i)} aria-label="Remove plate size ${i + 1}">×</button></div>`).join('')}</div>
        ${button('Add a plate size', act('gearAddPlate'), 'quiet')}` : ''}</div>` : ''}
  ${gear.items.includes('kettlebell') ? `<label class="field-l">Kettlebell weights, in kg<input id="gear-bells" data-oninput="typeGear" value="${esc(gear.bells)}" inputmode="decimal" placeholder="8, 12, 16" autocomplete="off" class="input" /></label>` : ''}
  <p id="gear-error" role="alert" class="err"></p>${button('Save equipment', act('saveGear'))}`;
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
function accountHTML() {
  const { me, partner } = state, unsent = waiting().length;
  return `
    <form data-do="saveMe" class="slab"><label class="field-l">Your name<input id="me-name" maxlength="40" required value="${esc(me.name)}" autocomplete="given-name" class="input" /></label>
      <div class="stack" style="gap:8px"><p class="b">Lifting experience</p>${choice('Lifting experience', LEVELS, me.experience, v => act('setLevel', v))}</div>
      <button type="submit" class="btn">Save name</button>
      ${zone && zone !== me.timezone ? `<p class="sm muted">Your days follow ${esc(me.timezone)}. This phone is on ${esc(zone)}.</p>${button("Use this phone's time zone", act('useZone'), 'quiet')}` : ''}</form>
    ${state.gear && gear ? `<section class="slab" id="gear-box">${gearHTML()}</section>` : ''}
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
  if (state.gear) startGear();
  openSheet('account', { title: 'Your account', body: accountHTML() });
};
const redraw = () => fillSheet('account', accountHTML());
actions.setLevel = experience => { changeMe({ experience }); redraw(); app.render(); };
actions.useZone = () => { changeMe({ timezone: zone }); redraw(); app.render(); };
actions.saveMe = () => {
  const name = $('me-name').value.trim();
  if (!name) return;
  changeMe({ name });
  app.render();
  toast('Name saved');
};
const redrawGear = () => { const box = $('gear-box'); box.innerHTML = gearHTML(); };
const focusAgain = (name, value) => [...$('gear-box').querySelectorAll('[data-do]')].find(b => b.dataset.do === name && b.dataset.args === JSON.stringify([value]))?.focus({ preventScroll: true });
actions.gearItem = id => { gear.items = gear.items.includes(id) ? gear.items.filter(x => x !== id) : [...gear.items, id]; redrawGear(); focusAgain('gearItem', id); };
actions.gearKind = kind => { gear.kind = kind; redrawGear(); focusAgain('gearKind', kind); };
actions.gearAddPlate = () => { gear.plates.push({ kg: '', n: '' }); redrawGear(); $(`gear-kg-${gear.plates.length - 1}`).focus(); };
actions.gearDropPlate = i => { gear.plates.splice(i, 1); if (!gear.plates.length) gear.plates.push({ kg: '', n: '' }); redrawGear(); $('gear-kg-0').focus(); };
actions.typeGear = el => {
  const [, key, i] = el.id.split('-');
  if (i === undefined) gear[key] = el.value; else gear.plates[i][key] = el.value;
  $('gear-error').textContent = '';
};
// "5, 7.5 and 10" -> [5, 7.5, 10]. null when something isn't a number.
function numbers(text) {
  const list = text.split(/[\s,;]+|and/).filter(Boolean).map(Number);
  return list.every(n => n > 0) ? list : null;
}
actions.saveGear = async () => {
  const wrong = words => { $('gear-error').textContent = words; };
  const body = { items: gear.items }, fixed = numbers(gear.fixed), bells = numbers(gear.bells);
  if (gear.items.includes('dumbbells') && gear.kind === 'fixed') {
    if (!fixed?.length) return wrong('List the dumbbell weights you have, such as 5, 7.5, 10.');
    body.dumbbell_weights_kg = fixed;
  }
  if (gear.items.includes('dumbbells') && gear.kind === 'plates') {
    const plates = gear.plates.filter(p => p.kg !== '' || p.n !== '');
    if (gear.bar === '' || !plates.length || plates.some(p => !(+p.kg > 0) || !(+p.n > 0) || +p.n % 1)) return wrong('Fill in the bar, and the size and number of each plate.');
    body.plates = { bar_kg: +gear.bar, max_per_end: Math.round(+gear.ends), plates: plates.map(p => ({ plate_kg: +p.kg, quantity: +p.n })) };
  }
  if (gear.items.includes('kettlebell')) {
    if (!bells) return wrong('List the kettlebell weights you have, such as 8, 12, 16.');
    body.kettlebell_weights_kg = bells;
  }
  try {
    state.gear = await call('PUT', '/v1/me/equipment', body);
    state.stale = true;
    saveCopies();
    startGear();
    redrawGear();
    toast(state.draft ? 'Equipment saved. It counts from your next workout' : 'Equipment saved');
    await sync();
    app.render();
  } catch (error) { wrong(why(error)); }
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
