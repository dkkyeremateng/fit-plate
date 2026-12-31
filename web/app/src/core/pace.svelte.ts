// How long everything takes: the countdowns people can change, and the pace of each rep.
import { data } from './store.svelte';
import { phasesOf } from '../figures/clocks.svelte';
import { canPair, doing, exercises, lifters, pairOf, pairs, setsOf, shortToday, timed, sharing, easySet, platesFor, fitWith, trial, wayInHand, workout } from './session.svelte';
import { listWords } from './words';
import type { Done, Exercise } from './types';

// Seconds. `usual` is null where each exercise has its own. The API checks the same limits.
export interface Break { name: string; note?: string; usual: number | null; min: number; max: number; step?: number }
export const BREAKS: Record<string, Break> = {
  rest: { name: 'Rest after each set', usual: null, min: 10, max: 300 },
  swap: { name: 'Swap with your partner', note: 'When you take turns with one pair', usual: 15, min: 5, max: 120 },
  plates: { name: 'Change plates', note: 'Added to the rest', usual: 30, min: 0, max: 180 },
  start: { name: 'Before the first set', usual: 30, min: 10, max: 180 },
  warm_up: { name: 'Before each warm-up move or stretch', usual: 5, min: 5, max: 30 },
  side: { name: 'Change sides', usual: 10, min: 5, max: 60 },
  rep: { name: 'After each rep', note: 'A breath before the next one', usual: 1, min: 0, max: 5, step: 1 },
  pair: { name: 'Between a pair', note: 'From one exercise straight to the other', usual: 15, min: 5, max: 120 }
};
export const breaks = (): Record<string, any> => Object.fromEntries(Object.entries(BREAKS).map(([key, b]) => [key, data.me!.countdowns[key] ?? b.usual]));
export const restOf = (ex: Exercise): number => breaks().rest ?? Math.max(...lifters().map(p => doing(ex, p).rest_sec)); // the longer one, when they differ
// After a pair, the longer rest of the two.
export const restAfter = (ex: Exercise) => Math.max(...(pairOf(ex) || [ex]).map(restOf));

export const EASY_SEC = 30; // after an easy set
export const repSec = (ex: Exercise) => phasesOf(ex.id).reduce((sum, p) => sum + p[1], 0);
// Swings flow into each other. Everything else gets a breath between reps.
export const cycleSec = (ex: Exercise) => repSec(ex) + (ex.id === 'kb_swing' ? 0 : breaks().rep);
// Demos such as the dead bug swap sides inside each rep. The others do one side, then the other.
export const twoSided = (ex: Exercise) => !!ex.per_side && !phasesOf(ex.id).some(p => p[4]);
// Hands-free, one count can lead two versions of an exercise when both are reps or both are holds, and both change sides or neither does.
// Otherwise you take turns, so each of you is led through your own.
const inStep = (ex: Exercise) => { const [a, ...rest] = lifters().map(p => doing(ex, p)); return rest.every(b => timed(a) === timed(b) && twoSided(a) === twoSided(b)); };
export const ledSharing = (ex: Exercise) => sharing(ex) || (inStep(ex) ? null : 'turns');
// Without what anyone training leaves out.
export interface Step { move: string; name: string; tip: string; seconds: number; per_side?: string; at?: number; turn?: number }
export const moves = (): Step[] => { const { warm_up } = workout(); return warm_up ? data.catalogue.warm_up.filter((m: Step) => warm_up.includes(m.move)) : data.catalogue.warm_up; };
export const warmMinutes = () => Math.round(moves().reduce((sum, m) => sum + m.seconds, 0) / 60);
// The stretches for a workout. The API picks them. Copies kept on the phone from before there were any don't have them.
type Ended = Pick<Done, 'label' | 'mode'>;
export const stretches = ({ label, mode }: Ended = workout()): Step[] => {
  const ids = (data.training[mode || 'solo'] || data.training.solo)?.workouts.find((w: any) => w.label === label)?.cool_down || [];
  return (data.catalogue.cool_down || []).filter((m: Step) => ids.includes(m.move));
};
// One step for each side. `at` is the place of the stretch.
export const coolSteps = (done?: Ended): Step[] => stretches(done).flatMap((m, at) => (m.per_side ? [1, 2] : [0]).map(turn => ({ ...m, at, turn })));
export const coolMinutes = (done?: Ended) => Math.max(1, Math.round(coolSteps(done).reduce((sum, m) => sum + m.seconds, 0) / 60));
// Seconds the warm-up and the cool-down add, when they are on.
const extraSec = () => [...(data.me!.warm_up ? moves() : []), ...(data.me!.cool_down ? coolSteps() : [])].reduce((sum, m) => sum + m.seconds + breaks().warm_up, 0);
export const extraWords = () => { const on = [data.me!.warm_up && 'warm\u2011up', data.me!.cool_down && stretches().length && 'cool\u2011down'].filter(Boolean) as string[]; return on.length ? ` with ${listWords(on)}` : ''; };

const setSec = (ex: Exercise, reps: number) => (timed(ex) ? reps : reps * cycleSec(ex)) * (twoSided(ex) ? 2 : 1) + (twoSided(ex) ? breaks().side : 0);
const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
// Seconds saved by doing two exercises back to back: most rests become a short change-over.
function saved([a, b]: Exercise[]) {
  const rest = Math.max(restOf(a), restOf(b));
  let sec = (a.sets - 1) * restOf(a) + (b.sets - 1) * restOf(b) - (Math.max(a.sets, b.sets) - 1) * rest - Math.min(a.sets, b.sets) * breaks().pair;
  if (data.me!.follow_along) sec += restOf(a) - (b.id === exercises().at(-1)?.id ? 0 : rest - restOf(b)); // it also times the rest between exercises
  return sec;
}
export const pairsSave = () => Math.round(sum(canPair().map(saved)) / 60);
export function minutes() {
  const list = exercises(), own = breaks(), people = lifters(), extra = extraSec();
  // By hand: the API's estimate, moved by however much the rest was changed.
  if (!data.me!.follow_along) return Math.max(1, Math.round((wayInHand() || workout()).minutes + (sum(list.map(ex => (restOf(ex) - ex.rest_sec) * (ex.sets - 1) * (sharing(ex) === 'blocks' ? 2 : 1))) - sum(pairs().map(saved)) + extra) / 60));
  let sec = extra - sum(pairs().map(saved));
  list.forEach((ex, at) => {
    const style = ledSharing(ex), one = ['turns', 'blocks'].includes(style || ''), plates = people.some(p => platesFor(ex, p, setsOf(ex, p)[0].weight)) ? own.plates : 0;
    const each = (times: number[]) => one ? sum(times) : Math.max(...times);
    sec += each(people.map(p => sum(setsOf(ex, p).map(r => setSec(doing(ex, p), r.reps)))));
    sec += each(people.map(p => { const easy = easySet(ex, p); return easy ? setSec(doing(ex, p), easy.reps) + EASY_SEC + plates : 0; }));
    sec += style === 'turns' ? (ex.sets * 2 - 1) * own.swap : (ex.sets - 1) * restOf(ex) * (style === 'blocks' ? 2 : 1) + (style === 'blocks' ? restOf(ex) + own.plates : 0);
    sec += (at ? restOf(list[at - 1]) : own.start) + plates;
  });
  return Math.round(sec / 60);
}

// Fits the workout to the time someone has today. The API lists the ways to do less, and this picks the first that is short enough
// at their own pace. Gives the lengths worth offering.
const LENGTHS = [30, 20, 15];
const fit = $derived.by(() => {
  const { ways = [] } = workout(), want = shortToday();
  const all = trial(null, minutes), each = ways.map(way => trial(way, minutes));
  const fits = (most: number) => each.findIndex(n => n <= most);
  return { way: want && want < all ? ways[fits(want)] || ways.at(-1) || null : null, lengths: LENGTHS.filter(n => n < all && (fits(n) >= 0 || n === want)) };
});
fitWith(() => fit.way);
export const lengthsToday = () => fit.lengths;
