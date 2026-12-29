// The first steps of a new account: equipment, a few questions, and a look at the workouts they make.
// It ends when the first workouts are saved. Someone who leaves halfway starts here again, with the equipment they saved.
import { state, sub } from './store.js';
import { sync } from './sync.js';
import { $, act, actions, button, openSheet } from './ui.js';
import { sendGear, setupGearHTML } from './gear.js';
import { looking, setupPlanHTML, useSetupPlan } from './plan.js';
import { installed, iphone } from './reminders.js';
import { app } from './hub.js';

export const inSetup = () => state.me?.set_up === false;
const TITLES = ['Your equipment', 'Your training', 'Your workouts'];
let past = null, busy = false; // past: whose equipment is saved
export const setupAt = () => !inSetup() || past !== state.me.id ? 0 : looking() ? 2 : 1;
export const setupTitle = () => TITLES[setupAt()];
export const setupWords = () => `Step ${setupAt() + 1} of ${TITLES.length}`;

const ready = () => state.gear && state.catalogue && state.plan;
export function setupHTML() {
  const at = setupAt(), out = button('Sign out', act('signOut', false), 'quiet');
  if (!ready()) return `<section class="slab"><p>${sub.online ? 'Getting things ready.' : 'You need a connection to set up your account.'}</p>${sub.online ? '' : button('Try again', act('tryAgain'))}</section>${out}`;
  const foot = (words, action) => `<div class="${at ? 'pair back-next' : 'stack'}">${at ? button('Back', act('setupBack'), 'light') : ''}${button(words, action)}</div>`;
  return `
    <div class="meter" role="progressbar" aria-label="Setup" aria-valuemin="0" aria-valuemax="${TITLES.length}" aria-valuenow="${at + 1}"><i style="width:${(at + 1) / TITLES.length * 100}%"></i></div>
    ${at === 0 ? `<p>Three short steps to your first workouts. You can change every answer later.</p>${setupGearHTML()}${foot('Continue', act('setupGear'))}${out}`
      : setupPlanHTML() + (at === 1 ? foot('Make my workouts', act('makePlan', 'usual')) : foot('Use these workouts', act('finishSetup')))}`;
}
function moved() {
  app.render();
  scrollTo({ top: 0 });
  $('page-title').focus({ preventScroll: true });
}
async function once(work) {
  if (busy) return;
  busy = true;
  await work();
  busy = false;
}
actions.setupGear = () => once(async () => {
  if (!await sendGear()) return;
  past = state.me.id;
  moved();
  sync();
});
actions.setupBack = () => { if (looking()) actions.editPlan(); else { past = null; moved(); } };
actions.finishSetup = () => once(async () => {
  await useSetupPlan();
  if (!inSetup()) addToPhone();
});

const row = words => `<li>${words}</li>`;
function addToPhone() {
  if (installed || !(iphone || /Android/.test(navigator.userAgent))) return;
  openSheet('install', { title: 'Put FitPlate on your phone', close: 'Done', body: `
    <section class="slab"><p class="muted">It then opens like any other app, full screen, and works without a connection.</p>
      <ol class="how">${(iphone ? ['Open this page in Safari and tap Share.', 'Tap Add to Home Screen.', 'Open FitPlate from there. It may ask you to sign in once more.'] : ['Open this page in Chrome and tap the menu at the top.', 'Tap Install app, or Add to Home screen.', 'Open FitPlate from there.']).map(row).join('')}</ol>
      <p class="sm muted">Reminders on workout days are under Your account, the round button at the top${iphone ? '. On iPhone they only work from the Home Screen' : ''}.</p></section>` });
}
