// Follow along: runs the whole workout without a tap. It paces every rep with the figure,
// times each rest, ticks the sets and moves on. The warm-up before it and the cool-down after it are here too.
import { state, save } from './store.js';
import { $, actions, listWords, plural, reducedMotion, sheetOpen, toast } from './ui.js';
import { GAP, beep, buzz, chime, eachAwake, everySecond, hush, letSleep, openAudio, say, stayAwake } from './sound.js';
import { demoClock, leadWith, variantName } from './demos.js';
import { EASY_SEC, breaks, coolSteps, cycleSec, moves, phasesOf, repSec, restAfter, twoSided } from './pace.js';
import { after, changed, current, easySet, exercise, exercises, hasLeft, isDone, isShared, lifterFor, lifters, nameOf, nextRow, oneAtATime, other, platesFor, rawName, setsOf, sharing, straightOn, timed, together, upNext, workout } from './session.js';
import { app } from './hub.js';

const READY = 10;    // the "get in position" call at the end of a rest
const COUNT_IN = 3;  // when carrying on in the middle of a set
const SAVE_SEC = 60; // at the end, before it saves by itself

/* ---------------------- Warm-up and cool-down ---------------------- */
// { cool: the finished workout when it is the cool-down, steps, i: which step, ready: seconds before it starts, left: seconds, paused }
export let warm = null;
let warmTimer = 0;
function stepTo(i, before = '') {
  const now = warm.steps[i];
  Object.assign(warm, { i, ready: breaks().warm_up, left: now.seconds, paused: false });
  demoClock(now.move).sec = 0; // the figure eases into a stretch again
  say(`${before}${now.turn === 2 ? `Other ${now.per_side}` : `${i ? 'Next' : warm.cool ? 'Cool-down' : 'Warm-up'}, ${now.name}`}`);
}
function begin(steps, cool, before) {
  warm = { cool, steps };
  stepTo(0, before);
  clearInterval(warmTimer);
  warmTimer = everySecond(eachAwake(() => { if (warm) warmSecond(); }));
}
export const startWarmUp = () => begin(moves());
// The workout is saved before this, so leaving it loses nothing.
export function startCoolDown(done, before) {
  openAudio();
  stayAwake();
  begin(coolSteps(done), done, before);
  app.render();
  scrollTo({ top: 0 });
}
function warmSecond() {
  if (warm.paused || app.tab !== 'workout' || document.hidden) return; // waits while you look at something else
  const starting = warm.ready > 0;
  if (starting) warm.ready--; else warm.left--;
  if (starting && !warm.ready) { beep(990, 0.35); app.dock(); }
  if (warm.left <= 0) return actions.nextWarmUp();
  if ((warm.ready || warm.left) <= 3 && (warm.ready || !starting)) beep();
  if ($('warm-left')) $('warm-left').textContent = warmClock();
}
export const warmClock = () => { const sec = warm.ready || warm.left; return `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`; };
export function stopWarmUp() {
  clearInterval(warmTimer);
  if (warm?.cool) letSleep();
  warm = null;
}
function endSteps(finished) {
  const { cool } = warm;
  stopWarmUp();
  if (!cool && state.me.follow_along) return startGuide();
  if (cool && finished) {
    state.choices.cooled = cool.id;
    save();
    chime();
    say('Cool-down done');
    toast('Cool-down done');
  } else hush();
  app.render();
  scrollTo({ top: 0 });
}
actions.nextWarmUp = () => {
  if (warm.i + 1 === warm.steps.length) return endSteps(true);
  stepTo(warm.i + 1);
  app.render();
};
actions.endWarmUp = () => endSteps(false);
actions.pauseWarmUp = () => { warm.paused = !warm.paused; app.dock(); };

/* ---------------------- The guide ---------------------- */
// stage: 'break' | 'lift' | 'side' | 'end'. exId and who: the set in hand or coming up. t: seconds into the stage. last: the set just done.
export let guide = null;
let timer = 0;

const ex = () => exercise(guide.exId);
const rowOf = x => setsOf(ex(), x.p)[x.i];
const repsOf = x => guide.easy ? easyReps(x) : guide.cap ?? rowOf(x).reps;
const easyReps = x => easySet(ex(), x.p)?.reps ?? 8;
const most = () => Math.max(...guide.who.map(repsOf));
const liftSec = () => timed(ex()) ? most() : most() * cycleSec(ex()) - (cycleSec(ex()) - repSec(ex()));
const repsBy = t => timed(ex()) ? Math.floor(t) : Math.min(most(), Math.floor((t + cycleSec(ex()) - repSec(ex()) + 1e-6) / cycleSec(ex())));
// Worked out each time, so a change to the countdown times counts at once.
const breakSec = () => {
  const { last, swap, fresh, change, extra, straight } = guide, own = breaks(), from = guide.from && exercise(guide.from);
  return (!from ? own.start : swap ? own.swap : straight ? own.pair : last.easy && !fresh ? EASY_SEC : restAfter(from)) + (change ? own.plates : 0) + extra;
};
const length = () => ({ lift: liftSec, break: breakSec, side: () => breaks().side, end: () => SAVE_SEC })[guide.stage]();
export const share = () => Math.min(100, guide.t / length() * 100);
export const settling = () => length() - guide.t > READY; // still changing plates, not yet getting into position
// Lifting waits while you look at something else. Rests carry on.
const away = () => app.tab !== 'workout' || document.hidden || sheetOpen();

const moveName = e => variantName(e.id) || e.name;
const weightFor = (e, x, easy) => easy ? easySet(e, x.p)?.weight_kg ?? 0 : setsOf(e, x.p)[x.i].weight;
export const plates = (x, easy = guide.easy) => platesFor(ex(), x.p, weightFor(ex(), x, easy));
export const weightNow = x => weightFor(ex(), x, guide.easy);
// The dumbbells this person lifts with. Plates are tracked for each one, so a change is only called when one needs it.
// In a shared pair, each person's name stands for one of the two.
const bellsOf = (e, p) => isShared() ? sharing(e) === 'each' ? [p] : lifters() : e.one_dumbbell ? [p] : [p, `${p} second`];
const needsPlates = (e, x, easy) => {
  const end = platesFor(e, x.p, weightFor(e, x, easy));
  return !!end && bellsOf(e, x.p).some(bell => guide.loaded[bell] !== end.join());
};

// The next set to do: this exercise or the other one of its pair, then the ones after it, then any that were skipped.
function nextAct(want) {
  const now = exercise(want || guide.exId), stay = now && !isDone(now) && (want || guide.last?.easy); // asked for, or its easy set was just done
  const e = !now ? exercises().find(x => !isDone(x)) : stay ? now : upNext(now);
  if (!e) return null;
  let who = lifters().map(p => ({ p, i: nextRow(e, p) })).filter(x => x.i >= 0);
  if (oneAtATime(e)) who = [who.find(x => x.p === lifterFor(e)) || who[0]];
  const light = who.filter(x => x.i === 0 && !guide.eased.has(e.id + x.p) && easySet(e, x.p));
  return { e, who: light.length ? light : who, easy: light.length > 0 };
}

function beginBreak(want) {
  const next = nextAct(want), last = want ? null : guide.last;
  if (!next) return beginEnd();
  const { e, who, easy } = next, same = last?.exId === e.id, change = who.some(x => needsPlates(e, x, easy));
  const swap = same && !last.easy && sharing(e) === 'turns' && last.who[0].p !== who[0].p;
  const straight = !!last && !last.easy && !same && straightOn(exercise(last.exId), who[0].p);
  // After a short set, aim for the bottom of the range again instead of repeating it.
  if (!easy && !e.is_bodyweight) who.forEach(x => { const row = setsOf(e, x.p)[x.i]; if (!row.own) row.reps = Math.max(row.reps, Math.min(row.goal, e.rep_min)); });
  Object.assign(guide, { exId: e.id, who, easy, stage: 'break', t: 0, from: last?.exId || null, extra: 0, side: 0, cap: null, wait: 0, change, fresh: !same, swap, straight });
  workout().open = e.id;
  Object.assign(demoClock(e.id), { sec: 0, paused: reducedMotion });
  const people = together() ? `${listWords(who.map(x => rawName(x.p)))}. ` : '';
  say(`${last ? swap ? 'Swap. ' : straight ? 'Straight on. ' : 'Rest. ' : 'Get ready. '}${last ? 'Next, ' : ''}${people}${same && !last.easy ? setWords() : `${moveName(e)}. ${spec(true)}`}. ${change ? loadWords() : ''}`);
  app.render();
}
export const setWords = () => guide.easy ? 'an easy set' : `set ${guide.who[0].i + 1} of ${setsOf(ex(), guide.who[0].p).length}`;
// "10 reps each side at 8 kg". Spoken, it says kilos.
export function spec(spoken) {
  const e = ex(), one = x => {
    const n = repsOf(x), weight = e.is_bodyweight ? 0 : weightNow(x);
    return `${timed(e) ? plural(n, 'second') : `${plural(n, 'rep')}${e.per_side ? ` each ${e.per_side}` : ''}`}${weight ? ` at ${weight} ${spoken ? 'kilos' : 'kg'}` : ''}`;
  };
  const all = guide.who.map(one), same = new Set(all).size === 1;
  return `${guide.easy ? 'Easy set, ' : ''}${same ? all[0] : guide.who.map((x, i) => `${spoken ? rawName(x.p) : nameOf(x.p)} ${all[i]}`).join(', ')}`;
}
const loadWords = () => guide.who.filter(x => needsPlates(ex(), x, guide.easy)).map(x => {
  const end = plates(x), sizes = [...new Set(end)].map(kg => { const n = end.filter(y => y === kg).length; return `${['', 'one', 'two', 'three', 'four'][n] || n} ${kg} kilo plate${n > 1 ? 's' : ''}`; });
  return `${guide.who.length > 1 ? `${rawName(x.p)}, ` : ''}load ${listWords(sizes)} on each end${ex().one_dumbbell ? '' : ' of both dumbbells'}.`;
}).join(' ');

function beginLift() {
  const e = ex(), { who } = guide;
  who.forEach(x => {
    const end = plates(x);
    if (end) bellsOf(e, x.p).forEach(bell => { guide.loaded[bell] = end.join(); });
  });
  Object.assign(guide, { stage: 'lift', t: 0, wait: 0 });
  Object.assign(demoClock(e.id), { sec: 0, paused: reducedMotion });
  beep(990, 0.35);
  if (!guide.side) buzz(); // the rest is over
  say(!guide.side && together() && who.length === 1 ? `${rawName(who[0].p)}, go` : 'Go');
  app.render();
  scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
}

// The set is over. `n` is how many were done, when it was stopped early.
function endLift(n) {
  const e = ex(), { who, easy, side } = guide;
  if (n !== undefined) guide.cap = n;
  if (twoSided(e) && side === 0) {
    Object.assign(guide, { stage: 'side', side: 1, t: 0, wait: 0 });
    say(`Switch ${e.per_side}s`);
    return app.render();
  }
  if (easy) who.forEach(x => guide.eased.add(e.id + x.p));
  else {
    who.forEach(x => {
      const row = rowOf(x), full = row.reps;
      row.reps = Math.min(full, guide.cap ?? full);
      Object.assign(row, { done: true, guided: row.reps === full });
    });
    // Hand over the dumbbells.
    const p = who[0].p;
    if (sharing(e) === 'turns') workout().turn = after(e, p);
    if (sharing(e) === 'blocks') workout().turn = hasLeft(e, p) ? p : other(p);
    changed();
  }
  guide.last = { exId: e.id, who, easy };
  beep(520, 0.5);
  beginBreak();
}

function beginEnd() {
  Object.assign(guide, { stage: 'end', t: 0, wait: 0 });
  workout().open = null;
  chime();
  say("Well done. That's every set");
  app.render();
  scrollTo({ top: 0 });
}

function tick() {
  const now = Date.now(), dt = Math.max(0, now - guide.at) / 1000;
  guide.at = now;
  if (guide.paused) return;
  const unseen = away() || dt > GAP; // a phone that was locked runs nothing at all, then everything at once
  if (['lift', 'side'].includes(guide.stage) && unseen) {
    if (guide.stage === 'lift') guide.wait = COUNT_IN;
    return paintGuide();
  }
  if (guide.wait > 0) {
    if (Math.ceil(guide.wait - dt) < Math.ceil(guide.wait)) beep();
    guide.wait -= dt;
    return paintGuide();
  }
  const len = length(), before = guide.t;
  guide.t = Math.min(len, before + dt);
  if (guide.stage === 'break' && unseen) guide.t = Math.min(guide.t, Math.max(0, len - COUNT_IN - 1)); // the next set waits for you
  if (guide.stage === 'end' && sheetOpen()) guide.t = before;
  const passed = left => len - before > left && len - guide.t <= left;
  if (guide.stage === 'lift' && !timed(ex())) {
    const n = repsBy(guide.t);
    if (n > repsBy(before)) {
      const stop = guide.who.filter(x => repsOf(x) === n && n < most()).map(x => rawName(x.p));
      if (!say(`${n}${stop.length ? `. ${listWords(stop)}, stop` : n === most() - 1 ? '. Last one' : ''}`)) beep(700, 0.08);
    }
  } else if (guide.stage !== 'end') {
    if (guide.stage === 'break' && len > READY + 5 && passed(READY)) {
      say('Ten seconds. Get in position');
      if (guide.change) app.render(); // the plates are on, so show the move again
    }
    if (guide.stage === 'lift' && len >= 30 && passed(10)) say('Ten seconds left');
    if (guide.stage === 'lift') guide.who.forEach(x => { const n = repsOf(x); if (n < len && before < n && guide.t >= n) say(`${rawName(x.p)}, stop`); });
    [3, 2, 1].forEach(left => { if (passed(left)) beep(); });
  }
  if (guide.t < len) return paintGuide();
  if (guide.stage === 'lift') endLift();
  else if (guide.stage === 'end') app.saveWorkout();
  else beginLift();
}

// Where the figure should be, so it moves exactly with the count. null lets it play freely.
leadWith(id => {
  if (!guide || guide.exId !== id || app.tab !== 'workout' || guide.stage === 'end') return null;
  if (guide.stage === 'break') return guide.fresh && settling() ? null : 0;
  if (guide.stage !== 'lift') return 0;
  const e = ex(), running = !guide.paused && !(guide.wait > 0) && !away();
  const t = Math.min(liftSec(), guide.t + (running ? Math.max(0, Date.now() - guide.at) / 1000 : 0));
  if (timed(e)) return t;
  const into = t % cycleSec(e);
  return into >= repSec(e) || t >= liftSec() ? 0 : into;
});

// The words and numbers that change while nothing else does.
export function guideNow() {
  const { stage, t, wait, paused } = guide, left = Math.max(0, Math.ceil(length() - t - 1e-6)), secs = word => ({ big: left, small: 'seconds', word });
  if (stage === 'end') return secs(paused ? 'Paused' : 'Saving your workout soon');
  const e = ex(), counting = stage === 'lift' && !timed(e);
  if (paused) return counting ? { big: repsBy(t), small: `of ${most()}`, word: 'Paused' } : secs('Paused');
  if (stage === 'side') return secs(`Switch ${e.per_side}s`);
  if (stage === 'break') return secs(left <= READY ? 'Get in position' : guide.change ? 'Change the plates' : guide.from ? guide.swap ? 'Swap over' : guide.straight ? 'Straight on' : 'Rest' : 'Get ready');
  if (wait > 0) return { big: Math.ceil(wait), small: 'seconds', word: 'Carry on in' };
  if (timed(e)) return secs('Hold');
  let into = t % cycleSec(e), i = 0;
  const phases = phasesOf(e.id), done = repsBy(t);
  while (i < phases.length && into >= phases[i][1]) into -= phases[i++][1];
  return { big: Math.min(most(), i < phases.length ? done + 1 : done), small: `of ${most()}`, word: i < phases.length ? phases[i][0] : 'Breathe' };
}
function paintGuide() {
  if (app.tab !== 'workout') return;
  const now = guideNow(), put = (id, text) => { const el = $(id); if (el && el.textContent !== String(text)) el.textContent = text; };
  put('guide-big', now.big);
  put('guide-small', now.small);
  put('guide-word', now.word);
  if ($('guide-bar')) $('guide-bar').style.width = `${share()}%`;
}

export function startGuide() {
  openAudio();
  app.stopTimers();
  clearInterval(timer);
  guide = { stage: 'break', exId: null, who: [], t: 0, at: Date.now(), wait: 0, paused: false, last: null, from: null, eased: new Set(), loaded: {} };
  stayAwake();
  timer = setInterval(tick, 100);
  beginBreak(current()?.id);
  scrollTo({ top: 0 });
}
export function stopGuide() {
  if (!guide) return;
  clearInterval(timer);
  guide = null;
  hush();
}
// The people or exercises changed while it was running, for example in another tab.
export const guideLost = () => guide && guide.stage !== 'end' && !(ex() && guide.who.every(x => lifters().includes(x.p) && rowOf(x) && !rowOf(x).done));
// A tap on another exercise goes there next. False means it is finished, so there is nothing to lead.
export function guideTo(id) {
  if (isDone(exercise(id))) { stopGuide(); return false; }
  guide.paused = false;
  beginBreak(id);
  scrollTo({ top: 0 });
  return true;
}

actions.startGuide = startGuide;
actions.guideByHand = () => {
  workout().open = guide.stage === 'end' ? null : guide.exId;
  stopGuide();
  app.render();
  scrollTo({ top: 0 });
};
actions.pauseGuide = () => {
  openAudio();
  guide.paused = !guide.paused;
  if (guide.paused) hush();
  else if (guide.stage === 'lift') guide.wait = COUNT_IN;
  app.dock();
  paintGuide();
};
actions.guideNext = () => {
  if (guide.stage === 'end') return app.saveWorkout();
  guide.paused = false;
  if (guide.stage !== 'lift') return beginLift();
  const n = repsBy(guide.t);
  if (n < 1) return toast(timed(ex()) ? 'Hold for a second first' : 'Finish one rep first');
  endLift(n);
};
actions.guideLonger = () => { guide.extra += 15; paintGuide(); app.dock(); };
// Put the last set right, without stopping.
actions.fixLast = (p, dir) => {
  const e = exercise(guide.last.exId), row = setsOf(e, p)[guide.last.who.find(x => x.p === p).i];
  row.reps = Math.max(1, row.reps + dir * (timed(e) ? 5 : 1));
  row.guided = false;
  changed();
  app.render();
};
export const felt = () => { if (guide?.stage === 'end') guide.t = 0; }; // answering gives more time
