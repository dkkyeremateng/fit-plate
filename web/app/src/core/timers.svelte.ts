// Used when logging by hand: the rest timer, and the clock for two people taking turns.
import { SvelteSet } from 'svelte/reactivity';
import { data } from './store.svelte';
import { toast } from './ui.svelte';
import { buzz, chime, eachAwake, everySecond } from './sound.svelte';
import { breaks } from './pace.svelte';
import { after, current, isDone, isShared, nameOf, pairOf, together, upNext, workout } from './session.svelte';

let goOn = (_id: string) => {};
export const whenRested = (fn: (id: string) => void) => { goOn = fn; }; // opens the next exercise

export const rest = $state({ on: false, paused: false, left: 0, total: 75, who: new SvelteSet<string>(), nth: 0 }); // who is resting. The other person may still be lifting
let ticking: any = 0;
export function startRest(sec: number) {
  clearInterval(ticking);
  Object.assign(rest, { on: true, paused: false, left: sec, total: sec, nth: rest.nth + 1 });
  ticking = everySecond(n => {
    if (rest.paused) return;
    rest.left -= n;
    if (rest.left > 0) return;
    stopRest();
    chime();
    buzz();
    const ex = data.draft && current(), up = ex && isDone(ex) ? upNext(ex) : null;
    toast(up || (ex && pairOf(ex)) ? `Rest over. Next: ${(up || ex!).name}` : 'Rest over. Next set!');
    if (up) goOn(up.id);
  });
}
export function stopRest() {
  clearInterval(ticking);
  rest.on = rest.paused = false;
  rest.who.clear();
}
export const pauseRest = () => { rest.paused = !rest.paused; };
export const longerRest = () => { rest.left += 15; rest.total = Math.max(rest.total, rest.left); };

export const clock = $state({ on: false, phase: 'work', sec: 45, passed: false }); // passed: the lifter has logged their set during this turn
let clocking: any = 0;
const workSec = () => (data.draft || data.training.solo) && together() && isShared() ? data.choices.turnSec : 40;
export function stopClock() {
  clearInterval(clocking);
  Object.assign(clock, { on: false, phase: 'work', passed: false, sec: data.me ? workSec() : 45 });
}
export function toggleClock() {
  clock.on = !clock.on;
  clearInterval(clocking);
  if (clock.on) clocking = everySecond(eachAwake(clockSecond));
}
function clockSecond() {
  if (--clock.sec > 0) return;
  chime();
  buzz();
  const shared = isShared();
  if (clock.phase === 'work') {
    Object.assign(clock, { phase: shared ? 'swap' : 'rest', sec: shared ? breaks().swap : 20, passed: false });
    toast(shared ? `Swap weights, ${clock.sec} seconds` : 'Rest for 20 seconds');
  } else {
    if (shared && !clock.passed) workout().turn = after(current(), workout().turn);
    Object.assign(clock, { phase: 'work', sec: workSec(), passed: false });
    toast(shared ? `${nameOf(workout().turn)}, lift!` : 'Go! 40 seconds');
  }
}
// Logging a set hands the dumbbells over. If the clock is running, go straight to the swap.
export function handOver(p: string) {
  workout().turn = after(current(), p);
  if (!clock.on) return;
  clock.passed = true;
  if (clock.phase === 'work') Object.assign(clock, { phase: 'swap', sec: breaks().swap });
}
