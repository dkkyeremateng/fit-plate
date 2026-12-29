// How long everything takes: the countdowns people can change, and the pace of each rep.
import { state } from './store.js';
import { demoMove, phasesOf } from './demos.js';
import { canPair, exercises, lifters, pairOf, pairs, setsOf, shortToday, timed, sharing, easySet, platesFor, useWay, workout } from './session.js';
import { listWords } from './ui.js';

// Seconds. `usual` is null where each exercise has its own. The API checks the same limits.
export const BREAKS = {
  rest: { name: 'Rest after each set', usual: null, min: 10, max: 300 },
  swap: { name: 'Swap with your partner', note: 'When you take turns with one pair', usual: 15, min: 5, max: 120 },
  plates: { name: 'Change plates', note: 'Added to the rest', usual: 30, min: 0, max: 180 },
  start: { name: 'Before the first set', usual: 30, min: 10, max: 180 },
  warm_up: { name: 'Before each warm-up move or stretch', usual: 5, min: 5, max: 30 },
  side: { name: 'Change sides', usual: 10, min: 5, max: 60 },
  rep: { name: 'After each rep', note: 'A breath before the next one', usual: 1, min: 0, max: 5, step: 1 },
  pair: { name: 'Between a pair', note: 'From one exercise straight to the other', usual: 15, min: 5, max: 120 }
};
export const breaks = () => Object.fromEntries(Object.entries(BREAKS).map(([key, b]) => [key, state.me.countdowns[key] ?? b.usual]));
export const restOf = ex => breaks().rest ?? ex.rest_sec;
// After a pair, the longer rest of the two.
export const restAfter = ex => Math.max(...(pairOf(ex) || [ex]).map(restOf));

export const EASY_SEC = 30; // after an easy set
export const repSec = ex => phasesOf(ex.id).reduce((sum, p) => sum + p[1], 0);
// Swings flow into each other. Everything else gets a breath between reps.
export const cycleSec = ex => repSec(ex) + (ex.id === 'kb_swing' ? 0 : breaks().rep);
// Demos such as the dead bug swap sides inside each rep. The others do one side, then the other.
export const twoSided = ex => !!ex.per_side && !phasesOf(ex.id).some(p => p[4]);
// Without what anyone training leaves out.
export const moves = () => { const { warm_up } = workout(); return warm_up ? state.catalogue.warm_up.filter(m => warm_up.includes(m.move)) : state.catalogue.warm_up; };
export const warmMinutes = () => Math.round(moves().reduce((sum, m) => sum + m.seconds, 0) / 60);
// The stretches for a workout. The API picks them. Copies kept on the phone from before there were any don't have them.
export const stretches = ({ label, mode } = workout()) => {
  const ids = (state.training[mode] || state.training.solo)?.workouts.find(w => w.label === label)?.cool_down || [];
  return (state.catalogue.cool_down || []).filter(m => ids.includes(m.move));
};
// One step for each side. `at` is the place of the stretch.
export const coolSteps = done => stretches(done).flatMap((m, at) => (m.per_side ? [1, 2] : [0]).map(turn => ({ ...m, at, turn })));
export const coolMinutes = done => Math.max(1, Math.round(coolSteps(done).reduce((sum, m) => sum + m.seconds, 0) / 60));
// Seconds the warm-up and the cool-down add, when they are on.
const extraSec = () => [...(state.me.warm_up ? moves() : []), ...(state.me.cool_down ? coolSteps() : [])].reduce((sum, m) => sum + m.seconds + breaks().warm_up, 0);
export const extraWords = () => { const on = [state.me.warm_up && 'warm&#8209;up', state.me.cool_down && stretches().length && 'cool&#8209;down'].filter(Boolean); return on.length ? ` with ${listWords(on)}` : ''; };

const setSec = (ex, reps) => (timed(ex) ? reps : reps * cycleSec(ex)) * (twoSided(ex) ? 2 : 1) + (twoSided(ex) ? breaks().side : 0);
const sum = list => list.reduce((a, b) => a + b, 0);
// Seconds saved by doing two exercises back to back: most rests become a short change-over.
function saved([a, b]) {
  const rest = Math.max(restOf(a), restOf(b));
  let sec = (a.sets - 1) * restOf(a) + (b.sets - 1) * restOf(b) - (Math.max(a.sets, b.sets) - 1) * rest - Math.min(a.sets, b.sets) * breaks().pair;
  if (state.me.follow_along) sec += restOf(a) - (b.id === exercises().at(-1).id ? 0 : rest - restOf(b)); // it also times the rest between exercises
  return sec;
}
export const pairsSave = () => Math.round(sum(canPair().map(saved)) / 60);
export function minutes() {
  const list = exercises(), own = breaks(), people = lifters(), extra = extraSec();
  // By hand: the API's estimate, moved by however much the rest was changed.
  if (!state.me.follow_along) return Math.max(1, Math.round((workout().way || workout()).minutes + (sum(list.map(ex => (restOf(ex) - ex.rest_sec) * (ex.sets - 1) * (sharing(ex) === 'blocks' ? 2 : 1))) - sum(pairs().map(saved)) + extra) / 60));
  let sec = extra - sum(pairs().map(saved));
  list.forEach((ex, at) => {
    const style = sharing(ex), one = ['turns', 'blocks'].includes(style), plates = people.some(p => platesFor(ex, p, setsOf(ex, p)[0].weight)) ? own.plates : 0;
    const each = times => one ? sum(times) : Math.max(...times);
    sec += each(people.map(p => sum(setsOf(ex, p).map(r => setSec(ex, r.reps)))));
    sec += each(people.map(p => { const easy = easySet(ex, p); return easy ? setSec(ex, easy.reps) + EASY_SEC + plates : 0; }));
    sec += style === 'turns' ? (ex.sets * 2 - 1) * own.swap : (ex.sets - 1) * restOf(ex) * (style === 'blocks' ? 2 : 1) + (style === 'blocks' ? restOf(ex) + own.plates : 0);
    sec += (at ? restOf(list[at - 1]) : own.start) + plates;
  });
  return Math.round(sec / 60);
}

// Fits the workout to the time someone has today. The API lists the ways to do less, and this picks the first that is short enough
// at their own pace. Gives the lengths worth offering.
const LENGTHS = [30, 20, 15];
export function fitToday() {
  const { ways = [] } = workout(), want = shortToday();
  useWay(null);
  const all = minutes(), each = ways.map(way => { useWay(way); return minutes(); });
  const fits = most => each.findIndex(n => n <= most);
  useWay(want && want < all ? ways[fits(want)] || ways.at(-1) || null : null);
  return LENGTHS.filter(n => n < all && (fits(n) >= 0 || n === want));
}
export { demoMove, phasesOf };
