// Used when logging by hand: the rest timer, and the clock for two people taking turns.
import { state } from './store.js';
import { $, actions, toast } from './ui.js';
import { PLAY, PAUSE } from './art.js';
import { buzz, chime, eachAwake, everySecond, mmss } from './sound.js';
import { breaks } from './pace.js';
import { after, current, isDone, isShared, pairOf, rawName, together, upNext, workout } from './session.js';
import { app } from './hub.js';

export const rest = { on: false, paused: false, left: 0, total: 75, who: new Set() }; // who is resting. The other person may still be lifting
let ticking = 0;
export function startRest(sec) {
  clearInterval(ticking);
  Object.assign(rest, { on: true, paused: false, left: sec, total: sec });
  ticking = everySecond(n => {
    if (rest.paused) return;
    rest.left -= n;
    if (rest.left > 0) return paintRest();
    stopRest();
    chime();
    buzz();
    const ex = state.draft && current(), up = ex && isDone(ex) ? upNext(ex) : null;
    toast(up || (ex && pairOf(ex)) ? `Rest over. Next: ${(up || ex).name}` : 'Rest over. Next set!');
    if (up) actions.nextExercise(up.id); else app.dock();
  });
  paintRest();
}
export function stopRest() {
  clearInterval(ticking);
  rest.on = rest.paused = false;
  rest.who.clear();
}
export function paintRest() {
  $('rest-row').classList.toggle('hidden', !rest.on);
  if (!rest.on) return;
  $('rest-left').textContent = mmss(Math.max(0, rest.left));
  $('rest-bar').style.width = `${Math.max(0, rest.left / rest.total * 100)}%`;
  const label = rest.paused ? 'Carry on resting' : 'Pause the rest', button = $('rest-pause');
  if (button.getAttribute('aria-label') === label) return;
  button.setAttribute('aria-label', label);
  button.innerHTML = rest.paused ? PLAY : PAUSE;
}
actions.pauseRest = () => { rest.paused = !rest.paused; paintRest(); };
actions.longerRest = () => { rest.left += 15; rest.total = Math.max(rest.total, rest.left); paintRest(); };

export const clock = { on: false, phase: 'work', sec: 45, passed: false }; // passed: the lifter has logged their set during this turn
let clocking = 0;
const workSec = () => (state.draft || state.training.solo) && together() && isShared() ? state.choices.turnSec : 40;
export function stopClock() {
  clearInterval(clocking);
  Object.assign(clock, { on: false, phase: 'work', passed: false, sec: state.me ? workSec() : 45 });
}
actions.resetClock = () => { stopClock(); app.render(); };
actions.toggleClock = () => {
  clock.on = !clock.on;
  clearInterval(clocking);
  if (clock.on) clocking = everySecond(eachAwake(clockSecond));
  app.render();
};
function clockSecond() {
  if (--clock.sec > 0) {
    if ($('clock-sec')) $('clock-sec').textContent = mmss(clock.sec);
    return;
  }
  chime();
  buzz();
  const shared = isShared();
  if (clock.phase === 'work') {
    Object.assign(clock, { phase: shared ? 'swap' : 'rest', sec: shared ? breaks().swap : 20, passed: false });
    toast(shared ? `Swap weights, ${clock.sec} seconds` : 'Rest for 20 seconds');
  } else {
    if (shared && !clock.passed) workout().turn = after(current(), workout().turn);
    Object.assign(clock, { phase: 'work', sec: workSec(), passed: false });
    toast(shared ? `${rawName(workout().turn)}, lift!` : 'Go! 40 seconds');
  }
  app.render();
}
// Logging a set hands the dumbbells over. If the clock is running, go straight to the swap.
export function handOver(p) {
  workout().turn = after(current(), p);
  if (!clock.on) return;
  clock.passed = true;
  if (clock.phase === 'work') Object.assign(clock, { phase: 'swap', sec: breaks().swap });
}
