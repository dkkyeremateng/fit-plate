// The workout in hand: who is lifting, their sets, and what comes next.
// Targets, plates and how a pair is shared come from the API. Nothing here decides them.
import { state, sub, justDone, save, saveCopies, today, dayOf } from './store.js';
import { syncSoon } from './sync.js';
import { esc, listWords } from './ui.js';

export const view = {
  label: null,       // a workout chosen with Switch, instead of the one that is due
  again: false,      // training twice on one day
  setup: false,      // the setup choices are open
  short: null        // { minutes, day } when there is little time today
};

/* ---- Which workout ---- */
export const canTrainTogether = () => !!state.partner?.can_log_for_them;
export const wantedMode = () => state.choices.together && state.training.shared ? state.choices.sharing : 'solo';
export const nextLabel = () => state.done ? (state.done.label === 'A' ? 'B' : 'A') : state.training.solo?.next || 'A';
export const doneToday = () => {
  const done = state.done || state.training.solo?.done_today;
  return done?.performed_on === today() ? done : null;
};

export function makeDraft(label, mode = wantedMode()) {
  const plan = state.training[mode], w = plan.workouts.find(x => x.label === label);
  return {
    id: null, revision: 0, label, mode, name: w.name, minutes: w.minutes, started_at: null, touched: null,
    warm_up: plan.warm_up, people: plan.people.map(({ user_id, name }) => ({ id: user_id, name })),
    slots: w.exercises.map(({ planned_id, exercise_id, alternatives, missing_equipment, too_hard_for = [], harder, ...rest }) => ({
      planned_id, use: exercise_id, was: exercise_id, missing: missing_equipment, too_hard: too_hard_for, harder, options: [{ exercise_id, reason: planned_id === exercise_id ? 'Your planned exercise' : 'What you do now', ...rest }, ...alternatives]
    })),
    pairs: w.pairs || [], ways: w.shorter || [], way: null, short: 0, // ways to do less of it, the one in use, and the minutes asked for
    rows: {}, felt: {}, turn: state.me.id, open: null
  };
}
// Swaps made before starting. They stay until that workout is finished, also after closing the app.
function withSwaps(draft) {
  for (const slot of draft.slots) {
    const use = state.choices.swaps[draft.label]?.[slot.planned_id];
    if (slot.options.some(o => o.exercise_id === use) && !draft.slots.some(s => s.use === use)) slot.use = use;
  }
  return draft;
}
// Changes what fills a place in the workout. `always` is when the API has it too.
export function swapIn(slot, use, always) {
  slot.use = use;
  const { label } = workout(), swaps = state.choices.swaps[label] ||= {};
  if (always || use === slot.was) delete swaps[slot.planned_id];
  else if (!underWay()) swaps[slot.planned_id] = use;
  save();
}
let preview = null, previewOf = [];
// The workout under way, or the one that is due as it would start.
export function workout() {
  if (state.draft) return state.draft;
  const key = [state.training[wantedMode()], view.label || nextLabel(), wantedMode()];
  if (!preview || key.some((x, i) => x !== previewOf[i])) {
    preview = withSwaps(makeDraft(key[1]));
    previewOf = key;
  }
  return preview;
}
export const newPlan = () => { preview = null; view.label = null; state.choices.swaps = {}; save(); };

/* ---- Exercises ---- */
export const known = id => state.catalogue.exercises.find(e => e.id === id) || { id, name: id.replaceAll('_', ' '), equipment: [], unit: 'reps', per_side: '', is_bodyweight: true, rep_min: 1, rep_max: 1, rest_sec: 60, default_sets: 3, tip: '' };
const build = (slot, i) => {
  const ex = { ...known(slot.use), ...slot.options.find(o => o.exercise_id === slot.use), id: slot.use, slot };
  return { ...ex, sets: workout().way?.sets[i] ?? ex.sets };
};
export const exercises = () => workout().slots.map(build).filter(ex => ex.sets);
// Do less of the workout, or all of it with null. Only before the first set.
export const useWay = way => Object.assign(workout(), { way, rows: {} });
export const shortToday = () => state.draft ? state.draft.short || 0 : view.short?.day === today() ? view.short.minutes : 0;
export const exercise = id => exercises().find(e => e.id === id);
export const timed = ex => ex.unit === 'seconds';
export const targetOf = (ex, p) => ex.targets.find(t => t.user_id === p);
export const topOf = ex => targetOf(ex, state.me.id).target.sets[0].weight_kg || 0;

/* ---- People ---- */
export const lifters = () => workout().people.map(p => p.id);
export const together = () => workout().people.length > 1;
export const isShared = () => workout().mode === 'shared';
export const isMe = p => p === state.me.id;
export const rawName = p => (isMe(p) ? state.me.name : workout().people.find(x => x.id === p)?.name || state.partner?.name) || 'Your partner';
export const nameOf = p => esc(rawName(p));
export const names = list => listWords(list.map(nameOf));
export const other = p => lifters().find(x => x !== p) || p;

/* ---- Sets ---- */
export function setsOf(ex, p) {
  const mine = workout().rows[ex.id] ||= {};
  return mine[p] ||= targetOf(ex, p).target.sets.slice(0, ex.sets).map(s => ({ weight: s.weight_kg ?? 0, reps: s.reps, goal: targetOf(ex, p).target.target_reps, done: false }));
}
export const nextRow = (ex, p) => setsOf(ex, p).findIndex(r => !r.done);
export const hasLeft = (ex, p) => nextRow(ex, p) >= 0;
export const isDone = ex => lifters().every(p => !hasLeft(ex, p));
export const allRows = () => exercises().flatMap(ex => lifters().flatMap(p => setsOf(ex, p)));
export const feltOf = (ex, p) => workout().felt[ex.id]?.[p];
// What could take its place: the planned one, and others that aren't in the workout yet.
export const swapsFor = ex => {
  const taken = workout().slots.map(s => s.use);
  return ex.slot.options.filter(o => o.exercise_id !== ex.id && (o.exercise_id === ex.slot.planned_id || !taken.includes(o.exercise_id)));
};
export const canSwap = ex => swapsFor(ex).length > 0 && !lifters().some(p => setsOf(ex, p).some(r => r.done));
export const underWay = () => !!state.draft;

// The open exercise: the one tapped, otherwise the first unfinished one.
export const current = () => { const list = exercises(); return list.find(e => e.id === workout().open) || list.find(e => !isDone(e)) || null; };
// The next one with sets left: those after this first, then any that were skipped.
export function nextUp(ex) {
  const list = exercises(), at = list.findIndex(e => e.id === ex.id);
  return [...list.slice(at + 1), ...list.slice(0, at)].find(e => !isDone(e)) || null;
}

/* ---- Paired exercises ---- Two neighbours done back to back: a set of each, then one rest. The API says which. */
// A pair is off when either one is left out today, or swapped for something that doesn't fit there.
export const canPair = () => {
  const list = exercises();
  return (workout().pairs || []).map(two => two.map(id => list.find(e => e.slot.planned_id === id))).filter(two => {
    const swapped = two.filter(e => e && e.id !== e.slot.was);
    return two.every(Boolean) && swapped.length < 2 && swapped.every(e => e.keeps_pair);
  });
};
export const pairs = () => state.me.pair_exercises ? canPair() : [];
export const pairOf = ex => pairs().find(two => two.some(e => e.id === ex.id)) || null;
export const partnerOf = ex => pairOf(ex)?.find(e => e.id !== ex.id) || null;
const setsDone = (ex, p) => setsOf(ex, p).filter(r => r.done).length;
const rounds = ex => Math.min(...lifters().map(p => setsDone(ex, p)));
// Whose set comes next after this exercise: itself, the other one of its pair, or a later exercise.
export function upNext(ex) {
  const left = (pairOf(ex) || [ex]).filter(e => !isDone(e));
  return left.length ? left.reduce((a, b) => rounds(b) < rounds(a) ? b : a) : nextUp(ex);
}
// True between the two: this person has done a set of `ex` and not yet the matching one of the other.
export const straightOn = (ex, p) => { const next = partnerOf(ex); return !!next && hasLeft(next, p) && setsDone(next, p) < setsDone(ex, p); };

/* ---- Sharing one pair ---- 'each': both at once. 'turns': swap after every set. 'blocks': one after the other. */
export const sharing = ex => isShared() ? ex.sharing : null;
export const oneAtATime = ex => ['turns', 'blocks'].includes(sharing(ex));
// Whose set it is. In blocks, someone who has finished steps aside.
export function lifterFor(ex) {
  const p = workout().turn;
  return sharing(ex) === 'blocks' && !hasLeft(ex, p) && hasLeft(ex, other(p)) ? other(p) : p;
}
export const after = (ex, p) => ex && hasLeft(ex, other(p)) ? other(p) : p;

/* ---- Weights ---- */
const listFor = (ex, p) => isMe(p) || isShared() ? ex.equipment.includes('kettlebell') ? state.gear.kettlebell_weights_kg : ex.equipment.includes('dumbbells') ? state.gear.dumbbell_weights_kg : [] : [];
// The next weight that can really be loaded.
export function stepWeight(ex, p, weight, dir) {
  const own = listFor(ex, p), step = ex.equipment.includes('kettlebell') ? 4 : 0.5;
  if (!own.length) return Math.min(300, Math.max(step, +(weight + dir * step).toFixed(2)));
  return (dir > 0 ? own.find(w => w > weight) : own.findLast(w => w < weight)) ?? weight;
}
// Plates for each end, or null when none are used.
export function platesFor(ex, p, weight) {
  if (!ex.equipment.includes('dumbbells')) return null;
  if (isMe(p) || isShared()) return state.gear.plate_loads.find(l => l.weight_kg === weight)?.end || null;
  const { target, easy_set } = targetOf(ex, p); // their own plates. Only the weights the API worked out are known here
  return [...target.sets, easy_set].find(s => s?.weight_kg === weight)?.plates_per_end || null;
}
// One light set before the first heavy lift. It isn't logged.
export function easySet(ex, p) {
  const easy = targetOf(ex, p).easy_set, rows = setsOf(ex, p);
  return state.me.warm_up && easy && !rows.some(r => r.done) && easy.weight_kg < rows[0].weight ? easy : null;
}

/* ---- Bests ---- Weight and reps together, so 10 kg for 12 can beat 10.5 kg for 8. The API has the last word. */
const strength = (ex, s) => ex.is_bodyweight ? s.reps : s.weight * (1 + s.reps / 30);
export function newBest(ex, p) {
  const best = isMe(p) && state.bests.find(b => b.exercise_id === ex.id)?.set;
  if (!best) return null; // a first time isn't a new best
  const top = setsOf(ex, p).filter(r => r.done).reduce((a, r) => !a || strength(ex, r) > strength(ex, a) ? r : a, null);
  return top && strength(ex, top) > strength(ex, { weight: best.weight_kg, reps: best.reps }) ? top : null;
}

/* ---- Saving ---- */
function logOf(p) {
  return exercises().flatMap(ex => {
    const rows = setsOf(ex, p), done = rows.filter(r => r.done);
    if (!done.length) return [];
    return [{
      exercise_id: ex.id, felt: done.length === rows.length ? feltOf(ex, p) || null : null,
      sets: done.map(r => ({ ...(ex.is_bodyweight ? {} : { weight_kg: r.weight }), reps: r.reps, target_reps: r.goal, guided: !!r.guided }))
    }];
  });
}
// A phone whose clock was put back has a start that is still to come, which the API can't take.
const rightClock = d => { if (Date.parse(d.started_at) > Date.now()) d.started_at = new Date().toISOString(); };
function bodyOf(d, extra) {
  return {
    label: d.label, mode: d.mode, started_at: d.started_at, ...extra, exercises: logOf(state.me.id),
    ...(together() && { partner: { user_id: other(state.me.id), exercises: logOf(other(state.me.id)) } })
  };
}
function queue(d, body) {
  d.revision++;
  state.outbox[d.id] = { body: { revision: d.revision, ...body } };
}
// Call after every change. The phone has it before this returns; the API gets it when it can.
export function changed() {
  const d = state.draft;
  if (!d) return;
  rightClock(d);
  d.touched = Date.now();
  const body = bodyOf(d, { status: 'in_progress' }), text = JSON.stringify(body);
  if (text !== d.sent && (d.revision || allRows().some(r => r.done))) {
    d.sent = text;
    queue(d, body);
    syncSoon();
  }
  save();
}
export function start() {
  state.draft = { ...workout(), id: newID(), started_at: new Date().toISOString(), touched: Date.now(), people: workout().people, short: shortToday() };
  preview = null;
  save();
}
// Before the first set, who trains and how can still change.
export function rebuild() {
  if (!state.draft) return;
  const { id, started_at, label, short } = state.draft;
  state.draft = { ...withSwaps(makeDraft(label)), id, started_at, short, touched: Date.now() };
  save();
}
export function finish() {
  const d = state.draft, idle = Date.now() - d.touched > 3600e3; // finished long after the last set, so go by that set
  rightClock(d);
  const at = new Date(Math.max(Date.parse(d.started_at), idle ? d.touched : Date.now())).toISOString();
  const body = bodyOf(d, { status: 'finished', finished_at: at });
  queue(d, body);
  if (body.exercises.length) {
    const bests = exercises().filter(ex => newBest(ex, state.me.id)).map(ex => ex.id);
    state.earlier = justDone();
    state.done = { id: d.id, label: d.label, mode: d.mode, name: d.name, performed_on: dayOf(at), exercises: body.exercises, new_bests: bests };
    carryOver();
  }
  delete state.choices.swaps[d.label];
  state.stale = true;
  state.draft = null;
  Object.assign(view, { label: null, again: false, setup: false, short: null });
  save();
  saveCopies();
  syncSoon(0);
}
// Until the API has worked out the new targets, show what was just done.
function carryOver() {
  const done = Object.fromEntries(exercises().map(ex => [ex.id, Object.fromEntries(lifters().map(p => [p, setsOf(ex, p).filter(r => r.done)]))]));
  const all = Object.values(state.training).flatMap(t => t.workouts).flatMap(w => w.exercises).flatMap(s => [s, ...s.alternatives]);
  for (const option of all) for (const { user_id, target } of option.targets) {
    const rows = done[option.exercise_id]?.[user_id];
    if (!rows?.length) continue;
    const loads = target.sets.map((_, i) => rows[i] || rows.at(-1)).map(r => ({ weight_kg: target.sets[0].weight_kg === null ? null : r.weight, reps: r.reps, plates_per_end: null }));
    Object.assign(target, { sets: loads, last_time: { workout_id: state.draft.id, performed_on: today(), sets: rows.map(r => ({ weight_kg: r.weight || null, reps: r.reps })) }, increase: null, easier_offer: null });
  }
}
// Takes back what the API has of the workout under way, so none of it is kept.
const takeBack = d => { if (d.revision) state.outbox[d.id] = { remove: true }; };
// From the first set again, with the same people and exercises.
export function restart() {
  const d = state.draft;
  takeBack(d);
  state.draft = { ...d, id: newID(), revision: 0, sent: null, started_at: new Date().toISOString(), touched: Date.now(), rows: {}, felt: {}, turn: state.me.id, open: null };
  view.setup = false;
  save();
  syncSoon(0);
}
export function drop() {
  takeBack(state.draft);
  state.draft = null;
  view.setup = false;
  save();
  syncSoon(0);
}
// The API sent a new target for one of your lifts.
export function useTarget(target) {
  const lists = [...Object.values(state.training).flatMap(t => t.workouts).flatMap(w => w.exercises).flatMap(s => [s, ...s.alternatives]), ...workout().slots.flatMap(s => s.options)];
  for (const option of lists) if (option.exercise_id === target.exercise_id) {
    const mine = option.targets.find(t => t.user_id === state.me.id);
    // It can have more sets in one workout than in the other.
    if (mine) mine.target = { ...target, sets: Array.from({ length: option.sets }, (_, i) => target.sets[i] || target.sets.at(-1)) };
  }
  const rows = workout().rows[target.exercise_id];
  if (rows?.[state.me.id]?.every(r => !r.done)) delete rows[state.me.id];
  state.stale = true;
  save();
  saveCopies();
  syncSoon(0);
}
// randomUUID only exists over https, and at home the app may be on plain http.
export const newID = () => {
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = b[6] & 15 | 64;
  b[8] = b[8] & 63 | 128;
  return [...b].map((x, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + x.toString(16).padStart(2, '0')).join('');
};
export const savedWords = () => sub.full ? "This phone's storage is full. Keep the app open until it has synced"
  : sub.signedOut ? 'Saved on this phone' : Object.values(state.outbox).length ? 'Saved on phone' : 'Synced';
