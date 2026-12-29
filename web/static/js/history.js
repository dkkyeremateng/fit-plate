// Past workouts: look back, fix, delete or add one. Changing them needs a connection.
import { call, why } from './api.js';
import { state, justDone, saveCopies, today, niceDay } from './store.js';
import { fetchTraining } from './sync.js';
import { $, act, actions, ask, button, choice, closeSheet, esc, fillSheet, openSheet, plural, toast } from './ui.js';
import { known, newID, nextLabel, timed } from './session.js';
import { fromAPI, setsLabel } from './views.js';
import { app } from './hub.js';

const setCount = w => w.exercises.reduce((n, e) => n + e.sets.length, 0);
function itemHTML(w, unsent, theirs) {
  return `
    <details class="past"><summary><span><span class="b">${esc(w.name)}</span><br><span class="sm muted">${niceDay(w.performed_on)}${w.with_partner ? `, with ${theirs ? 'you' : esc(state.partner?.name || 'your partner')}` : ''}${unsent ? '. Saved on this phone' : ''}</span></span><span class="sm muted" style="flex:none">${plural(setCount(w), 'set')}</span></summary>
      <ul class="stack" style="gap:10px;padding-bottom:16px">${w.exercises.map(e => { const ex = known(e.exercise_id); return `<li><span class="sm muted">${esc(ex.name)}</span>${w.new_bests.includes(e.exercise_id) ? ' <span class="tag">New best</span>' : ''}<br><span class="tab">${setsLabel(ex, fromAPI(e.sets))}</span>${e.felt ? `<span class="sm muted">, felt ${e.felt}</span>` : ''}</li>`; }).join('')}</ul>
      ${unsent || theirs ? '' : `<div class="pair" style="padding-bottom:16px">${button('Edit', act('openPast', w.id), 'quiet')}${button('Delete', act('deletePast', w.id), 'danger')}</div>`}</details>`;
}
let shown = 6;
export function pastHTML() {
  const list = state.history.list, unsent = justDone();
  return `
    <section class="slab"><div class="split"><h2>Past workouts</h2><button type="button" ${act('openPast')} class="chip">Add one</button></div>
      ${unsent.length || list.length ? `<div class="rule">${unsent.map(w => itemHTML(w, true)).join('')}${list.slice(0, shown).map(w => itemHTML(w)).join('')}</div>` : '<p class="muted">Your workouts show here once you finish one. You can also add one you did before.</p>'}
      ${state.history.next || list.length > shown ? button('Show older', act('showOlder'), 'quiet') : ''}</section>`;
}
export function theirPastHTML() {
  const { list, next } = state.theirs.workouts;
  return `
    <section class="slab"><h2>Past workouts</h2>${list.length ? `<div class="rule">${list.slice(0, shown).map(w => itemHTML(w, false, true)).join('')}</div>` : '<p class="muted">No workouts yet.</p>'}
      ${next || list.length > shown ? button('Show older', act('showOlderTheirs'), 'quiet') : ''}</section>`;
}
actions.showOlderTheirs = async () => {
  const past = state.theirs.workouts;
  shown += 20;
  if (past.list.length >= shown || !past.next) return app.render();
  try {
    const more = await call('GET', `/v1/partner/workouts?limit=20&cursor=${encodeURIComponent(past.next)}`);
    Object.assign(past, { list: [...past.list, ...more.workouts], next: more.next_cursor });
  } catch (error) { shown = past.list.length; toast(why(error)); }
  app.render();
};
actions.showOlder = async () => {
  shown += 20;
  if (state.history.list.length >= shown || !state.history.next) return app.render();
  try {
    const more = await call('GET', `/v1/workouts?limit=20&cursor=${encodeURIComponent(state.history.next)}`);
    state.history = { list: [...state.history.list, ...more.workouts], next: more.next_cursor };
    app.render();
  } catch (error) { shown = state.history.list.length; app.render(); toast(why(error)); }
};

/* ---- Edit or add ---- */
let past = null; // { saved: the workout as it was, or null, id, day, label, lifts: [{ id, felt, sets: [{ weight, reps, goal, was }] }], busy, first: the form before any change, settled: nothing left to lose }
const planned = label => state.training.solo.workouts.find(w => w.label === label).exercises;
// Where to start for an exercise: the current target when it is in a plan, otherwise a blank to fill in.
function fresh(id) {
  const ex = known(id), target = ['A', 'B'].flatMap(planned).flatMap(s => [s, ...s.alternatives]).find(s => s.exercise_id === id)?.targets[0].target;
  return { id, felt: null, sets: target ? target.sets.map(s => ({ weight: s.weight_kg ?? '', reps: s.reps, goal: target.target_reps })) : Array.from({ length: ex.default_sets }, () => ({ weight: '', reps: ex.rep_min, goal: ex.rep_min })) };
}
function formHTML() {
  const others = state.catalogue.exercises.filter(e => !past.lifts.some(l => l.id === e.id)).sort((a, b) => a.name.localeCompare(b.name));
  const box = (li, si, key, label, value) => `<input id="past-${li}-${si}-${key}" data-oninput="typePast" value="${esc(value)}" type="number" inputmode="decimal" step="any" min="0" autocomplete="off" aria-label="${esc(label)}" class="input" />`;
  return `
    <section class="slab"><label class="field-l">Day<input id="past-day" type="date" value="${past.day}" max="${today()}" data-oninput="typePast" class="input" /></label>
      ${past.saved ? '' : `<div class="stack" style="gap:8px"><p class="b">Workout</p>${choice('Workout', state.training.solo.workouts.map(w => [w.label, esc(w.name)]), past.label, v => act('pastWorkout', v))}</div>`}</section>
    ${past.lifts.map((lift, li) => {
      const ex = known(lift.id), what = timed(ex) ? 'Seconds' : 'Reps', one = ex.is_bodyweight ? 'one' : '';
      return `<section class="slab"><div class="split"><h3>${esc(ex.name)}</h3><button type="button" ${act('pastDropLift', li)} aria-label="Remove ${esc(ex.name)}" class="link">Remove</button></div>
        <div class="stack" style="gap:8px"><div class="past-set ${one} sm muted" aria-hidden="true"><span></span>${one ? '' : '<span>Weight, kg</span>'}<span>${what}</span></div>
          ${lift.sets.map((s, si) => `<div class="past-set ${one}"><span class="b">${si + 1}</span>${one ? '' : box(li, si, 'weight', `${ex.name}, set ${si + 1}, weight in kg`, s.weight)}${box(li, si, 'reps', `${ex.name}, set ${si + 1}, ${what.toLowerCase()}`, s.reps)}<button type="button" ${act('pastDropSet', li, si)} aria-label="Remove set ${si + 1} of ${esc(ex.name)}">×</button></div>`).join('')}</div>
        <button type="button" ${act('pastAddSet', li)} aria-label="Add a set of ${esc(ex.name)}" class="btn quiet">Add a set</button></section>`;
    }).join('')}
    <label class="field-l">Add an exercise<select id="past-add" data-onchange="pastAddLift" class="input"><option value="">Choose one</option>${others.map(e => `<option value="${e.id}">${esc(e.name)}</option>`).join('')}</select></label>
    <p id="past-error" role="alert" class="err"></p>
    ${button(past.saved ? 'Save changes' : 'Add workout', act('savePast'))}
    <p class="sm muted">Your bests and next targets are worked out again after you save.${past.saved?.with_partner ? " Your partner's sets don't change." : ''}</p>`;
}
const redraw = () => fillSheet('past', formHTML());
const copy = ({ day, label, lifts }) => JSON.stringify([day, label, lifts.map(l => [l.id, l.sets.map(s => [`${s.weight}`, `${s.reps}`])])]);
function sheet() {
  openSheet('past', { title: past.saved ? 'Edit workout' : 'Add a past workout', close: 'Cancel', body: formHTML(), onClose() {
    const mine = past;
    if (mine.settled || mine.busy || copy(mine) === mine.first) return;
    ask({
      title: mine.saved ? 'Leave without saving?' : 'Leave without adding it?', body: mine.saved ? 'The workout stays as it was.' : 'What you filled in will be gone.',
      yes: 'Leave', no: 'Keep changing', onNo() { past = mine; sheet(); }
    });
  } });
}
actions.openPast = id => {
  const saved = typeof id === 'string' ? state.history.list.find(w => w.id === id) : null, label = saved?.label || nextLabel();
  past = {
    saved, id: saved?.id || newID(), label, day: saved?.performed_on || new Date(Date.parse(today()) - 864e5).toISOString().slice(0, 10),
    lifts: saved ? saved.exercises.map(e => ({ id: e.exercise_id, felt: e.felt, sets: e.sets.map(s => ({ weight: s.weight_kg ?? '', reps: s.reps, goal: s.target_reps, was: s })) })) : planned(label).map(s => fresh(s.exercise_id))
  };
  past.first = copy(past);
  sheet();
};
// Typing only updates the draft. The boxes are redrawn when a set or exercise is added or removed.
actions.typePast = el => {
  if (el.id === 'past-day') past.day = el.value;
  else { const [, li, si, key] = el.id.split('-'); past.lifts[li].sets[si][key] = el.value; }
  $('past-error').textContent = '';
};
actions.pastWorkout = label => { Object.assign(past, { label, lifts: planned(label).map(s => fresh(s.exercise_id)) }); redraw(); };
actions.pastAddSet = li => {
  const { sets } = past.lifts[li];
  sets.push({ ...sets.at(-1), was: null });
  redraw();
  $(`past-${li}-${sets.length - 1}-reps`).focus();
};
actions.pastDropSet = (li, si) => {
  past.lifts[li].sets.splice(si, 1);
  if (!past.lifts[li].sets.length) past.lifts.splice(li, 1);
  redraw();
};
actions.pastDropLift = li => { past.lifts.splice(li, 1); redraw(); };
actions.pastAddLift = el => { if (el.value) { past.lifts.push(fresh(el.value)); redraw(); } };
function pastError(words) {
  $('past-error').textContent = words;
  $('past-error').scrollIntoView({ block: 'center' });
}
actions.savePast = async () => {
  if (past.busy) return;
  const wrong = (value, most) => !(+value > 0 && +value <= most);
  const bad = past.lifts.map(l => ({ ex: known(l.id), at: l.sets.findIndex(s => (!known(l.id).is_bodyweight && wrong(s.weight, 300)) || wrong(s.reps, 600) || +s.reps % 1) })).find(x => x.at >= 0);
  if (!past.day) return pastError('Choose the day.');
  if (!past.lifts.length) return pastError('Add at least one exercise, or delete the workout instead.');
  if (bad) return pastError(`Check ${bad.ex.name}, set ${bad.at + 1}. ${bad.ex.is_bodyweight ? 'It needs a whole number.' : 'It needs a weight and whole reps.'}`);
  const { saved } = past;
  const body = {
    revision: (saved?.revision || 0) + 1, label: past.label, mode: saved?.mode || 'solo', status: 'finished', performed_on: past.day, started_at: saved?.started_at || null, finished_at: saved?.finished_at || null,
    exercises: past.lifts.map(l => ({ exercise_id: l.id, felt: l.felt, sets: l.sets.map(s => {
      const weight = known(l.id).is_bodyweight ? null : +s.weight;
      return { weight_kg: weight, reps: +s.reps, target_reps: s.goal, guided: !!s.was?.guided && s.was.reps === +s.reps && s.was.weight_kg === weight };
    }) }))
  };
  past.busy = true;
  try {
    await call('PUT', `/v1/workouts/${past.id}`, body);
    past.settled = true;
    closeSheet('past');
    toast(saved ? 'Workout updated' : 'Workout added');
    await reload();
  } catch (error) {
    past.busy = false;
    if (error.status === 409 || error.status === 410) {
      past.settled = true;
      closeSheet('past');
      toast('This workout was changed on another device. Here is the newest version.');
      await reload();
    } else {
      if ($('past').classList.contains('hidden')) sheet(); // left while it was saving, so don't lose it
      pastError(why(error));
    }
  }
};
actions.deletePast = id => {
  const w = state.history.list.find(x => x.id === id);
  ask({
    title: 'Delete this workout?', yes: 'Delete', no: 'Keep it', danger: true,
    body: `${w.name}, ${niceDay(w.performed_on)}, with ${plural(setCount(w), 'set')}. This can't be undone.${w.with_partner ? " Your partner's sets stay in their history." : ''}`,
    async onYes() {
      try {
        await call('DELETE', `/v1/workouts/${id}`);
        toast('Workout deleted');
        await reload();
      } catch (error) { toast(why(error)); }
    }
  });
};
async function reload() {
  state.stale = true;
  try { await fetchTraining(); } catch { saveCopies(); }
  app.render();
}
