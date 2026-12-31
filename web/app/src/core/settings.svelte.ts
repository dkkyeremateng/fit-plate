// Swapping an exercise, the countdown times, and switches that change how a workout runs.
import { call, why } from './api';
import { data, save, sub } from './store.svelte';
import { changeMe, sync } from './sync.svelte';
import { closeSheet, openSheet, toast } from './ui.svelte';
import { BREAKS, breaks } from './pace.svelte';
import { hush } from './sound.svelte';
import { guideSwap, led } from './follow.svelte';
import { changed, current, exercise, exercises, isShared, known, pairs, swapIn, topOf, underWay, workout } from './session.svelte';

/* ---- Swap ---- */
export const swapping = $state({ id: '', always: false });
export function openSwap(id: string) {
  Object.assign(swapping, { id, always: false });
  openSheet('swap', { title: 'Swap exercise', close: 'Cancel', pop: true });
}
export async function swapTo(use: string) {
  const { slot, id } = exercise(swapping.id), { always } = swapping;
  if (always) {
    try {
      await call('PUT', `/v1/training/swaps/${workout().label}/${slot.planned_id}`, { use });
      data.stale = true;
    } catch (error) { return toast(why(error)); }
  }
  closeSheet('swap');
  closeSheet('watch'); // the demo it was opened from
  swapIn(slot, use, always);
  if (underWay() && !guideSwap(id, use)) workout().open = use;
  changed();
  toast(`Swapped to ${known(use).name}`);
  if (data.stale) sync();
}
// A harder exercise for good. Without a connection, only for this workout.
export function tryHarder(id: string) {
  Object.assign(swapping, { id, always: sub.online });
  return swapTo(exercise(id).slot.harder!);
}
// Asked again only once they have a heavier weight and reach that too.
export const keepExercise = (id: string) => { data.choices.kept[id] = topOf(exercise(id)); save(); };
// At the heaviest weight, or the most reps, the next step is a harder exercise. One at a time, and only if they want it.
export const harderOffer = () => { const list = exercises(); return list.find(e => e.slot.harder && e.id === e.slot.was && !workout().slots.some(s => s.use === e.slot.harder) && data.choices.kept[e.id] !== topOf(e)); };

/* ---- Countdown times ---- */
export const breakKeys = () => !data.me!.follow_along ? ['rest', ...(isShared() ? ['swap'] : []), ...(pairs().length ? ['pair'] : [])]
  : Object.keys(BREAKS).filter(key => key === 'swap' ? isShared() : key === 'warm_up' ? data.me!.warm_up || data.me!.cool_down : key === 'pair' ? pairs().length : key !== 'plates' || data.gear.plates);
export const openBreaks = () => openSheet('breaks', { title: 'Countdown times', close: 'Done', pop: true });
// Steps of 5 seconds up to a minute, then 15. The rest starts from the one the exercise in hand uses.
export function changeBreak(key: string, dir: number) {
  const { min, max, step } = BREAKS[key], from = led.guide?.from, now: number = breaks()[key] ?? ((from && exercise(from)) || current() || exercises()[0]).rest_sec;
  const by = step || ((dir > 0 ? now >= 60 : now > 60) ? 15 : 5);
  changeMe({ countdowns: { [key]: Math.max(min, Math.min(max, now + dir * by)) } });
}
export const resetBreaks = () => changeMe({ countdowns: Object.fromEntries(Object.keys(BREAKS).map(key => [key, null])) });
export const toggleMe = (key: string) => changeMe({ [key]: !data.me![key] });
export const toggleVoice = () => { hush(); toggleMe('voice'); };
export const hideDemo = (id: string) => { data.choices.hiddenDemos[id] = !data.choices.hiddenDemos[id]; save(); };
