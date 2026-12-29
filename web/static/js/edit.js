// Changing the two workouts by hand: add, remove, reorder, and more or fewer sets.
// The API looks over every change and says what is wrong. Nothing is saved until it is all fine.
import { call, why } from './api.js';
import { state } from './store.js';
import { $, act, actions, ask, button, choice, closeSheet, esc, fillSheet, listWords, openSheet, plural, toast } from './ui.js';
import { thumb } from './demos.js';
import { restOf } from './pace.js';
import { specLabel, watchMark } from './views.js';
import { watch } from './watch.js';
import { known, workout } from './session.js';
import { onChoice } from './choices.js';
import { planAnswers, saveWorkouts } from './plan.js';

const FEWEST_SETS = 2, MOST = 12;
const MOVES = [['squat', 'Squats'], ['hinge', 'Hips'], ['lunge', 'Lunges'], ['push', 'Push'], ['pull', 'Pull'], ['core', 'Core']];

let edit = null;      // { form, label, lists: { A: [{ id, sets }], B }, was, isNew, look, checking, failed }
let adding = 'squat'; // the kind of exercise on show
let turn = 0;

const copy = ({ lists, form }) => JSON.stringify([lists, form.minutes]); // to see if anything changed
const lookOf = label => edit.look?.workouts.find(w => w.label === label);
const shape = x => ({ ...known(x.id), ...lookOf(edit.label)?.exercises.find(e => e.exercise_id === x.id), id: x.id, sets: x.sets });
const body = () => ({ ...edit.form, workouts: ['A', 'B'].map(label => ({ label, exercises: edit.lists[label].map(x => ({ exercise_id: x.id, sets: x.sets })) })) });

function problemsHTML() {
  const { look, failed } = edit;
  if (failed) return `<div class="note stack" style="gap:12px"><p>${esc(failed)}</p>${button('Try again', act('checkEdit'), 'light')}</div>`;
  const list = look?.problems.filter(p => p.place === null || p.label !== edit.label) || [];
  if (!list.length) return '';
  return `<div class="note stack" style="gap:12px">${list.map(p => `<p><b>${esc(lookOf(p.label).name)}:</b> ${esc(p.title)}</p>`).join('')}
    ${look.longer_minutes ? button(`Allow up to ${look.longer_minutes} min`, act('editMinutes', look.longer_minutes), 'light') : ''}</div>`;
}
function rowHTML(x, i, list) {
  const ex = shape(x), most = edit.look?.most_sets || 4, wrong = edit.look?.problems.filter(p => p.label === edit.label && p.place === i) || [];
  const arrow = (dir, word, d) => `<button type="button" ${list[i + dir] ? '' : 'aria-disabled="true"'} ${act('moveEdit', x.id, dir)} aria-label="Move ${esc(ex.name)} ${word}"><svg fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg></button>`;
  const step = (dir, sign, word) => `<button type="button" ${dir < 0 ? x.sets <= FEWEST_SETS ? 'aria-disabled="true"' : '' : x.sets >= most ? 'aria-disabled="true"' : ''} ${act('setsEdit', x.id, dir)} aria-label="${word} sets of ${esc(ex.name)}">${sign}</button>`;
  return `
    <li class="edit-row"><button type="button" ${act('watchEdit', x.id)} class="ex-row">${thumb(x.id)}<span class="grow"><span class="b">${esc(ex.name)}</span><br><span class="sm muted">${specLabel(ex)}, ${restOf(ex)} s rest</span></span>${watchMark}</button>
      ${wrong.map(p => `<p class="err">${esc(p.title)}</p>`).join('')}
      <div class="edit-ctl"><div class="step-ex">${arrow(-1, 'up', 'M5 15l7-7 7 7')}${arrow(1, 'down', 'M5 9l7 7 7-7')}</div>
        <div class="step-ex" role="group" aria-label="Sets of ${esc(ex.name)}">${step(-1, '−', 'Fewer')}<span class="b tab">${plural(x.sets, 'set')}</span>${step(1, '+', 'More')}</div>
        <button type="button" ${act('removeEdit', x.id)} aria-label="Remove ${esc(ex.name)}" class="link"><span class="word">Remove</span><span class="cross" aria-hidden="true">×</span></button></div></li>`;
}
function html() {
  const list = edit.lists[edit.label], now = lookOf(edit.label), fine = edit.look && !edit.look.problems.length && !edit.checking && !edit.failed;
  const name = label => esc(lookOf(label)?.name || edit.names[label]);
  return `
    ${choice('Workout', ['A', 'B'].map(l => [l, name(l)]), edit.label, v => act('editWorkout', v), 'page')}
    <div role="status">${problemsHTML()}</div>
    <section class="slab list"><div class="list-h split base"><h3>${name(edit.label)}</h3><p class="sm muted" style="flex:none">${now ? `About ${now.minutes} of ${edit.form.minutes} min` : ''}</p></div>
      <ol class="rule">${list.map(rowHTML).join('')}</ol></section>
    ${list.length < MOST ? button('Add an exercise', act('openAdd'), 'light') : ''}
    <button type="button" ${act('saveEdit')} ${fine && (edit.isNew || copy(edit) !== edit.was) ? '' : 'disabled'} class="btn big">${edit.isNew ? 'Use these workouts' : 'Save changes'}</button>
    <p class="sm muted">Put the exercises that matter most first. On a day with little time, the last ones go first. Lifts you keep carry on from your last weights.${state.plan.source === 'standard' ? ' Saving makes these your own plan, with reps for your goal.' : ''}</p>`;
}
const show = () => { if (edit) fillSheet('edit', html()); };

async function check() {
  const mine = ++turn;
  Object.assign(edit, { checking: true, failed: '' });
  show();
  let look = null, failed = '';
  try { look = await call('POST', '/v1/training/plan/check', body()); } catch (error) { failed = why(error); }
  if (!edit || mine !== turn) return; // changed again, or closed
  Object.assign(edit, { checking: false, failed, look: look || edit.look });
  show();
}
actions.checkEdit = check;

function sheet() {
  openSheet('edit', { title: 'Change exercises', close: 'Cancel', body: html(), onClose() {
    const left = edit;
    edit = null;
    turn++;
    if (!left.saved && copy(left) !== left.was) ask({ title: 'Leave without saving?', body: 'Your workouts stay as they were.', yes: 'Leave', no: 'Keep changing', onNo() { edit = left; sheet(); check(); } });
  } });
}
// `workouts` are the ones they do now, or a draft they haven't started.
export function openEdit(form, workouts, label, isNew) {
  const lists = Object.fromEntries(workouts.map(w => [w.label, w.exercises.map(x => ({ id: x.exercise_id, sets: x.sets }))]));
  edit = { form: { ...form }, label, lists, names: Object.fromEntries(workouts.map(w => [w.label, w.name])), isNew, look: null };
  edit.was = copy(edit);
  sheet();
  check();
}
actions.changeWorkouts = () => openEdit(planAnswers(), state.training.solo.workouts, workout().label);
actions.editWorkout = label => { edit.label = label; show(); };
actions.editMinutes = minutes => { edit.form.minutes = minutes; check(); };
actions.watchEdit = id => watch(edit.lists[edit.label].map(shape), id);
actions.moveEdit = (id, dir) => {
  const list = edit.lists[edit.label], at = list.findIndex(x => x.id === id);
  [list[at], list[at + dir]] = [list[at + dir], list[at]];
  check();
};
actions.setsEdit = (id, dir) => { edit.lists[edit.label].find(x => x.id === id).sets += dir; check(); };
actions.removeEdit = id => {
  edit.lists[edit.label] = edit.lists[edit.label].filter(x => x.id !== id);
  check();
  toast(`${known(id).name} is out`);
};
actions.saveEdit = async () => {
  const mine = edit;
  await saveWorkouts(body(), mine.isNew ? 'Your new workouts are ready' : 'Your workouts are saved', () => { mine.saved = true; closeSheet('edit'); });
};

/* ---- Adding one ---- */
const gearWords = ex => listWords(state.catalogue.equipment.filter(e => ex.equipment.includes(e.id)).map(e => e.phrase)) || 'no equipment';
const mainMuscles = ex => listWords((ex.muscles || []).filter(m => m.sets === 1).map(m => state.catalogue.muscles?.find(x => x.id === m.id)?.name.toLowerCase()).filter(Boolean));
function addHTML() {
  const all = (edit.look?.can_add[edit.label] || []).map(known), kinds = MOVES.filter(([id]) => all.some(ex => ex.movement === id));
  if (!kinds.length) return '<p>Everything that suits you and your equipment is in this workout already.</p>';
  const kind = kinds.some(k => k[0] === adding) ? adding : kinds[0][0];
  return `
    <div role="group" aria-label="Kind of exercise" class="chips">${kinds.map(([id, name]) => `<button type="button" ${act('addKind', id)} aria-pressed="${id === kind}" class="chip kind">${name}</button>`).join('')}</div>
    <div class="stack" style="gap:8px">${all.filter(ex => ex.movement === kind).map(ex => `<button type="button" ${act('addExercise', ex.id)} class="pick">${thumb(ex.id)}<span class="grow"><span class="b">${esc(ex.name)}</span><br><span class="sm muted">${mainMuscles(ex) ? `For ${mainMuscles(ex)}. ` : ''}Uses ${gearWords(ex)}</span></span></button>`).join('')}</div>`;
}
actions.openAdd = () => {
  if (!edit.look) return; // still waiting for the list
  openSheet('add', { title: 'Add an exercise', close: 'Cancel', pop: true, body: addHTML() });
};
actions.addKind = kind => { adding = kind; fillSheet('add', addHTML()); };
actions.addExercise = id => {
  edit.lists[edit.label].push({ id, sets: FEWEST_SETS });
  closeSheet('add');
  check();
  toast(`${known(id).name} is last. Move it up if you like`);
};

// One they never want to see again goes from here too.
onChoice(({ id, hidden, replaced }) => {
  if (!edit || !hidden) return;
  const swap = lists => Object.fromEntries(Object.entries(lists).map(([label, list]) => {
    const use = replaced.find(r => r.label === label && r.exercise_id === id)?.use;
    return [label, list.flatMap(x => x.id !== id ? [x] : use && !list.some(o => o.id === use) ? [{ ...x, id: use }] : [])];
  }));
  const [lists, minutes] = JSON.parse(edit.was);
  edit.was = JSON.stringify([swap(lists), minutes]);
  edit.lists = swap(edit.lists);
  check();
});
