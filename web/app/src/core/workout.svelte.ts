// What can be done with a workout: start, log, rest, finish, leave. The screens call these and show what comes of it.
import { call, why } from './api';
import { keep, recoveryOn } from './recovery.svelte';
import { data, save, today } from './store.svelte';
import { sync } from './sync.svelte';
import { ask, bring, closeSheet, isOpen, toast, toTop, ui } from './ui.svelte';
import { plural } from './words';
import { letSleep, openAudio, say, stayAwake } from './sound.svelte';
import { breaks, restAfter, stretches } from './pace.svelte';
import { answer, forget } from './first.svelte';
import { felt, finishWith, guideTo, led, replan, startCoolDown, startGuide, startWarmUp, stopGuide, stopWarmUp } from './follow.svelte';
import { allRows, changed, current, doing, doneToday, drop, exercise, exercises, finish, hasLeft, isDone, lifters, nameOf, nextUp, oneAtATime, other, pairOf, rebuild, restart, setsOf, sharing, start, stepWeight, straightOn, timed, together, underWay, upNext, useTarget, view, workout } from './session.svelte';
import type { HowHeavy } from './types';
import { clock, handOver, rest, startRest, stopClock, stopRest, whenRested } from './timers.svelte';

// Bring the next thing to tap into view. A new exercise shows from the top, so you see what it is.
let seen: string | null = null;
function reveal(p: string) {
  const now = underWay() ? current()?.id || null : null, moved = now !== seen;
  seen = now;
  if (moved && now) toTop(); else bring(`[data-active-set="${p}"], [data-active-set], [data-finish]`);
}
export const stopTimers = () => { stopRest(); stopClock(); stopWarmUp(); stopGuide(); };

/* ---------------------- Before and after ---------------------- */
export function startWorkout() {
  const back = backWords();
  if (!back) return startNow();
  const choose = (lighter: boolean) => async () => {
    openAudio();
    if (asking) return;
    asking = true;
    // The new weights come from the API. Without a connection they start with the ones they had, and the question stays.
    if (await answerBreak(lighter, false)) { await sync(); if (data.stale) await sync(); } else if (lighter) toast("These are your usual weights, because lighter ones need a connection. Lower them as you go");
    asking = false;
    if (!underWay() && data.me) startNow();
  };
  ask({ title: 'Welcome back', body: back, closes: true, yes: 'Start lighter', no: 'Keep my weights', onYes: choose(true), onNo: choose(false) });
}
let asking = false;
// After a break, before they lift what they did then. Empty when there is nothing to ask.
export function backWords() {
  const back = data.training.solo?.break_offer;
  return back ? `It has been ${plural(back.days_away, 'day')}. Start ${back.percent_lighter}% lighter for now?` : '';
}
function startNow() {
  openAudio(); // needs this tap
  stopTimers(); // stretches that were left waiting
  if (recoveryOn()?.rest_day) keep({ rest_day: false }); // training after all
  start();
  if (isOpen('block')) closeSheet('block');
  ui.tab = 'workout';
  begin();
}
function begin() {
  seen = current()?.id || null;
  if (data.me!.follow_along) stayAwake();
  if (data.me!.warm_up) startWarmUp();
  else if (data.me!.follow_along) return startGuide();
  stopClock();
  toTop();
}
export const switchWorkout = (label: string) => { view.label = label; };
export const setShort = (minutes: number) => { view.short = minutes ? { minutes, day: today() } : null; };
export const coolDownNow = () => { const done = doneToday(); if (done) startCoolDown(done); };
export const startAnother = () => { view.again = true; toTop(); };
export function setUp(change: Record<string, any>) {
  Object.assign(data.choices, change);
  save();
  if (underWay()) { stopTimers(); rebuild(); } else stopClock();
}
export const setTimer = (timer: string) => { data.choices.timer = timer; save(); stopClock(); };
export const setTurnSec = (sec: number) => { data.choices.turnSec = sec; save(); stopClock(); };

export const setsDone = () => { const rows = allRows(); return { done: rows.filter(r => r.done).length, all: rows.length }; };
export function finishWorkout() {
  const { done, all } = setsDone();
  if (done === all) return saveWorkout();
  ask({ title: `Finish with ${done} of ${all} sets done?`, body: 'Only ticked sets are saved to your history.', yes: 'Finish workout', no: 'Keep going', onYes: saveWorkout });
}
// Both throw ticked sets away, so they ask first when there are any.
function throwAway(title: string, yes: string, then: () => void) {
  const { done } = setsDone();
  if (!done) return then();
  ask({ title, body: `${done === 1 ? 'The set you ticked' : `The ${done} sets ${together() ? 'you both' : 'you'} ticked`} will be cleared and won't be in your history.`, yes, no: 'Keep going', danger: true, onYes: then });
}
export const restartWorkout = () => throwAway('Start this workout again?', 'Start again', () => {
  openAudio();
  stopTimers();
  restart();
  begin();
  toast('Started again');
});
export const leaveWorkout = () => throwAway('Leave this workout?', 'Leave', () => { stopTimers(); letSleep(); drop(); toTop(); });
// Then the cool-down starts, for people who want it. Not after a workout that was left open for hours.
export function saveWorkout(late = false) {
  if (!data.draft || !setsDone().done) return;
  // With only a partner's sets there is nothing of yours to show or stretch for.
  const mine = exercises().some(ex => setsOf(ex, data.me!.id).some(r => r.done)), wasLed = !!led.guide, cool = !late && mine && data.me!.cool_down && stretches().length;
  stopTimers();
  if (!cool) {
    if (wasLed) say('Workout saved');
    letSleep();
  }
  finish();
  const bests = mine ? data.done!.new_bests.length : 0;
  if (cool) startCoolDown(data.done!, 'Workout saved. ');
  else toTop();
  toast(bests ? `Workout saved with ${plural(bests, 'new best')}` : 'Workout saved');
}
finishWith({ stopTimers, saveWorkout: () => saveWorkout() });

// A workout left open for hours was probably over.
export function leftOpen() {
  const d = data.draft;
  if (!d || Date.now() - d.touched! < 4 * 3600e3) return;
  const { done, all } = setsDone();
  if (!done) return drop();
  ask({ title: `Finish your ${d.name.toLowerCase()} workout?`, body: `You did ${done} of ${all} sets on ${new Date(d.touched!).toLocaleDateString('en-GB', { weekday: 'long' })} and didn't finish it.`, yes: 'Save it', no: 'Carry on', onYes: () => saveWorkout(true), onNo: changed });
}

/* ---------------------- Logging by hand ---------------------- */
export function openExercise(id: string) {
  if (led.guide && guideTo(id)) return;
  workout().open = id;
  seen = null;
  changed();
  reveal(workout().turn);
}
export function nextExercise(id: string) {
  stopRest();
  if (ui.tab === 'workout') return openExercise(id);
  workout().open = id;
}
whenRested(nextExercise);
export function adjustSet(id: string, i: number, field: 'weight' | 'reps', dir: number, p: string) {
  const ex = exercise(id), rows = setsOf(ex, p);
  if (field === 'weight') {
    const weight = stepWeight(ex, p, rows[i].weight, dir);
    rows.slice(i).forEach(r => { if (!r.done) r.weight = weight; }); // the later sets follow, so you only dial it in once
  } else {
    rows[i].reps = Math.min(600, Math.max(1, rows[i].reps + dir * (timed(doing(ex, p)) ? 5 : 1)));
    rows[i].own = true; // chosen by hand
  }
  changed();
}
export function logSet(id: string, i: number, p: string) {
  const ex = exercise(id), row = setsOf(ex, p)[i], style = sharing(ex);
  if (row.done) return;
  Object.assign(row, { done: true, guided: false });
  workout().open = id;
  view.setup = false;
  const finished = isDone(ex), more = hasLeft(ex, p), over = finished && (pairOf(ex) || []).every(isDone); // the whole pair, when it is in one
  const stay = over && !clock.on; // to ask how it felt. A running clock moves on by itself
  const wait = () => { startRest(straightOn(ex, p) ? breaks().pair : restAfter(ex)); rest.who.add(p); };
  if (style === 'turns') handOver(p);
  else if (style === 'blocks') {
    // Between their own sets they rest. After the last one, the other person loads up.
    workout().turn = more ? p : other(p);
    if (more) wait();
    else {
      stopRest();
      if (!finished) toast(`Change the plates for ${nameOf(other(p))}`);
    }
  } else if (style || !together() || data.choices.timer === 'rest') wait();
  if (finished && !nextUp(ex)) stopRest(); // that was the whole workout
  if (!over && pairOf(ex)) workout().open = upNext(ex)!.id;
  else if (finished && !stay) workout().open = null;
  changed();
  if (!stay) reveal(oneAtATime(ex) ? workout().turn : p);
}
export function undoSet(id: string, i: number, p: string) {
  const ex = exercise(id);
  forget(ex, p, i);
  Object.assign(setsOf(ex, p)[i], { done: false, guided: false });
  delete workout().felt[id]?.[p];
  workout().open = id;
  if (rest.who.delete(p) && !rest.who.size) stopRest();
  changed();
}
export function startSet(p: string) {
  rest.who.delete(p);
  if (![...rest.who].some(q => lifters().includes(q) && hasLeft(current()!, q))) stopRest();
  reveal(p);
}
export const giveTurn = (p: string) => { workout().turn = p; Object.assign(clock, { phase: 'work', sec: data.choices.turnSec, passed: false }); changed(); };
export function feel(id: string, p: string, how: string) {
  const all = workout().felt[id] ||= {};
  if (all[p] === how) delete all[p]; else all[p] = how; // tap again to clear it
  felt();
  changed();
}
// How a first weight was. The sets that are left change with it.
export function howHeavy(id: string, p: string, how: HowHeavy) {
  answer(exercise(id), p, how);
  changed();
  replan(id, p);
}
// Finished or deleted on another device, or changed in another tab while it was being led.
export function checkDraft(lost: () => boolean) {
  if (data.draft?.gone) {
    stopTimers();
    data.draft = null;
    save();
    toast('This workout was finished on another device');
  }
  if (lost()) {
    stopGuide();
    toast('Your workout changed, so follow along has stopped');
  }
}

/* ---------------------- Answers that need the API ---------------------- */
async function send(request: () => Promise<any>, use: (answer: any) => void) {
  try { use(await request()); return true; } catch (error) { toast(why(error)); return false; }
}
export const undoIncrease = (id: string) => send(() => call('POST', `/v1/training/targets/${id}/undo`), useTarget);
export const answerEasier = (id: string, accept: boolean) => send(() => call('POST', `/v1/training/targets/${id}/easier`, { accept }), useTarget);
export const answerBreak = (accept: boolean, fetch = true) => send(() => call('POST', '/v1/training/break', { accept }), () => {
  for (const t of Object.values(data.training)) t.break_offer = null;
  data.stale = true;
  if (fetch) sync();
  toast(accept ? 'Lighter start set' : 'Weights kept');
});
export const refused = () => Object.entries(data.outbox).find(([, x]) => x.refused);
export const retrySend = (id: string) => { delete data.outbox[id].refused; save(); sync(); };
export const dropSend = (id: string) => ask({
  title: 'Remove this workout?', body: 'Its sets are only on this phone, so they will be gone.', yes: 'Remove', no: 'Keep it', danger: true,
  onYes() {
    delete data.outbox[id];
    const left = [data.done, ...data.earlier].filter(w => w && w.id !== id);
    Object.assign(data, { done: left[0] || null, earlier: left.slice(1) });
    data.stale = true;
    save();
    sync();
  }
});
