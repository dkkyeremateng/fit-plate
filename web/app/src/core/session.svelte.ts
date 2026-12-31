// The workout in hand: who is lifting, their sets, and what comes next.
// Targets, plates and how a pair is shared come from the API. Nothing here decides them.
import { data, sub, justDone, save, saveCopies, today, dayOf } from './store.svelte';
import { syncSoon } from './sync.svelte';
import { listWords } from './words';
import type { Done, Draft, Exercise, Row, Slot, Target, Way } from './types';

export const view = $state<{ label: string | null; again: boolean; setup: boolean; short: { minutes: number; day: string } | null }>({
  label: null,       // a workout chosen with Switch, instead of the one that is due
  again: false,      // training twice on one day
  setup: false,      // the setup choices are open
  short: null        // { minutes, day } when there is little time today
});

/* ---- Which workout ---- */
export const canTrainTogether = () => !!data.partner?.can_log_for_them;
// One of you trains with body weight only and the other doesn't, so there is no pair to share.
export const oneWithout = () => { const [me, them] = data.training.shared?.people || []; return !!them && !!me.bodyweight_only !== !!them.bodyweight_only; };
export const wantedMode = () => data.choices.together && data.training.shared ? oneWithout() && data.training.separate ? 'separate' : data.choices.sharing : 'solo';
export const nextLabel = () => data.done ? (data.done.label === 'A' ? 'B' : 'A') : data.training.solo?.next || 'A';
export const doneToday = () => {
  const done = data.done || data.training.solo?.done_today;
  return done && (done.performed_on === today() || Date.now() - Date.parse(done.finished_at) < JUST) ? done : null;
};
// A workout counts for the day it was started, so one that runs past midnight stays on its evening. The API does the same.
const LONGEST = 12 * 3600e3, JUST = 3 * 3600e3; // longer than that and it was left open. JUST: still the one they just did
const dayFor = (started: string, finished: string) => dayOf(Date.parse(finished) - Date.parse(started) < LONGEST ? started : finished);

export function makeDraft(label: string, mode = wantedMode()): Draft {
  const plan = data.training[mode], w = plan.workouts.find((x: any) => x.label === label);
  return {
    id: null, revision: 0, label, mode, name: w.name, minutes: w.minutes, started_at: null, touched: null,
    warm_up: plan.warm_up, people: plan.people.map(({ user_id, name }: any) => ({ id: user_id, name })),
    slots: w.exercises.map(({ planned_id, exercise_id, alternatives, missing_equipment, too_hard_for = [], harder, ...rest }: any) => ({
      planned_id, use: exercise_id, was: exercise_id, missing: missing_equipment, too_hard: too_hard_for, harder, options: [{ exercise_id, reason: planned_id === exercise_id ? 'Your planned exercise' : 'What you do now', ...rest }, ...alternatives]
    })),
    pairs: w.pairs || [], ways: w.shorter || [], way: null, short: 0, // ways to do less of it, the one in use, and the minutes asked for
    rows: {}, felt: {}, turn: data.me!.id, open: null
  };
}
// Swaps made before starting. They stay until that workout is finished, also after closing the app.
function withSwaps(draft: Draft) {
  for (const slot of draft.slots) {
    const use = data.choices.swaps[draft.label]?.[slot.planned_id];
    if (use && slot.options.some(o => o.exercise_id === use) && !draft.slots.some(s => s.use === use)) slot.use = use;
  }
  return draft;
}
// Changes what fills a place in the workout. `always` is when the API has it too.
export function swapIn(slot: Slot, use: string, always?: boolean) {
  slot.use = use;
  const { label } = workout(), swaps = data.choices.swaps[label] ||= {};
  if (always || use === slot.was) delete swaps[slot.planned_id];
  else if (!underWay()) swaps[slot.planned_id] = use;
  fill();
  save();
}
// The workout that is due, as it would start.
const due = $derived.by(() => {
  const draft = $state(withSwaps(makeDraft(view.label || nextLabel())));
  return draft;
});
// The workout under way, or the one that is due.
export const workout = (): Draft => data.draft || due;
export const newPlan = () => { view.label = null; data.choices.swaps = {}; save(); };

/* ---- Exercises ---- */
const byId = $derived(new Map<string, any>((data.catalogue?.exercises || []).map((e: any) => [e.id, e])));
export const known = (id: string): Exercise => byId.get(id) || { id, name: id.replaceAll('_', ' '), equipment: [], unit: 'reps', per_side: '', is_bodyweight: true, rep_min: 1, rep_max: 1, rest_sec: 60, default_sets: 3, tip: '' };
const build = (way: Way | null) => workout().slots.map((slot, i): Exercise => {
  const ex = { ...known(slot.use), ...slot.options.find(o => o.exercise_id === slot.use), id: slot.use, slot };
  return { ...ex, sets: way?.sets[i] ?? ex.sets };
}).filter((ex, i, list) => ex.sets && list.findIndex(x => x.id === ex.id) === i); // one from before the app refused it can have an exercise twice
// Doing less of the workout. pace.svelte.ts picks the way that fits the time someone has.
let fitting: () => Way | null = () => null;
export const fitWith = (fn: () => Way | null) => { fitting = fn; };
export const wayNow = () => data.draft ? data.draft.way : fitting();
const all = $derived.by(() => build(wayNow()));
let trying: Exercise[] | null = null, tryingWay: Way | null = null; // while working out how long another way takes
export const exercises = () => trying || all;
export const wayInHand = () => trying ? tryingWay : wayNow();
export function trial<T>(way: Way | null, work: () => T): T {
  const before = [trying, tryingWay] as const;
  [trying, tryingWay] = [build(way), way];
  try { return work(); } finally { [trying, tryingWay] = before; }
}
export const shortToday = () => data.draft ? data.draft.short || 0 : view.short?.day === today() ? view.short.minutes : 0;
export const exercise = (id: string | null | undefined) => exercises().find(e => e.id === id)!;
export const timed = (ex: Exercise) => ex.unit === 'seconds';
export const targetOf = (ex: Exercise, p: string) => { const t = ex.targets.find(t => t.user_id === p)!; return t.instead || t; };
// What this person does in that place: the exercise, or their own version of it. Sets are kept under the exercise itself for both.
export function doing(ex: Exercise, p: string): Exercise {
  const own = ex.targets?.find(t => t.user_id === p)?.instead;
  if (!own) return ex;
  const { exercise_id: id, rep_min, rep_max, rest_sec } = own;
  return { ...known(id), id, rep_min, rep_max, rest_sec, sets: ex.sets, targets: ex.targets, slot: ex.slot };
}
export const topOf = (ex: Exercise) => targetOf(ex, data.me!.id).target.sets[0].weight_kg || 0;

/* ---- People ---- */
export const lifters = () => workout().people.map(p => p.id);
export const together = () => workout().people.length > 1;
export const isShared = () => workout().mode === 'shared';
export const isMe = (p: string) => p === data.me?.id;
export const nameOf = (p: string): string => (isMe(p) ? data.me!.name : workout().people.find(x => x.id === p)?.name || data.partner?.name) || 'Your partner';
export const names = (list: string[]) => listWords(list.map(nameOf));
export const other = (p: string) => lifters().find(x => x !== p) || p;
// The versions that aren't the exercise itself, with whose they are.
export const versions = (ex: Exercise) => lifters().map(p => ({ p, own: doing(ex, p) })).filter(x => x.own.id !== ex.id);

/* ---- Sets ---- */
const fresh = (ex: Exercise, p: string): Row[] => targetOf(ex, p).target.sets.slice(0, ex.sets).map(s => ({ weight: s.weight_kg ?? 0, reps: s.reps, goal: targetOf(ex, p).target.target_reps, done: false }));
// Before a workout starts these are only shown. After that `fill` has put them in the workout, where they can change.
export const setsOf = (ex: Exercise, p: string): Row[] => (!trying && data.draft?.rows[ex.id]?.[p]) || fresh(ex, p);
export function fill() {
  const d = data.draft;
  if (d && data.catalogue) for (const ex of exercises()) for (const p of lifters()) (d.rows[ex.id] ||= {})[p] ||= fresh(ex, p);
}
export const nextRow = (ex: Exercise, p: string) => setsOf(ex, p).findIndex(r => !r.done);
export const hasLeft = (ex: Exercise, p: string) => nextRow(ex, p) >= 0;
export const isDone = (ex: Exercise) => lifters().every(p => !hasLeft(ex, p));
export const allRows = () => exercises().flatMap(ex => lifters().flatMap(p => setsOf(ex, p)));
export const feltOf = (ex: Exercise, p: string) => workout().felt[ex.id]?.[p];
// What could take its place: the ones that aren't in the workout yet.
export const swapsFor = (ex: Exercise) => {
  const taken = workout().slots.map(s => s.use);
  return ex.slot.options.filter(o => !taken.includes(o.exercise_id));
};
export const canSwap = (ex: Exercise) => swapsFor(ex).length > 0 && !lifters().some(p => setsOf(ex, p).some(r => r.done));
export const underWay = () => !!data.draft;

// The open exercise: the one tapped, otherwise the first unfinished one.
export const current = () => { const list = exercises(); return list.find(e => e.id === workout().open) || list.find(e => !isDone(e)) || null; };
// The next one with sets left: those after this first, then any that were skipped.
export function nextUp(ex: Exercise): Exercise | null {
  const list = exercises(), at = list.findIndex(e => e.id === ex.id);
  return [...list.slice(at + 1), ...list.slice(0, at)].find(e => !isDone(e)) || null;
}

/* ---- Paired exercises ---- Two neighbours done back to back: a set of each, then one rest. The API says which. */
// A pair is off when either one is left out today, or swapped for something that doesn't fit there.
export const canPair = () => {
  const list = exercises();
  return (workout().pairs || []).map(two => two.map(id => list.find(e => e.slot.planned_id === id))).filter((two): two is [Exercise, Exercise] => {
    const swapped = two.filter((e): e is Exercise => !!e && e.id !== e.slot.was);
    return two.every(Boolean) && swapped.length < 2 && swapped.every(e => e.keeps_pair);
  });
};
export const pairs = () => data.me!.pair_exercises ? canPair() : [];
export const pairOf = (ex: Exercise) => pairs().find(two => two.some(e => e.id === ex.id)) || null;
export const partnerOf = (ex: Exercise) => pairOf(ex)?.find(e => e.id !== ex.id) || null;
const setsDone = (ex: Exercise, p: string) => setsOf(ex, p).filter(r => r.done).length;
const rounds = (ex: Exercise) => Math.min(...lifters().map(p => setsDone(ex, p)));
// Whose set comes next after this exercise: itself, the other one of its pair, or a later exercise.
export function upNext(ex: Exercise): Exercise | null {
  const left = (pairOf(ex) || [ex]).filter(e => !isDone(e));
  return left.length ? left.reduce((a, b) => rounds(b) < rounds(a) ? b : a) : nextUp(ex);
}
// True between the two: this person has done a set of `ex` and not yet the matching one of the other.
export const straightOn = (ex: Exercise, p: string) => { const next = partnerOf(ex); return !!next && hasLeft(next, p) && setsDone(next, p) < setsDone(ex, p); };

/* ---- Sharing one pair ---- 'each': both at once. 'turns': swap after every set. 'blocks': one after the other. */
export const sharing = (ex: Exercise): string | null => isShared() ? ex.sharing || null : null;
export const oneAtATime = (ex: Exercise) => ['turns', 'blocks'].includes(sharing(ex) || '');
// Whose set it is. In blocks, someone who has finished steps aside.
export function lifterFor(ex: Exercise) {
  const p = workout().turn;
  return sharing(ex) === 'blocks' && !hasLeft(ex, p) && hasLeft(ex, other(p)) ? other(p) : p;
}
export const after = (ex: Exercise | null, p: string) => ex && hasLeft(ex, other(p)) ? other(p) : p;

/* ---- Weights ---- */
// What this person can load. A partner who trains with their own things has their own weights.
const loadsOf = (p: string) => isMe(p) || isShared() ? data.gear : data.training[workout().mode]?.people.find((x: any) => x.user_id === p)?.loads;
export const weightsOf = (ex: Exercise, p: string): number[] => {
  const { equipment } = doing(ex, p), loads = loadsOf(p);
  return (equipment.includes('kettlebell') ? loads?.kettlebell_weights_kg : equipment.includes('dumbbells') ? loads?.dumbbell_weights_kg : null) || [];
};
// The next weight that can really be loaded.
export function stepWeight(ex: Exercise, p: string, weight: number, dir: number): number {
  const own = weightsOf(ex, p), step = doing(ex, p).equipment.includes('kettlebell') ? 4 : 0.5;
  if (!own.length) return Math.min(300, Math.max(step, +(weight + dir * step).toFixed(2)));
  return (dir > 0 ? own.find(w => w > weight) : own.findLast(w => w < weight)) ?? weight;
}
// Plates for each end, or null when none are used.
export function platesFor(ex: Exercise, p: string, weight: number): number[] | null {
  if (!doing(ex, p).equipment.includes('dumbbells')) return null;
  const loads = loadsOf(p);
  if (loads) return loads.plate_loads.find((l: any) => l.weight_kg === weight)?.end || null;
  const { target, easy_set } = targetOf(ex, p); // an answer kept from before the API sent their weights
  return [...target.sets, easy_set].find(s => s?.weight_kg === weight)?.plates_per_end || null;
}
// One light set before the first heavy lift. It isn't logged.
export function easySet(ex: Exercise, p: string) {
  const easy = targetOf(ex, p).easy_set, rows = setsOf(ex, p);
  return data.me!.warm_up && easy && !rows.some(r => r.done) && easy.weight_kg < rows[0].weight ? easy : null;
}

/* ---- Bests ---- Weight and reps together, so 10 kg for 12 can beat 10.5 kg for 8. The API has the last word. */
const strength = (ex: Exercise, s: { weight: number; reps: number }) => ex.is_bodyweight ? s.reps : s.weight * (1 + s.reps / 30);
export function newBest(ex: Exercise, p: string): Row | null {
  const best = isMe(p) && data.bests.find(b => b.exercise_id === ex.id)?.set;
  if (!best) return null; // a first time isn't a new best
  const top = setsOf(ex, p).filter(r => r.done).reduce<Row | null>((a, r) => !a || strength(ex, r) > strength(ex, a) ? r : a, null);
  return top && strength(ex, top) > strength(ex, { weight: best.weight_kg, reps: best.reps }) ? top : null;
}

/* ---- Saving ---- */
function logOf(p: string) {
  const list: { exercise_id: string; felt: string | null; sets: object[] }[] = [];
  for (const ex of exercises()) {
    const rows = setsOf(ex, p), done = rows.filter(r => r.done), { id, is_bodyweight } = doing(ex, p);
    if (!done.length) continue;
    const felt = done.length === rows.length ? feltOf(ex, p) || null : null, sets = done.map(r => ({ ...(is_bodyweight ? {} : { weight_kg: r.weight }), reps: r.reps, target_reps: r.goal, guided: !!r.guided }));
    const had = list.find(x => x.exercise_id === id); // after swaps, their version can be the same in two places
    if (had) Object.assign(had, { felt: felt || had.felt, sets: [...had.sets, ...sets].slice(0, 12) }); else list.push({ exercise_id: id, felt, sets });
  }
  return list;
}
// A phone whose clock was put back has a start that is still to come, which the API can't take.
const rightClock = (d: Draft) => { if (Date.parse(d.started_at!) > Date.now()) d.started_at = new Date().toISOString(); };
function bodyOf(d: Draft, extra: object) {
  return {
    label: d.label, mode: d.mode, started_at: d.started_at, ...extra, exercises: logOf(data.me!.id),
    ...(together() && { partner: { user_id: other(data.me!.id), exercises: logOf(other(data.me!.id)) } })
  };
}
function queue(d: Draft, body: object) {
  d.revision++;
  data.outbox[d.id!] = { body: { revision: d.revision, ...body } };
}
// Call after every change. The phone has it before this returns; the API gets it when it can.
export function changed() {
  const d = data.draft;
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
  data.draft = { ...$state.snapshot(workout()) as Draft, id: newID(), started_at: new Date().toISOString(), touched: Date.now(), way: wayNow(), short: shortToday() };
  fill();
  save();
}
// Before the first set, who trains and how can still change.
export function rebuild() {
  if (!data.draft) return;
  const { id, started_at, label, short } = data.draft;
  data.draft = { ...withSwaps(makeDraft(label)), id, started_at, short, touched: Date.now() };
  data.draft.way = fitting();
  fill();
  save();
}
export function finish() {
  const d = data.draft!, idle = Date.now() - d.touched! > 3600e3; // finished long after the last set, so go by that set
  rightClock(d);
  const at = new Date(Math.max(Date.parse(d.started_at!), idle ? d.touched! : Date.now())).toISOString();
  const body = bodyOf(d, { status: 'finished', finished_at: at });
  queue(d, body);
  if (body.exercises.length) {
    const bests = exercises().filter(ex => newBest(ex, data.me!.id)).map(ex => ex.id);
    const before = data.bests.filter(b => bests.includes(b.exercise_id)).map(b => ({ exercise_id: b.exercise_id, ...b.set, performed_on: b.performed_on }));
    const day = dayFor(d.started_at!, at);
    data.earlier = justDone();
    data.done = { id: d.id!, label: d.label, mode: d.mode, name: d.name, performed_on: day, finished_at: at, exercises: body.exercises, new_bests: bests, bests_before: before };
    carryOver(day);
  }
  delete data.choices.swaps[d.label];
  data.stale = true;
  data.draft = null;
  Object.assign(view, { label: null, again: false, setup: false, short: null });
  save();
  saveCopies();
  syncSoon(0);
}
// Until the API has worked out the new targets, show what was just done.
function carryOver(day: string) {
  const done: Record<string, Record<string, Row[]>> = {};
  for (const ex of exercises()) for (const p of lifters()) (done[doing(ex, p).id] ||= {})[p] = setsOf(ex, p).filter(r => r.done);
  const every = Object.values(data.training).flatMap(t => t.workouts).flatMap(w => w.exercises).flatMap(s => [s, ...s.alternatives]);
  for (const option of every) for (const t of option.targets) for (const [id, target] of [[option.exercise_id, t.target], [t.instead?.exercise_id, t.instead?.target]]) {
    const rows = done[id]?.[t.user_id];
    if (!rows?.length) continue;
    const loads = target.sets.map((_: any, i: number) => rows[i] || rows.at(-1)).map((r: Row) => ({ weight_kg: target.sets[0].weight_kg === null ? null : target.weight_is_a_guess ? rows.at(-1)!.weight : r.weight, reps: r.reps, plates_per_end: null }));
    Object.assign(target, { sets: loads, last_time: { workout_id: data.draft!.id, performed_on: day, sets: rows.map(r => ({ weight_kg: r.weight || null, reps: r.reps })) }, increase: null, easier_offer: null, weight_is_a_guess: false });
  }
}
// Takes back what the API has of the workout under way, so none of it is kept.
const takeBack = (d: Draft) => { if (d.revision) data.outbox[d.id!] = { remove: true }; };
// From the first set again, with the same people and exercises.
export function restart() {
  const d = data.draft!;
  takeBack(d);
  data.draft = { ...d, id: newID(), revision: 0, sent: null, started_at: new Date().toISOString(), touched: Date.now(), rows: {}, felt: {}, tried: {}, turn: data.me!.id, open: null };
  fill();
  view.setup = false;
  save();
  syncSoon(0);
}
export function drop() {
  takeBack(data.draft!);
  data.draft = null;
  view.setup = false;
  save();
  syncSoon(0);
}
// The API sent a new target for one of your lifts.
export function useTarget(target: Target & { exercise_id: string }) {
  const lists = [...Object.values(data.training).flatMap(t => t.workouts).flatMap(w => w.exercises).flatMap(s => [s, ...s.alternatives]), ...workout().slots.flatMap(s => s.options)];
  for (const option of lists) if (option.exercise_id === target.exercise_id) {
    const mine = option.targets.find((t: any) => t.user_id === data.me!.id);
    // It can have more sets in one workout than in the other.
    if (mine) mine.target = { ...target, sets: Array.from({ length: option.sets }, (_, i) => target.sets[i] || target.sets.at(-1)) };
  }
  const rows = workout().rows[target.exercise_id];
  if (rows?.[data.me!.id]?.every(r => !r.done)) delete rows[data.me!.id];
  fill();
  data.stale = true;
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
  : sub.signedOut ? 'Saved on this phone' : Object.values(data.outbox).length ? 'Saved on phone' : 'Synced';
