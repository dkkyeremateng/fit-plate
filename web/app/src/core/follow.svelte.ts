// Follow along: runs the whole workout without a tap. It paces every rep with the figure,
// times each rest, ticks the sets and moves on. The warm-up before it and the cool-down after it are here too.
import { data, save } from './store.svelte';
import { sheetOpen, toast, toTop, ui } from './ui.svelte';
import { listWords, mmss, plural, reducedMotion } from './words';
import { GAP, beep, buzz, chime, eachAwake, everySecond, hush, letSleep, openAudio, say, stayAwake } from './sound.svelte';
import { clockOf, leadWith, phasesOf, variantName } from '../figures/clocks.svelte';
import { answerOf, asks } from './first.svelte';
import { EASY_SEC, breaks, coolSteps, cycleSec, ledSharing, moves, repSec, restAfter, twoSided, type Step } from './pace.svelte';
import { after, changed, current, doing, easySet, exercise, exercises, hasLeft, isDone, isShared, lifterFor, lifters, nameOf, nextRow, other, platesFor, setsOf, sharing, straightOn, timed, together, upNext, workout } from './session.svelte';
import type { Done, Exercise } from './types';

interface Turn { p: string; i: number }
// over: what comes after a gentle session. hold: stretches you hold, not moves.
interface Warm { name: string; hold: boolean; cool?: Done; over?: (finished: boolean) => void; steps: Step[]; i: number; ready: number; left: number; paused: boolean }
interface Guide {
  stage: 'break' | 'lift' | 'side' | 'end'; exId: string; who: Turn[]; easy: boolean; t: number; at: number; wait: number; paused: boolean;
  last: { exId: string; who: Turn[]; easy: boolean } | null; from: string | null; eased: Set<string>; loaded: Record<string, string>;
  extra: number; side: number; cap: number | null; change: boolean; fresh: boolean; swap: boolean; straight: boolean;
}
// What the phone is leading right now: the warm-up or cool-down, or the sets. One of them, or neither.
export const led = $state<{ warm: Warm | null; guide: Guide | null }>({ warm: null, guide: null });
// Filled in by workout.svelte.ts, which knows how a workout ends.
const rest = { stopTimers() {}, saveWorkout() {} };
export const finishWith = (how: typeof rest) => { Object.assign(rest, how); };

const READY = 10;    // the "get in position" call at the end of a rest
const COUNT_IN = 3;  // when carrying on in the middle of a set
const SAVE_SEC = 60; // at the end, before it saves by itself

/* ---------------------- Warm-up, cool-down and gentle sessions ---------------------- */
// cool: the finished workout when it is the cool-down. i: which step. ready: seconds before it starts. left: seconds of it.
let warmTimer: any = 0;
function stepTo(i: number, before = '') {
  const now = led.warm!.steps[i];
  Object.assign(led.warm!, { i, ready: breaks().warm_up, left: now.seconds, paused: false });
  clockOf(now.move).sec = 0; // the figure eases into a stretch again
  say(`${before}${now.turn === 2 ? `Other ${now.per_side}` : `${i ? 'Next' : led.warm!.name}, ${now.name}`}`);
}
function begin(kind: Pick<Warm, 'name' | 'hold' | 'cool' | 'over'>, steps: Step[], before?: string) {
  led.warm = { ...kind, steps, i: 0, ready: 0, left: 0, paused: false };
  stepTo(0, before);
  clearInterval(warmTimer);
  warmTimer = everySecond(eachAwake(() => { if (led.warm) warmSecond(); }));
}
export const startWarmUp = () => begin({ name: 'Warm-up', hold: false }, moves());
// The workout is saved before this, so leaving it loses nothing.
export function startCoolDown(done: Done, before?: string) {
  openAudio();
  stayAwake();
  begin({ name: 'Cool-down', hold: true, cool: done }, coolSteps(done), before);
  toTop();
}
// Stretches or easy moves, on a day without lifting.
export function startGentle(name: string, hold: boolean, steps: Step[], over: (finished: boolean) => void) {
  openAudio();
  stayAwake();
  begin({ name, hold, over }, steps);
  toTop();
}
function warmSecond() {
  if (led.warm!.paused || ui.tab !== 'workout' || document.hidden) return; // waits while you look at something else
  const starting = led.warm!.ready > 0;
  if (starting) led.warm!.ready--; else led.warm!.left--;
  if (starting && !led.warm!.ready) { beep(990, 0.35); }
  if (led.warm!.left <= 0) return nextWarmUp();
  if ((led.warm!.ready || led.warm!.left) <= 3 && (led.warm!.ready || !starting)) beep();
}
export const warmClock = () => { const sec = led.warm!.ready || led.warm!.left; return mmss(sec); };
export function stopWarmUp() {
  clearInterval(warmTimer);
  if (led.warm?.cool || led.warm?.over) letSleep();
  led.warm = null;
}
function endSteps(finished: boolean) {
  const { cool, over, name } = led.warm!;
  stopWarmUp();
  if (!cool && !over && data.me!.follow_along) return startGuide();
  if (cool && finished) {
    data.choices.cooled = cool.id;
    save();
  }
  if ((cool || over) && finished) {
    chime();
    say(`${name} done`);
    toast(`${name} done`);
  } else hush();
  if (over) over(finished); else toTop();
}
export function nextWarmUp() {
  if (led.warm!.i + 1 === led.warm!.steps.length) return endSteps(true);
  stepTo(led.warm!.i + 1);
}
export const endWarmUp = () => endSteps(false);
export const pauseWarmUp = () => { led.warm!.paused = !led.warm!.paused; };

/* ---------------------- The guide ---------------------- */
// stage: 'break' | 'lift' | 'side' | 'end'. exId and who: the set in hand or coming up. t: seconds into the stage. last: the set just done.
let timer: any = 0;

const ex = () => exercise(led.guide!.exId);
// What is being led: the exercise, or someone's own version. Two people led by one count are both counting reps, or both holding.
const acts = () => led.guide!.who.map(x => doing(ex(), x.p));
const act = () => acts()[0];
const cycle = () => Math.max(...acts().map(cycleSec)); // the slower one sets the pace
const rep = () => Math.max(...acts().map(repSec));
const sideWord = () => { const [a, ...rest] = acts(); return rest.every(b => a.per_side === b.per_side) ? a.per_side : 'side'; };
const takesTurns = (e: Exercise) => ['turns', 'blocks'].includes(ledSharing(e) || '');
const rowOf = (x: Turn) => setsOf(ex(), x.p)[x.i];
const repsOf = (x: Turn): number => led.guide!.easy ? easyReps(x) : led.guide!.cap ?? rowOf(x).reps;
const easyReps = (x: Turn) => easySet(ex(), x.p)?.reps ?? 8;
const most = () => Math.max(...led.guide!.who.map(repsOf));
const liftSec = () => timed(act()) ? most() : most() * cycle() - (cycle() - rep());
const repsBy = (t: number) => timed(act()) ? Math.floor(t) : Math.min(most(), Math.floor((t + cycle() - rep() + 1e-6) / cycle()));
// Worked out each time, so a change to the countdown times counts at once.
const breakSec = () => {
  const { last, swap, fresh, change, extra, straight } = led.guide!, own = breaks(), from = led.guide!.from && exercise(led.guide!.from);
  return (!from ? own.start : swap ? own.swap : straight ? own.pair : last?.easy && !fresh ? EASY_SEC : restAfter(from)) + (change ? own.plates : 0) + extra;
};
const length = () => ({ lift: liftSec, break: breakSec, side: () => breaks().side, end: () => SAVE_SEC })[led.guide!.stage]();
export const share = () => Math.min(100, led.guide!.t / length() * 100);
export const settling = () => length() - led.guide!.t > READY; // still changing plates, not yet getting into position
// Lifting waits while you look at something else. Rests carry on.
const away = () => ui.tab !== 'workout' || document.hidden || sheetOpen();

const moveName = (e: Exercise) => variantName(e.id) || e.name;
const weightFor = (e: Exercise, x: Turn, easy: boolean) => easy ? easySet(e, x.p)?.weight_kg ?? 0 : setsOf(e, x.p)[x.i].weight;
export const plates = (x: Turn, easy = led.guide!.easy) => platesFor(ex(), x.p, weightFor(ex(), x, easy));
export const weightNow = (x: Turn) => weightFor(ex(), x, led.guide!.easy);
// The dumbbells this person lifts with. Plates are tracked for each one, so a change is only called when one needs it.
// In a shared pair, each person's name stands for one of the two.
const bellsOf = (e: Exercise, p: string) => isShared() ? sharing(e) === 'each' ? [p] : lifters() : doing(e, p).one_dumbbell ? [p] : [p, `${p} second`];
const needsPlates = (e: Exercise, x: Turn, easy: boolean) => {
  const end = platesFor(e, x.p, weightFor(e, x, easy));
  return !!end && bellsOf(e, x.p).some(bell => led.guide!.loaded[bell] !== end.join());
};

// The next set to do: this exercise or the other one of its pair, then the ones after it, then any that were skipped.
function nextAct(want?: string) {
  const now: Exercise | undefined = exercise(want || led.guide!.exId), stay = now && !isDone(now) && (want || led.guide!.last?.easy); // asked for, or its easy set was just done
  const e = !now ? exercises().find(x => !isDone(x)) || null : stay ? now : upNext(now);
  if (!e) return null;
  let who = lifters().map(p => ({ p, i: nextRow(e, p) })).filter(x => x.i >= 0);
  if (takesTurns(e)) who = [who.find(x => x.p === lifterFor(e)) || who[0]];
  const light = who.filter(x => x.i === 0 && !led.guide!.eased.has(e.id + x.p) && easySet(e, x.p));
  return { e, who: light.length ? light : who, easy: light.length > 0 };
}

function beginBreak(want?: string) {
  const next = nextAct(want), last = want ? null : led.guide!.last;
  if (!next) return beginEnd();
  const { e, who, easy } = next, same = last?.exId === e.id, change = who.some(x => needsPlates(e, x, easy));
  const swap = same && !last.easy && ledSharing(e) === 'turns' && last.who[0].p !== who[0].p;
  const asked = !!last && !last.easy && last.who.some(x => asks(exercise(last.exId), x.p) && !answerOf(exercise(last.exId), x.p));
  const straight = !!last && !last.easy && !same && straightOn(exercise(last.exId), who[0].p);
  // After a short set, aim for the bottom of the range again instead of repeating it.
  if (!easy) who.forEach(x => { const row = setsOf(e, x.p)[x.i], { is_bodyweight, rep_min } = doing(e, x.p); if (!row.own && !is_bodyweight) row.reps = Math.max(row.reps, Math.min(row.goal, rep_min)); });
  Object.assign(led.guide!, { exId: e.id, who, easy, stage: 'break', t: 0, from: last?.exId || null, extra: 0, side: 0, cap: null, wait: 0, change, fresh: !same, swap, straight });
  workout().open = e.id;
  acts().forEach(a => Object.assign(clockOf(a.id), { sec: 0, paused: reducedMotion }));
  const people = together() ? `${listWords(who.map(x => nameOf(x.p)))}. ` : '', name = twoMoves() ? '' : `${moveName(act())}. `;
  say(`${last ? swap ? 'Swap. ' : straight ? 'Straight on. ' : 'Rest. ' : 'Get ready. '}${last ? 'Next, ' : ''}${people}${same && !last!.easy ? setWords() : `${name}${spec(true)}`}. ${change ? loadWords() : ''}${asked ? ' How was that weight? Answer on the screen' : ''}`);
}
// The weight or reps of the set coming up changed during the rest, so the plates and the time for them can too.
export function replan(id: string, p: string) {
  const g = led.guide;
  if (g?.stage !== 'break' || g.easy || g.exId !== id || !g.who.some(x => x.p === p)) return;
  const had = g.change;
  g.change = g.who.some(x => needsPlates(ex(), x, false));
  if (had && !g.change) g.t = Math.min(g.t, Math.max(0, length() - READY)); // less time, but never straight into the set
  say(`${spec(true)}. ${g.change ? loadWords() : ''}`);
}
export const setWords = () => led.guide!.easy ? 'an easy set' : `set ${led.guide!.who[0].i + 1} of ${setsOf(ex(), led.guide!.who[0].p).length}`;
// Two people doing a version each, at the same time.
export const twoMoves = () => new Set(acts().map(a => a.id)).size > 1;
// "10 reps each side at 8 kg". Spoken, it says kilos.
export function specOf(x: Turn, spoken = false) {
  const e = doing(ex(), x.p), n = repsOf(x), weight = e.is_bodyweight ? 0 : weightNow(x);
  return `${timed(e) ? plural(n, 'second') : `${plural(n, 'rep')}${e.per_side ? ` each ${e.per_side}` : ''}`}${weight ? ` at ${weight} ${spoken ? 'kilos' : 'kg'}` : ''}`;
}
export function spec(spoken = false) {
  const two = twoMoves(), one = (x: Turn) => `${two ? `${moveName(doing(ex(), x.p))}, ` : ''}${specOf(x, spoken)}`;
  const all = led.guide!.who.map(one), same = new Set(all).size === 1;
  return `${led.guide!.easy ? 'Easy set, ' : ''}${same ? all[0] : led.guide!.who.map((x, i) => `${nameOf(x.p)} ${all[i]}`).join(', ')}`;
}
const loadWords = () => led.guide!.who.filter(x => needsPlates(ex(), x, led.guide!.easy)).map(x => {
  const end = plates(x)!, sizes = [...new Set(end)].map(kg => { const n = end.filter(y => y === kg).length; return `${['', 'one', 'two', 'three', 'four'][n] || n} ${kg} kilo plate${n > 1 ? 's' : ''}`; });
  return `${led.guide!.who.length > 1 ? `${nameOf(x.p)}, ` : ''}load ${listWords(sizes)} on each end${doing(ex(), x.p).one_dumbbell ? '' : ' of both dumbbells'}.`;
}).join(' ');

function beginLift() {
  const e = ex(), { who } = led.guide!;
  who.forEach(x => {
    const end = plates(x);
    if (end) bellsOf(e, x.p).forEach(bell => { led.guide!.loaded[bell] = end.join(); });
  });
  Object.assign(led.guide!, { stage: 'lift', t: 0, wait: 0 });
  acts().forEach(a => Object.assign(clockOf(a.id), { sec: 0, paused: reducedMotion }));
  beep(990, 0.35);
  if (!led.guide!.side) buzz(); // the rest is over
  say(!led.guide!.side && together() && who.length === 1 ? `${nameOf(who[0].p)}, go` : 'Go');
  toTop();
}

// The set is over. `n` is how many were done, when it was stopped early.
function endLift(n?: number) {
  const e = ex(), { who, easy, side } = led.guide!;
  if (n !== undefined) led.guide!.cap = n;
  if (twoSided(act()) && side === 0) {
    Object.assign(led.guide!, { stage: 'side', side: 1, t: 0, wait: 0 });
    say(`Switch ${sideWord()}s`);
    return;
  }
  if (easy) who.forEach(x => led.guide!.eased.add(e.id + x.p));
  else {
    who.forEach(x => {
      const row = rowOf(x), full = row.reps;
      row.reps = Math.min(full, led.guide!.cap ?? full);
      Object.assign(row, { done: true, guided: row.reps === full });
    });
    // Hand over the dumbbells.
    const p = who[0].p;
    if (ledSharing(e) === 'turns') workout().turn = after(e, p);
    if (sharing(e) === 'blocks') workout().turn = hasLeft(e, p) ? p : other(p);
    changed();
  }
  led.guide!.last = { exId: e.id, who, easy };
  beep(520, 0.5);
  beginBreak();
}

function beginEnd() {
  Object.assign(led.guide!, { stage: 'end', t: 0, wait: 0 });
  workout().open = null;
  chime();
  say("Well done. That's every set");
  toTop();
}

function tick() {
  const now = Date.now(), dt = Math.max(0, now - led.guide!.at) / 1000;
  led.guide!.at = now;
  if (led.guide!.paused) return;
  const unseen = away() || dt > GAP; // a phone that was locked runs nothing at all, then everything at once
  if (['lift', 'side'].includes(led.guide!.stage) && unseen) {
    if (led.guide!.stage === 'lift') led.guide!.wait = COUNT_IN;
    return;
  }
  if (led.guide!.wait > 0) {
    if (Math.ceil(led.guide!.wait - dt) < Math.ceil(led.guide!.wait)) beep();
    led.guide!.wait -= dt;
    return;
  }
  const len = length(), before = led.guide!.t;
  led.guide!.t = Math.min(len, before + dt);
  if (led.guide!.stage === 'break' && unseen) led.guide!.t = Math.min(led.guide!.t, Math.max(0, len - COUNT_IN - 1)); // the next set waits for you
  if (led.guide!.stage === 'end' && sheetOpen()) led.guide!.t = before;
  const passed = (left: number) => len - before > left && len - led.guide!.t <= left;
  if (led.guide!.stage === 'lift' && !timed(act())) {
    const n = repsBy(led.guide!.t);
    if (n > repsBy(before)) {
      const stop = led.guide!.who.filter(x => repsOf(x) === n && n < most()).map(x => nameOf(x.p));
      if (!say(`${n}${stop.length ? `. ${listWords(stop)}, stop` : n === most() - 1 ? '. Last one' : ''}`)) beep(700, 0.08);
    }
  } else if (led.guide!.stage !== 'end') {
    if (led.guide!.stage === 'break' && len > READY + 5 && passed(READY)) {
      say('Ten seconds. Get in position');
    }
    if (led.guide!.stage === 'lift' && len >= 30 && passed(10)) say('Ten seconds left');
    if (led.guide!.stage === 'lift') led.guide!.who.forEach(x => { const n = repsOf(x); if (n < len && before < n && led.guide!.t >= n) say(`${nameOf(x.p)}, stop`); });
    [3, 2, 1].forEach(left => { if (passed(left)) beep(); });
  }
  if (led.guide!.t < len) return;
  if (led.guide!.stage === 'lift') endLift();
  else if (led.guide!.stage === 'end') rest.saveWorkout();
  else beginLift();
}

// Where the figure should be, so it moves exactly with the count. null lets it play freely.
leadWith((id: string) => {
  if (!led.guide?.exId || ui.tab !== 'workout' || led.guide.stage === 'end') return null;
  const e = ex() && acts().find(a => a.id === id);
  if (!e) return null;
  if (led.guide!.stage === 'break') return led.guide!.fresh && settling() ? null : 0;
  if (led.guide!.stage !== 'lift') return 0;
  const running = !led.guide!.paused && !(led.guide!.wait > 0) && !away();
  const t = Math.min(liftSec(), led.guide!.t + (running ? Math.max(0, Date.now() - led.guide!.at) / 1000 : 0));
  if (timed(e)) return t;
  const into = t % cycle();
  return into >= repSec(e) || t >= liftSec() ? 0 : into;
});

// The words and numbers that change while nothing else does.
export function guideNow(): { big: number; small: string; word: string } {
  const { stage, t, wait, paused } = led.guide!, left = Math.max(0, Math.ceil(length() - t - 1e-6)), secs = (word: string) => ({ big: left, small: 'seconds', word });
  if (stage === 'end') return secs(paused ? 'Paused' : 'Saving your workout soon');
  const e = act(), counting = stage === 'lift' && !timed(e);
  if (paused) return counting ? { big: repsBy(t), small: `of ${most()}`, word: 'Paused' } : secs('Paused');
  if (stage === 'side') return secs(`Switch ${sideWord()}s`);
  if (stage === 'break') return secs(left <= READY ? 'Get in position' : led.guide!.change ? 'Change the plates' : led.guide!.from ? led.guide!.swap ? 'Swap over' : led.guide!.straight ? 'Straight on' : 'Rest' : 'Get ready');
  if (wait > 0) return { big: Math.ceil(wait), small: 'seconds', word: 'Carry on in' };
  if (timed(e)) return secs('Hold');
  let into = t % cycle(), i = 0;
  const phases = phasesOf(e.id), done = repsBy(t);
  while (i < phases.length && into >= phases[i][1]) into -= phases[i++][1];
  return { big: Math.min(most(), i < phases.length ? done + 1 : done), small: `of ${most()}`, word: i < phases.length ? phases[i][0] : 'Breathe' };
}

export function startGuide() {
  openAudio();
  rest.stopTimers();
  clearInterval(timer);
  led.guide = { stage: 'break', exId: '', who: [], easy: false, t: 0, at: Date.now(), wait: 0, paused: false, last: null, from: null, eased: new Set(), loaded: {}, extra: 0, side: 0, cap: null, change: false, fresh: false, swap: false, straight: false };
  stayAwake();
  timer = setInterval(tick, 100);
  beginBreak(current()?.id);
  toTop();
}
export function stopGuide() {
  if (!led.guide) return;
  clearInterval(timer);
  led.guide = null;
  hush();
}
// The people or exercises changed while it was running, for example in another tab.
export const guideLost = () => !!led.guide && led.guide!.stage !== 'end' && !(ex() && led.guide!.who.every(x => lifters().includes(x.p) && rowOf(x) && !rowOf(x).done));
// A tap on another exercise goes there next. False means it is finished, so there is nothing to lead.
export function guideTo(id: string) {
  if (isDone(exercise(id))) { stopGuide(); return false; }
  led.guide!.paused = false;
  beginBreak(id);
  toTop();
  return true;
}
// An exercise was swapped while the phone leads. The one in hand begins again as the new one, and any other waits for its turn.
// False means nothing is being led.
export function guideSwap(id: string, use: string) {
  const g = led.guide;
  if (!g) return false;
  if (g.last?.exId === id) g.last = null; // only its easy set was done
  if (g.from === id) g.from = null;
  if (g.exId === id) guideTo(use);
  return true;
}

export function guideByHand() {
  workout().open = led.guide!.stage === 'end' ? null : led.guide!.exId;
  stopGuide();
  toTop();
}
export function pauseGuide() {
  openAudio();
  led.guide!.paused = !led.guide!.paused;
  if (led.guide!.paused) hush();
  else if (led.guide!.stage === 'lift') led.guide!.wait = COUNT_IN;
}
export function guideNext() {
  if (led.guide!.stage === 'end') return rest.saveWorkout();
  led.guide!.paused = false;
  if (led.guide!.stage !== 'lift') return beginLift();
  const n = repsBy(led.guide!.t);
  if (n < 1) return toast(timed(act()) ? 'Hold for a second first' : 'Finish one rep first');
  endLift(n);
}
export const guideLonger = () => { led.guide!.extra += 15; };
// More or fewer reps for one person, before a set. The rest of their sets follow, and it is what they aim for from now on.
export function planReps({ p, i }: Turn, dir: number) {
  const rows = setsOf(ex(), p), reps = Math.min(600, Math.max(1, rows[i].reps + dir * (timed(doing(ex(), p)) ? 5 : 1)));
  rows.slice(i).forEach(r => { if (!r.done) Object.assign(r, { reps, goal: reps, own: true }); });
  changed();
}
// Put the last set right, without stopping.
export function fixLast(p: string, dir: number) {
  const last = led.guide!.last!, e = exercise(last.exId), row = setsOf(e, p)[last.who.find(x => x.p === p)!.i];
  row.reps = Math.max(1, row.reps + dir * (timed(doing(e, p)) ? 5 : 1));
  row.guided = false;
  changed();
}
export const felt = () => { if (led.guide?.stage === 'end') led.guide!.t = 0; }; // answering gives more time
