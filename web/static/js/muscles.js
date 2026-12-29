// The sets each muscle got this week, next to what the workouts give in a full week.
// The API says what one set of each exercise counts for. Adding it up here keeps it right without a connection.
import { state, today } from './store.js';
import { act, actions, openSheet, plural } from './ui.js';
import { known } from './session.js';

export function weekDays() {
  const now = today(), monday = Date.parse(now) - (new Date(now).getUTCDay() + 6) % 7 * 864e5;
  return Array.from({ length: 7 }, (_, i) => new Date(monday + i * 864e5).toISOString().slice(0, 10));
}
// list: [[exercise ID, sets]]
function count(list) {
  const total = {};
  for (const [id, sets] of list) for (const m of known(id).muscles || []) total[m.id] = (total[m.id] || 0) + m.sets * sets;
  return total;
}
const days = () => state.plan?.workouts_a_week || 3;
export function muscleWeek() {
  const week = weekDays(), finished = [...state.history.list.filter(w => w.id !== state.done?.id), ...(state.done ? [state.done] : [])].filter(w => week.includes(w.performed_on));
  const done = count(finished.flatMap(w => w.exercises.map(e => [e.exercise_id, e.sets.length])));
  const both = count(state.training.solo.workouts.flatMap(w => w.exercises.map(e => [e.exercise_id, e.sets]))); // the two workouts take turns
  return (state.catalogue.muscles || []).map(m => ({ ...m, done: done[m.id] || 0, plan: Math.round((both[m.id] || 0) / 2 * days()) }));
}

export const musclesRowHTML = () => state.catalogue.muscles ? `<button type="button" ${act('openMuscles')} class="slab-link"><span class="grow"><span class="b">Muscles worked</span><br><span class="sm muted">Sets for each one this week</span></span><span class="b" style="color:var(--blue);flex:none">See</span></button>` : '';

const half = n => `${n > 0 && n < 1 ? '' : Math.floor(n)}${n % 1 ? '½' : ''}`;
function musclesHTML() {
  const list = muscleWeek(), most = Math.max(1, ...list.flatMap(m => [m.done, m.plan])), wide = n => `${n / most * 100}%`;
  return `
    <section class="slab"><ul class="legend sm" aria-hidden="true"><li><i class="done"></i>Done this week</li><li><i></i>Your plan, ${plural(days(), 'workout')} a week</li></ul>
      <ul class="muscles">${list.map(m => `
        <li><p class="split base"><span class="b">${m.name}</span><span class="sm muted tab">${m.done >= m.plan ? half(m.done) : `${half(m.done)} of ${m.plan}`} ${m.done >= m.plan && m.done <= 1 ? 'set' : 'sets'}</span></p>
          <div class="bars" aria-hidden="true"><i style="width:${wide(m.plan)}"></i><i class="done" style="width:${wide(m.done)}"></i></div></li>`).join('')}</ul></section>
    <p class="sm muted">A set counts as one for the main muscles it works, and as half for the ones that help. About 4 sets a week is a good minimum for each muscle.</p>`;
}
actions.openMuscles = () => openSheet('muscles', { title: 'Muscles worked', close: 'Done', body: musclesHTML() });
