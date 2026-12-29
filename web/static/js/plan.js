// Your plan: offers of new workouts, the questions they are made from, and a look at them before anything changes.
// The API makes the workouts and says when to offer them.
import { call, why } from './api.js';
import { state, sub, saveCopies, signedInAs } from './store.js';
import { sync } from './sync.js';
import { $, act, actions, ask, button, choice, closeSheet, esc, fillSheet, listWords, openSheet, plural, switchRow, toast } from './ui.js';
import { CHECK } from './art.js';
import { thumb } from './demos.js';
import { restOf } from './pace.js';
import { gearIcon, specLabel, watchMark } from './views.js';
import { watch } from './watch.js';
import { gearRowHTML, onGear } from './gear.js';
import { LEVELS } from './account.js';
import { known, newPlan, underWay } from './session.js';
import { hiddenHTML, onChoice } from './choices.js';
import { openEdit } from './edit.js';
import { app } from './hub.js';

const GOALS = [['get_stronger', 'Get stronger'], ['lose_weight', 'Lose weight'], ['stay_fit', 'Stay fit']];
const LEAVE_OUT = [['lunge', 'Lunges'], ['overhead', 'Overhead moves'], ['floor', 'Getting on the floor']];

let form = null;  // the answers
let draft = null; // new workouts waiting for a yes
let busy = false;
let setupFor = null; // whose first workouts these are

const words = ids => listWords(state.catalogue.equipment.filter(e => ids.includes(e.id)).map(e => e.phrase || e.short_name.toLowerCase())) || 'no equipment';
const levelName = id => LEVELS.find(l => l[0] === id)[1];

/* ---- On the Workout tab ---- */
function offerWords({ kind, equipment, exercises }) {
  if (kind === 'equipment_removed') return `${plural(exercises.length, 'exercise')} in your workouts ${exercises.length === 1 ? 'needs' : 'need'} ${words(equipment)}, which you no longer have.`;
  return `You added ${words(equipment)}. Do you want workouts that use ${equipment.length === 1 && equipment[0] !== 'dumbbells' ? 'it' : 'them'}?`;
}
export function offerHTML() {
  const offer = state.plan?.offer;
  if (!offer) return '';
  const { kind, equipment, weeks, workouts, next_experience: next, harder_exercises: harder } = offer;
  if (kind === 'six_weeks') return `
    <section class="slab"><div><h3>${weeks} weeks on these workouts</h3><p class="muted" style="margin-top:4px">${next
      ? `You've done ${workouts} workouts and most lifts have gone up. You could move from ${levelName(state.me.experience)} to ${levelName(next)}, which allows more sets${harder ? ' and harder exercises' : ''}.`
      : 'Do you want some new exercises? Lifts you keep carry on from your last weights.'}</p></div>
      <div class="pair">${button('Keep these', act('keepPlan', kind), 'quiet')}${button('See new ones', act('freshPlan'))}</div></section>`;
  const removed = kind === 'equipment_removed';
  return `
    <div class="note stack" style="gap:12px"><div class="split" style="justify-content:flex-start"><span class="gears">${equipment.map(gearIcon).join('')}</span><p class="b">${offerWords(offer)}</p></div>
      ${removed ? button('Make new workouts', act('openPlan', true)) : `<div class="pair">${button('Keep these', act('keepPlan', kind), 'light')}${button('Make new ones', act('openPlan', true))}</div>`}</div>`;
}
// Straight after changing equipment. "Not now" leaves the offer on the Workout tab.
export function offerNow() {
  const offer = state.plan?.offer;
  if (offer && offer.kind !== 'six_weeks') ask({ title: 'Make new workouts?', body: offerWords(offer), yes: 'Make new ones', no: 'Not now', onYes: () => { closeSheet('account'); actions.openPlan(true); } });
}
const backButton = () => button('Back to my usual workouts', act('usualPlan'), 'light');
export function planRowHTML() {
  if (!state.plan) return '';
  const own = state.plan.source !== 'standard', goal = GOALS.find(g => g[0] === state.plan.goal)[1];
  return `
    <button type="button" ${act('openPlan')} class="slab-link"><span class="grow"><span class="b">${own ? 'Your plan' : 'Standard workouts'}</span><br><span class="sm muted">${own ? `${goal}, up to ${state.plan.minutes} min${state.plan.bodyweight_only ? ', body weight only' : ''}` : 'Make workouts for your goal, time and equipment'}</span></span>
      <span class="b" style="color:var(--blue);flex:none">${own ? 'Change' : 'Make a plan'}</span></button>${state.plan.bodyweight_only ? backButton() : ''}`;
}

/* ---- The questions ---- */
const tick = (id, name) => { const on = form.leave_out.includes(id); return `<button type="button" role="checkbox" aria-checked="${on}" ${act('planLeaveOut', id)} class="opt"><span class="grow b">${name}</span><span class="tick">${on ? CHECK : ''}</span></button>`; };
const question = (name, options, key) => `<div class="stack" style="gap:8px"><p class="b">${name}</p>${choice(name, options, form[key], v => act('planAnswer', key, v))}</div>`;
// Only for someone who has equipment to leave at home.
const bodyweightHTML = () => state.gear?.items.length || form.bodyweight_only
  ? `<div class="rule">${switchRow('Body weight only', 'For a trip, or days without your equipment. Your equipment and usual workouts stay saved.', form.bodyweight_only, act('planAnswer', 'bodyweight_only', !form.bodyweight_only))}</div>` : '';
const offlineHTML = () => sub.online ? '' : '<p class="note">You need a connection to make new workouts.</p>';
const CARE = "Stop if anything hurts, and check with a clinician first if you're pregnant or have a health condition.";
const questionsHTML = () => `
  <section class="slab"><h3>How long do you have?</h3>
    ${question('Minutes a workout, after warm-up', [15, 30, 45, 60].map(n => [n, n]), 'minutes')}
    ${question('Workouts a week', [2, 3, 4].map(n => [n, `${n} days`]), 'workouts_a_week')}</section>
  <section class="slab"><h3>About you</h3>
    ${question('Goal', GOALS, 'goal')}
    ${question('Lifting experience', LEVELS, 'experience')}
    <div><p class="b">Leave out</p><div class="rule">${LEAVE_OUT.map(([id, name]) => tick(id, name)).join('')}</div></div>${setupFor ? '' : hiddenHTML()}</section>`;
const formHTML = () => `
  ${offlineHTML()}
  ${gearRowHTML(bodyweightHTML())}
  ${questionsHTML()}
  ${button('Make my workouts', act('makePlan', 'usual'), 'big')}
  ${button('Change exercises by hand', act('changeWorkouts'), 'light')}
  ${state.plan.bodyweight_only ? backButton() : state.plan.source === 'standard' ? '' : button('Go back to the standard workouts', act('dropPlan'), 'light')}
  <p class="sm muted">You see the workouts before anything changes. ${CARE}</p>`;

/* ---- A look at the new workouts ---- */
const inDraft = label => draft.workouts.find(w => w.label === label).exercises.map(x => ({ ...known(x.exercise_id), ...x }));
actions.watchNew = (label, id) => watch(inDraft(label), id);
const workoutsHTML = () => draft.workouts.map(w => `
    <section class="slab list"><div class="list-h split base"><h3>${esc(w.name)}</h3><p class="sm muted" style="flex:none">About ${w.minutes} min</p></div>
      <ul class="rule">${inDraft(w.label).map(ex => `<li><button type="button" ${act('watchNew', w.label, ex.id)} class="ex-row">${thumb(ex.id)}<span class="grow"><span class="b">${esc(ex.name)}</span>${ex.is_new && !setupFor ? ' <span class="tag soft">New</span>' : ''}<br><span class="sm muted">${specLabel(ex)}, ${restOf(ex)} s rest</span></span>${watchMark}</button></li>`).join('')}</ul></section>`).join('');
const draftHTML = () => `
  <p class="muted">${draft.new_exercises ? `${plural(draft.new_exercises, 'exercise')} ${draft.new_exercises === 1 ? 'is' : 'are'} new to you.` : 'The same exercises, with new sets and reps.'} Lifts you keep carry on from your last weights. Times don't include the warm-up.</p>
  ${form.bodyweight_only && !state.plan.bodyweight_only ? '<p class="note">These need no equipment. You can go back to your usual workouts, swaps and weights at any time.</p>' : ''}
  ${workoutsHTML()}
  ${button('Use these workouts', act('usePlan'), 'big')}
  <div class="pair">${button('Change answers', act('editPlan'), 'light')}${button('Try another', act('makePlan', 'another'), 'light')}</div>
  ${button('Change exercises by hand', act('changeDraft'), 'light')}`;

const html = () => draft ? draftHTML() : formHTML();
function show(top) {
  if (setupFor) {
    app.render();
    if (top) { scrollTo({ top: 0 }); $('page-title').focus({ preventScroll: true }); }
    return;
  }
  fillSheet('plan', html());
  if (!top || !$('plan')) return;
  $('plan-title').textContent = draft ? 'Your new workouts' : 'Your plan';
  $('plan').scrollTop = 0;
}
onGear(() => { if (form) { draft = null; show(true); } });
onChoice(({ hidden }) => { if (draft && hidden) actions.makePlan('usual'); else if (form) show(); });
actions.changeDraft = () => openEdit(form, draft.workouts, 'A', true);

/* ---- The first workouts ---- The same questions, as part of the first steps of a new account. */
export const looking = () => !!setupFor && !!draft;
export function setupPlanHTML() {
  if (setupFor !== state.me.id) [form, draft, setupFor] = [planAnswers(), null, state.me.id];
  if (!draft) return `${offlineHTML()}${questionsHTML()}<p class="sm muted">${CARE}</p>`;
  return `
    <p>Do them in turn, on the days that suit you. Tap an exercise to see how it goes. The first weights are light on purpose: change them as you train, so that you finish a set feeling you could do 2 or 3 more.</p>
    ${workoutsHTML()}
    ${button('Try other exercises', act('makePlan', 'another'), 'quiet')}`;
}
export const useSetupPlan = () => saveDraft("You're all set");

// The answers behind the workouts they do now.
export function planAnswers() {
  const { goal, minutes, workouts_a_week, leave_out, bodyweight_only } = state.plan;
  return { goal, minutes, workouts_a_week, leave_out: [...leave_out], experience: state.me.experience, bodyweight_only: !!bodyweight_only };
}
function open() {
  setupFor = null;
  form = planAnswers();
  draft = null;
  openSheet('plan', { title: 'Your plan', body: html(), onClose() { form = draft = null; } });
}
actions.openPlan = now => {
  open();
  if (now === true) actions.makePlan('usual');
};
actions.freshPlan = () => {
  const next = state.plan.offer.next_experience;
  open();
  if (next) form.experience = next;
  actions.makePlan('fresh');
};
actions.planAnswer = (key, value) => { form[key] = value; show(); };
actions.planLeaveOut = id => { form.leave_out = form.leave_out.includes(id) ? form.leave_out.filter(x => x !== id) : [...form.leave_out, id]; show(); };
actions.editPlan = () => { draft = null; show(true); };

// One request at a time. The sheet may have been closed before the answer comes.
async function request(work) {
  if (busy) return;
  busy = true;
  try { await work(); } catch (error) { toast(why(error)); }
  busy = false;
}
actions.makePlan = kind => request(async () => {
  const asked = form, was = draft?.turn ?? 0;
  const made = await call('POST', '/v1/training/plan/drafts', { ...form, kind, turn: kind === 'another' ? was : 0 });
  if (form !== asked) return;
  if (kind === 'another' && made.turn === was) return toast('No other workouts fit these answers');
  draft = made;
  show(true);
});
async function changed(words) {
  newPlan();
  state.stale = true;
  saveCopies();
  await sync();
  closeSheet('plan');
  if (app.tab !== 'workout') actions.openTab('workout');
  app.render();
  scrollTo({ top: 0 });
  toast(underWay() ? `${words}. They start after this one` : words);
}
// `body` has the answers and both workouts. `done` runs once they are saved.
export const saveWorkouts = (body, words, done) => request(async () => {
  const { experience } = body;
  state.plan = await call('PUT', '/v1/training/plan', body);
  Object.assign(state.me, { experience, set_up: true });
  if (state.mePatch?.experience) state.mePatch.experience = experience; // chosen earlier and not sent yet
  done?.();
  if (setupFor) form = draft = setupFor = null;
  await changed(words);
});
const saveDraft = words => saveWorkouts({ ...form, workouts: draft.workouts.map(w => ({ label: w.label, exercises: w.exercises.map(x => ({ exercise_id: x.exercise_id, sets: x.sets })) })) }, words);
actions.usePlan = () => saveDraft('Your new workouts are ready');
actions.dropPlan = () => ask({
  title: 'Go back to the standard workouts?', body: 'Your history and weights stay. You can make a plan again at any time.', yes: 'Go back', no: 'Keep my plan',
  onYes: () => request(async () => {
    await call('DELETE', '/v1/training/plan');
    await changed('The standard workouts are back');
  })
});
actions.usualPlan = () => request(async () => {
  await call('POST', '/v1/training/plan/usual');
  signedInAs(await call('GET', '/v1/me')); // the experience from before is back too
  await changed('Your usual workouts are back');
});
actions.keepPlan = offer => request(async () => {
  await call('POST', '/v1/training/plan/keep', { offer });
  state.plan.offer = null;
  saveCopies();
  app.render();
});
