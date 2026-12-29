// Your weight, your week and your bests. Weights and walks are saved on the phone first, so they work without a connection.
import { state, sub, today, addDays } from './store.js';
import { changeDay, withDays } from './sync.js';
import { $, act, actions, button, choice, esc, fillSheet, openSheet, toast } from './ui.js';
import { lineChart, shortDay, sparkline } from './chart.js';
import { known, timed } from './session.js';
import { weekDays } from './muscles.js';
import { fromAPI, setsLabel } from './views.js';
import { pastHTML, theirPastHTML } from './history.js';
import { newsHTML, partnerRowHTML, sawNews, streakHTML } from './partner.js';
import { app } from './hub.js';

/* ---- Weight ---- The same sums as WeightTrend in internal/training, so they are right before the API has the latest weight. */
const ENOUGH = 3; // weights in a week, before a change from one week to the next means anything
function average(list, day) {
  const from = addDays(day, -6), near = list.filter(w => w.logged_on >= from && w.logged_on <= day);
  return { n: near.length, kg: near.length ? near.reduce((sum, w) => sum + w.weight_kg, 0) / near.length : null };
}
function trend(list) {
  const now = average(list, today()), before = average(list, addDays(today(), -7));
  return { days: list.map((w, i) => ({ ...w, average_kg: average(list.slice(Math.max(0, i - 6), i + 1), w.logged_on).kg })), kg: now.kg, change: now.n >= ENOUGH && before.n >= ENOUGH ? Math.round((now.kg - before.kg) * 10) / 10 : null };
}
const signed = kg => `${kg > 0 ? '+' : kg < 0 ? '−' : ''}${Math.abs(kg).toFixed(1)}`;
const badWeight = kg => !(kg >= 35 && kg <= 250);

const SHORT = 92;
let span = SHORT; // days on the weight chart
function weightHTML({ days }, mine) {
  const long = days.length && days[0].logged_on < addDays(today(), -SHORT), shown = long && span === SHORT ? days.filter(w => w.logged_on >= addDays(today(), -SHORT)) : days;
  return `
    <section class="slab"><div class="split"><h2>Weight</h2>${mine || days.length ? `<button type="button" ${act('openWeights', mine)} class="chip">${days.length ? 'All weights' : 'Another day'}</button>` : ''}</div>
      ${long ? choice('How far back', [[SHORT, '3 months'], [366, '1 year']], span, v => act('weightSpan', v)) : ''}
      ${shown.length ? `<p class="sm muted">Dots are daily weights. The line is ${mine ? 'your' : 'the'} 7-day average.</p>${lineChart(shown.map(w => ({ day: w.logged_on, value: w.weight_kg, average: w.average_kg })), 'Weight', 'kg')}` : `<p class="muted">${days.length ? 'No weights in the last three months.' : mine ? 'Save your first weight to start the chart.' : 'No weights yet.'}</p>`}
      ${mine ? `<form data-do="saveWeight" class="input-row"><input id="weight-now" type="number" inputmode="decimal" step="any" min="35" max="250" required autocomplete="off" aria-label="Today's weight in kg" placeholder="Today, kg" class="input" /><button type="submit" class="btn">Save</button></form>` : ''}</section>`;
}
actions.weightSpan = days => { span = days; app.render(); };
function putWeight(day, value) {
  const kg = Math.round(value * 10) / 10;
  if (badWeight(kg)) return false;
  changeDay('weights', day, kg);
  toast(`Saved ${kg.toFixed(1)} kg`);
  return true;
}
actions.saveWeight = () => {
  const box = $('weight-now');
  if (!putWeight(today(), +box.value)) return toast('Use a weight from 35 to 250 kg');
  box.value = '';
  box.blur();
  app.render();
};
function weightsHTML(mine = true) {
  const { days } = trend(mine ? withDays().weight : state.theirs.progress.weight.days);
  return `
    ${mine ? `<form data-do="saveOtherWeight" class="slab"><h3>Add or change a day</h3>
      <label class="field-l">Day<input id="weight-day" type="date" value="${today()}" min="${addDays(today(), -700)}" max="${today()}" required class="input" /></label>
      <label class="field-l">Weight, kg<input id="weight-other" type="number" inputmode="decimal" step="any" min="35" max="250" required autocomplete="off" class="input" /></label>
      <p id="weight-error" role="alert" class="err"></p><button type="submit" class="btn">Save</button></form>` : ''}
    ${days.length ? `<section class="slab"><table class="nums tab"><thead><tr><th scope="col">Day</th><th scope="col">Weight</th><th scope="col">Average</th>${mine ? '<th><span class="sr">Remove</span></th>' : ''}</tr></thead>
      <tbody>${days.toReversed().map(w => `<tr><td>${shortDay(w.logged_on)}</td><td>${w.weight_kg.toFixed(1)}</td><td>${w.average_kg.toFixed(1)}</td>${mine ? `<td><button type="button" ${act('removeWeight', w.logged_on)} aria-label="Remove the weight for ${shortDay(w.logged_on)}">×</button></td>` : ''}</tr>`).join('')}</tbody></table>
      <p class="sm muted">In kg. The average is for the 7 days up to that day.</p></section>` : ''}`;
}
actions.openWeights = mine => openSheet('weights', { title: mine ? 'All weights' : `${state.partner.name}'s weights`, close: 'Done', body: weightsHTML(mine) });
actions.saveOtherWeight = () => {
  const day = $('weight-day').value;
  if (!day || day > today() || day < addDays(today(), -700)) return $('weight-error').textContent = 'Choose today or a day in the last two years.';
  if (!putWeight(day, +$('weight-other').value)) return $('weight-error').textContent = 'Use a weight from 35 to 250 kg.';
  fillSheet('weights', weightsHTML());
  app.render();
};
actions.removeWeight = day => {
  const { weight_kg: kg } = withDays().weight.find(w => w.logged_on === day);
  changeDay('weights', day, null);
  toast(`Removed ${kg.toFixed(1)} kg on ${shortDay(day)}`);
  fillSheet('weights', weightsHTML());
  app.render();
};

/* ---- The week ---- */
const NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
function weekHTML({ goals, workoutDays, walks }, mine) {
  const now = today(), week = weekDays(), count = list => week.filter(d => list.includes(d)).length;
  const cell = (i, on, kind, words) => `<div role="img" aria-label="${NAMES[i]}: ${on ? '' : 'no '}${kind}" class="wk-cell ${on ? kind : 'off'}">${words}</div>`;
  return `
    <section class="slab"><div class="split base"><h2>This week</h2><p class="sm muted">Lift ${count(workoutDays)} of ${goals.workouts}, walk ${count(walks)} of ${goals.walks}</p></div>
      <div class="wk">${week.map((d, i) => `<div><span class="sm ${d === now ? 'b' : 'muted'}">${NAMES[i].slice(0, 3)}</span>${cell(i, workoutDays.includes(d), 'lift', 'Lift')}
        ${mine ? `<button type="button" ${act('toggleWalk', d)} aria-label="Walk on ${NAMES[i]}" aria-pressed="${walks.includes(d)}" ${d > now ? 'disabled' : ''} class="wk-cell ${walks.includes(d) ? 'walk' : ''}">Walk</button>` : cell(i, walks.includes(d), 'walk', 'Walk')}</div>`).join('')}</div>
      ${mine ? `${state.partner?.can_log_for_them ? state.choices.walkedTogether === now ? `<p class="note good">You marked a walk with ${esc(state.partner.name)} today.</p>` : button(`I walked with ${esc(state.partner.name)} today`, act('walkTogether'), 'soft') : ''}<p class="sm muted">Tap a day to mark a walk. Finished workouts show by themselves.</p>` : ''}</section>`;
}
actions.toggleWalk = day => { changeDay('walks', day, withDays().walks.includes(day) ? null : true); app.render(); };
actions.walkTogether = () => {
  state.choices.walkedTogether = today();
  changeDay('walks', today(), true);
  changeDay('partner/walks', today(), true);
  toast(`Saved a walk for you and ${state.partner.name}`);
  app.render();
};

/* ---- Bests ---- */
function liftsHTML(lifts) {
  if (!lifts.length) return '';
  const last = l => l.strength.at(-1)?.performed_on || l.best_on;
  return `
    <section class="slab" style="gap:4px"><h2>Personal bests</h2><div class="bests">${lifts.toSorted((a, b) => last(b).localeCompare(last(a))).map(l => {
      const ex = known(l.exercise_id), unit = timed(ex) ? 'seconds' : ex.is_bodyweight ? 'reps' : 'kg', points = l.strength.map(p => ({ day: p.performed_on, value: p.value, average: p.value }));
      return `<details><summary><span class="grow"><span class="b">${esc(ex.name)}</span><br><span class="sm muted tab">${setsLabel(ex, fromAPI([l.best]))}${ex.is_bodyweight && !timed(ex) ? ' reps' : ''}, ${shortDay(l.best_on)}</span></span>${sparkline(points.map(p => p.value))}</summary>
        <div class="stack" style="padding-bottom:16px"><p class="sm muted">${unit === 'kg' ? 'Estimated strength in kg, from weight and reps together.' : `Best ${unit === 'seconds' ? 'time in seconds' : 'reps'} each day.`}</p>
          ${points.length ? lineChart(points, ex.name, unit) : '<p class="muted">Not done in the last year.</p>'}</div></details>`;
    }).join('')}</div></section>`;
}

/* ---- The tab ---- */
let whose = 'me'; // or 'them'
actions.showWhose = who => { whose = who; if (who === 'them') sawNews(); app.render(); };
const stat = (label, value, unit = '') => `<div><p class="sm muted">${label}</p><p class="fig">${value}${unit ? ` <small>${unit}</small>` : ''}</p></div>`;
// weight and week are left out when a partner doesn't share them.
function personHTML({ weight, week, past, mine }) {
  const w = weight && trend(weight);
  return `
    <section class="stats">${w ? `${stat('7-day average', w.kg?.toFixed(1) ?? '–', 'kg')}${stat('7-day change', w.change === null ? '–' : signed(w.change), 'kg')}` : ''}${week ? stat('Workouts', week.workouts) : ''}</section>
    <div class="cols even"><div class="stack">${w ? weightHTML(w, mine) : weekHTML(week, mine)}</div><div class="stack">${w && week ? weekHTML(week, mine) : ''}${past}</div></div>
    ${week ? liftsHTML(week.lifts) : ''}`;
}
function theirsHTML() {
  const { progress, workouts } = state.theirs || {}, name = esc(state.partner.name), a = progress?.activity;
  if (!progress) return `<p class="slab">Go online to see ${name}'s progress.</p>`;
  if (!progress.weight && !a) return `<section class="slab"><p>${name} isn't sharing workouts or weight. They can choose that in their own app, under Partner and sharing.</p></section>`;
  return personHTML({ weight: progress.weight?.days, week: a && { goals: a.weekly_goals, walks: a.walk_days, workoutDays: a.workout_days, workouts: a.workouts_done, lifts: a.lifts }, past: a && workouts ? theirPastHTML() : '' });
}
export function progressHTML() {
  const offline = sub.online ? '' : '<p class="note info">You are offline. Weights and walks are saved on this phone and sent later. You can change past workouts when you are online again.</p>';
  if (!state.progress) return `${offline || '<p class="note info">Getting your progress.</p>'}${pastHTML()}`;
  if (!state.partner) whose = 'me';
  const mine = withDays(), left = (goal, days) => Math.max(0, goal - weekDays().filter(d => days.includes(d)).length);
  return `
    ${offline}
    ${streakHTML({ workouts: left(mine.goals.workouts, mine.workoutDays), walks: left(mine.goals.walks, mine.walks) })}
    ${state.partner ? choice('Whose progress', [['me', 'You'], ['them', esc(state.partner.name)]], whose, v => act('showWhose', v), 'page') : ''}
    ${whose === 'me' ? `${newsHTML()}${personHTML({ weight: mine.weight, week: mine, past: pastHTML(), mine: true })}` : theirsHTML()}
    ${partnerRowHTML()}`;
}
