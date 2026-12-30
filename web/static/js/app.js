// Puts it together: drawing the page, logging sets, and starting up.
import { call, why } from './api.js';
import { state, sub, openLast, save, onOtherTab, today } from './store.js';
import { onSync, refresh, sync, unsentWords } from './sync.js';
import { $, actions, ask, closeTopSheet, plural, redraw, reducedMotion, sheetCount, sheetOpen, toast } from './ui.js';
import { backChanged, startBack } from './back.js';
import { demoClock, mountDemos, wantDemos } from './demos.js';
import { letSleep, openAudio, say, stayAwake } from './sound.js';
import { breaks, fitToday, moves, restAfter, stretches } from './pace.js';
import { felt, guide, guideLost, guideTo, startCoolDown, startGuide, startWarmUp, stopGuide, stopWarmUp, warm } from './follow.js';
import { allRows, canTrainTogether, changed, current, doneToday, drop, exercise, exercises, finish, hasLeft, isDone, known, lifters, nextUp, oneAtATime, other, pairOf, rawName, rebuild, restart, savedWords, setsOf, sharing, start, stepWeight, straightOn, timed, together, underWay, upNext, useTarget, view, workout } from './session.js';
import { clock, handOver, paintRest, rest, startRest, stopClock, stopRest } from './timers.js';
import { dockHTML, workoutHTML } from './views.js';
import { progressHTML } from './progress.js';
import { news, unchosen } from './partner.js';
import { watchCharts } from './chart.js';
import { signInHTML } from './account.js';
import { joinHTML, joining, readLink } from './join.js';
import { inSetup, setupAt, setupHTML, setupTitle, setupWords } from './setup.js';
import { loadReminders } from './reminders.js';
import { app } from './hub.js';
import './text.js';
import './sheets.js';
import './plan.js';
import { redrawWatch, watch } from './watch.js';

/* ---------------------- Drawing ---------------------- */
function topWords() {
  const left = unsentWords();
  return underWay() ? savedWords() : left ? `${left} saved on this phone, not synced yet` : new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
}
function render() {
  if (state.draft?.gone) { // finished or deleted on another device
    app.stopTimers();
    state.draft = null;
    save();
    toast('This workout was finished on another device');
  }
  if (guideLost()) {
    stopGuide();
    toast('Your workout changed, so follow along has stopped');
  }
  const signedIn = !!state.me, setup = inSetup(), on = underWay();
  backChanged(); // signing in or out changes what Back does
  $('app').classList.toggle('alone', !signedIn || setup);
  document.querySelectorAll('.nav-btn').forEach(b => JSON.parse(b.dataset.args)[0] === app.tab ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  $('btn-wakelock').classList.toggle('hidden', !(on || warm) || app.tab !== 'workout');
  $('news-dot').classList.toggle('hidden', !signedIn || !(news() || unchosen()));
  $('btn-account').classList.toggle('hidden', !signedIn || setup);
  $('btn-account').textContent = state.me?.name[0].toUpperCase() || '';
  if (setup) {
    $('page-sub').textContent = setupWords();
    $('page-title').textContent = setupTitle();
  } else if (signedIn) {
    const hour = new Date().getHours();
    $('page-sub').textContent = topWords();
    $('page-title').textContent = app.tab === 'progress' ? 'Progress' : on ? 'Workout' : warm ? 'Cool-down' : `Good ${hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening'}, ${state.me.name}`;
  } else {
    $('page-sub').textContent = joining() ? 'Make your account' : 'Sign in to start';
    $('page-title').textContent = joining() ? 'Welcome to FitPlate' : 'FitPlate';
  }
  redraw($('main-content'), joining() ? joinHTML() : !signedIn ? signInHTML() : setup ? setupHTML() : app.tab === 'progress' ? progressHTML() : workoutHTML());
  mountDemos();
  watchCharts();
  if (signedIn && !setup && state.training.solo) wantDemos([...exercises().map(e => e.id), ...[...moves(), ...(state.me.cool_down ? stretches() : [])].map(m => m.move)]);
  dock();
}

let readyAt = 0, shown = null; // a second tap straight after the first is ignored, so one tap never counts twice
function dock() {
  const here = app.tab === 'workout', html = state.me && (underWay() || warm) ? dockHTML(here) : '';
  $('dock').classList.toggle('hidden', !html && !rest.on);
  paintRest();
  if (html === shown) return;
  shown = html;
  const box = $('dock-actions'), had = box.contains(document.activeElement);
  redraw(box, html);
  if (had && !box.contains(document.activeElement)) box.querySelector('.btn')?.focus({ preventScroll: true });
}
$('dock-actions').addEventListener('click', event => {
  if (!event.target.closest('.btn')) return;
  if (Date.now() >= readyAt) { readyAt = Date.now() + 450; return; }
  event.stopPropagation();
}, true);

// Bring the next thing to tap into view. A new exercise shows from the top, so you see what it is.
let seen = null;
function reveal(p) {
  const now = current()?.id || null, moved = now !== seen;
  seen = now;
  const el = moved && now ? document.querySelector('[data-exercise]') : document.querySelector(`[data-active-set="${p}"]`) || document.querySelector('[data-active-set]') || document.querySelector('[data-finish]');
  el?.scrollIntoView({ block: moved && now ? 'start' : 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' });
}
const stopTimers = () => { stopRest(); stopClock(); stopWarmUp(); stopGuide(); };
Object.assign(app, { render, dock, stopTimers, saveWorkout });

actions.openTab = tab => {
  app.tab = tab;
  backChanged();
  render();
  scrollTo({ top: 0 });
  $('page-title').focus({ preventScroll: true });
};

/* ---------------------- Before and after ---------------------- */
actions.startWorkout = () => {
  openAudio(); // needs this tap
  fitToday();
  start();
  begin();
};
function begin() {
  seen = current()?.id;
  if (state.me.follow_along) stayAwake();
  if (state.me.warm_up) startWarmUp();
  else if (state.me.follow_along) return startGuide();
  stopClock();
  render();
  scrollTo({ top: 0 });
}
actions.switchWorkout = label => { view.label = label; render(); };
actions.setShort = minutes => { view.short = minutes ? { minutes, day: today() } : null; render(); };
actions.startCoolDown = () => startCoolDown(doneToday());
actions.startAnother = () => { view.again = true; render(); scrollTo({ top: 0 }); };
actions.openSetup = () => { view.setup = true; render(); };
function setUp(change) {
  Object.assign(state.choices, change);
  save();
  if (underWay()) { stopTimers(); rebuild(); fitToday(); save(); } else stopClock();
  render();
}
actions.setTogether = both => setUp({ together: both });
actions.setSharing = how => setUp({ sharing: how });
actions.setTimer = timer => { state.choices.timer = timer; save(); stopClock(); render(); };
actions.setTurnSec = sec => { state.choices.turnSec = sec; save(); stopClock(); render(); };

const progress = () => { const rows = allRows(); return [rows.filter(r => r.done).length, rows.length]; };
actions.finishWorkout = () => {
  const [done, all] = progress();
  if (done === all) return saveWorkout();
  ask({ title: `Finish with ${done} of ${all} sets done?`, body: 'Only ticked sets are saved to your history.', yes: 'Finish workout', no: 'Keep going', onYes: saveWorkout });
};
// Both throw ticked sets away, so they ask first when there are any.
function throwAway(title, yes, then) {
  const [done] = progress();
  if (!done) return then();
  ask({ title, body: `${done === 1 ? 'The set you ticked' : `The ${done} sets ${together() ? 'you both' : 'you'} ticked`} will be cleared and won't be in your history.`, yes, no: 'Keep going', danger: true, onYes: then });
}
actions.restartWorkout = () => throwAway('Start this workout again?', 'Start again', () => {
  openAudio();
  stopTimers();
  restart();
  begin();
  toast('Started again');
});
actions.leaveWorkout = () => throwAway('Leave this workout?', 'Leave', () => { stopTimers(); letSleep(); drop(); render(); scrollTo({ top: 0 }); });
// Then the cool-down starts, for people who want it. Not after a workout that was left open for hours.
function saveWorkout(late) {
  if (!state.draft || !progress()[0]) return;
  // With only a partner's sets there is nothing of yours to show or stretch for.
  const mine = exercises().some(ex => setsOf(ex, state.me.id).some(r => r.done)), led = !!guide, cool = !late && mine && state.me.cool_down && stretches().length;
  stopTimers();
  if (!cool) {
    if (led) say('Workout saved');
    letSleep();
  }
  finish();
  const bests = mine && state.done.new_bests.length;
  if (cool) startCoolDown(state.done, 'Workout saved. ');
  else { render(); scrollTo({ top: 0 }); }
  toast(bests ? `Workout saved with ${plural(bests, 'new best')}` : 'Workout saved');
}

/* ---------------------- Logging by hand ---------------------- */
actions.openExercise = id => {
  if (guide && guideTo(id)) return;
  workout().open = id;
  seen = null;
  changed();
  render();
  reveal(workout().turn);
};
actions.nextExercise = id => {
  stopRest();
  if (app.tab === 'workout') return actions.openExercise(id);
  workout().open = id;
  dock();
};
actions.adjustSet = (id, i, field, dir, p) => {
  const ex = exercise(id), rows = setsOf(ex, p);
  if (field === 'weight') {
    const weight = stepWeight(ex, p, rows[i].weight, dir);
    rows.slice(i).forEach(r => { if (!r.done) r.weight = weight; }); // the later sets follow, so you only dial it in once
  } else {
    rows[i].reps = Math.min(600, Math.max(1, rows[i].reps + dir * (timed(ex) ? 5 : 1)));
    rows[i].own = true; // chosen by hand
  }
  changed();
  render();
};
actions.logSet = (id, i, p) => {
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
      if (!finished) toast(`Change the plates for ${rawName(other(p))}`);
    }
  } else if (style || !together() || state.choices.timer === 'rest') wait();
  if (finished && !nextUp(ex)) stopRest(); // that was the whole workout
  if (!over && pairOf(ex)) workout().open = upNext(ex).id;
  else if (finished && !stay) workout().open = null;
  changed();
  render();
  if (!stay) reveal(oneAtATime(ex) ? workout().turn : p);
};
actions.undoSet = (id, i, p) => {
  const ex = exercise(id);
  Object.assign(setsOf(ex, p)[i], { done: false, guided: false });
  delete workout().felt[id]?.[p];
  workout().open = id;
  if (rest.who.delete(p) && !rest.who.size) stopRest();
  changed();
  render();
};
actions.startSet = p => {
  rest.who.delete(p);
  if (![...rest.who].some(q => lifters().includes(q) && hasLeft(current(), q))) stopRest();
  dock();
  reveal(p);
};
actions.showSet = () => document.querySelector('[data-active-set]')?.scrollIntoView({ block: 'nearest', behavior: reducedMotion ? 'auto' : 'smooth' });
actions.giveTurn = p => { workout().turn = p; Object.assign(clock, { phase: 'work', sec: state.choices.turnSec, passed: false }); changed(); render(); };
actions.feel = (id, p, how) => {
  const all = workout().felt[id] ||= {};
  if (all[p] === how) delete all[p]; else all[p] = how; // tap again to clear it
  felt();
  changed();
  render();
};
actions.demoVariant = (id, variant) => { Object.assign(demoClock(id), { variant, sec: 0, fresh: true }); render(); redrawWatch(); };
actions.watchExercise = id => watch(exercises(), id, { swap: true });
actions.watchHarder = id => { const { harder, options } = exercise(id).slot; watch([{ ...known(harder), ...options.find(o => o.exercise_id === harder) }], harder); };

/* ---------------------- Answers that need the API ---------------------- */
async function answer(request, use) {
  try { use(await request()); } catch (error) { return toast(why(error)); }
  render();
}
actions.undoIncrease = id => answer(() => call('POST', `/v1/training/targets/${id}/undo`), useTarget);
actions.answerEasier = (id, accept) => answer(() => call('POST', `/v1/training/targets/${id}/easier`, { accept }), useTarget);
actions.answerBreak = accept => answer(() => call('POST', '/v1/training/break', { accept }), () => {
  for (const t of Object.values(state.training)) t.break_offer = null;
  state.stale = true;
  sync();
  toast(accept ? 'Lighter start set' : 'Weights kept');
});
actions.retrySend = id => { delete state.outbox[id].refused; save(); sync(); render(); };
actions.dropSend = id => ask({ title: 'Remove this workout?', body: 'Its sets are only on this phone, so they will be gone.', yes: 'Remove', no: 'Keep it', danger: true, onYes() {
  delete state.outbox[id];
  const left = [state.done, ...state.earlier].filter(w => w && w.id !== id);
  Object.assign(state, { done: left[0] || null, earlier: left.slice(1) });
  state.stale = true;
  save();
  sync();
  render();
} });
actions.tryAgain = () => refresh(true);

/* ---------------------- Starting up ---------------------- */
// While a workout is led, the page is redrawn by its own steps. Only the words at the top change when it syncs.
onSync(() => {
  if (!state.me && ($('in-email') || $('join-form'))) return; // don't empty the form while someone types
  if (!state.me || (!guide && !warm && !sheetOpen())) return render();
  $('page-sub').textContent = topWords();
  if (state.draft?.gone) render();
});
onOtherTab(() => { if (!sheetOpen()) render(); });

// A workout left open for hours was probably over.
function leftOpen() {
  const d = state.draft;
  if (!d || Date.now() - d.touched < 4 * 3600e3) return;
  const [done, all] = progress();
  if (!done) { drop(); return render(); }
  ask({ title: `Finish your ${d.name.toLowerCase()} workout?`, body: `You did ${done} of ${all} sets on ${new Date(d.touched).toLocaleDateString('en-GB', { weekday: 'long' })} and didn't finish it.`, yes: 'Save it', no: 'Carry on', onYes: () => saveWorkout(true), onNo: changed });
}

// Leaving the installed Android app takes a second Back. A web app can't close itself, so there is no button for it.
// Chrome skips steps added before the first tap, so the extra step waits for one. Until then a CloseWatcher catches Back.
const installed = matchMedia('(display-mode: standalone)').matches && /Android/.test(navigator.userAgent);
let tapped = false, leaving = false;
let untouched = null;
function watchUntouched() {
  if (!installed || tapped || untouched || !state.me || !window.CloseWatcher) return;
  untouched = new CloseWatcher();
  untouched.onclose = () => {
    untouched = null;
    if (tapped) return; // the first tap ended it
    if (sheetOpen()) closeTopSheet(); else askToLeave();
  };
}
addEventListener('click', () => { tapped = true; untouched?.destroy(); untouched = null; backChanged(); }, true);
function askToLeave() {
  leaving = true; // no step is added for this question, so the next Back leaves
  ask({
    title: 'Close FitPlate?', no: 'Stay', onNo() { leaving = false; backChanged(); },
    body: `Press Back again to close it.${underWay() ? ' Your ticked sets are saved, and you can carry on when you come back.' : ''}`
  });
}
startBack(() => leaving ? 0 : sheetCount() + setupAt() + (app.tab === 'workout' ? 0 : 1) + (installed && tapped && state.me ? 1 : 0),
  () => sheetOpen() ? closeTopSheet() : setupAt() ? actions.setupBack() : app.tab === 'workout' ? askToLeave() : actions.openTab('workout'));
try {
  openLast();
  stopClock();
  render();
  leftOpen();
  watchUntouched();
  readLink();
} catch (error) { console.error('What this phone kept could not be shown', error); } // fetching it again below can put it right
// Without a partner to train with, the choice goes back to alone. Not in the middle of a workout, which would clear its sets.
refresh(true).then(() => { if (state.me && !underWay() && !canTrainTogether() && state.choices.together) setUp({ together: false }); if (window.Notification?.permission === 'granted') loadReminders(); });
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(error => console.warn('Offline use is off', error));
