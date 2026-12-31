// Watching how an exercise is done, before a workout starts or while looking at new workouts.
import { nameSheet, openSheet } from './ui.svelte';
import { reducedMotion } from './words';
import { clockOf } from '../figures/clocks.svelte';
import { exercise, exercises, known, versions } from './session.svelte';
import type { Exercise } from './types';

export const watching = $state<{ list: Exercise[]; at: number; swap: boolean }>({ list: [], at: 0, swap: false }); // swap: these can still be changed
let before: { sec: number; variant: number; paused: boolean; fresh: boolean } | null = null; // how its demo was, because the page behind shows the same one

const now = () => clockOf(watching.list[watching.at].id);
function begin() {
  const clock = now(), { sec, variant, paused, fresh } = clock;
  before = { sec, variant, paused, fresh };
  Object.assign(clock, { sec: 0, variant: 0, paused: reducedMotion, fresh: true });
}
const leave = () => { if (before) Object.assign(now(), before); };

export function watch(list: Exercise[], id: string, swap = false) {
  if (watching.list.length) leave();
  Object.assign(watching, { list, swap, at: Math.max(0, list.findIndex(ex => ex.id === id)) });
  begin();
  openSheet('watch', { title: watching.list[watching.at].name, pop: true, onClose() {
    leave();
    before = null;
    watching.list = [];
  } });
}
export function watchStep(to: number) {
  leave();
  watching.at = to;
  begin();
  nameSheet('watch', watching.list[to].name);
}
export const watchExercise = (id: string) => watch(exercises().flatMap(ex => [ex, ...versions(ex).map(v => ({ ...v.own, whose: v.p }))]), id, true);
export const watchHarder = (id: string) => { const { harder, options } = exercise(id).slot; watch([{ ...known(harder!), ...options.find(o => o.exercise_id === harder) } as Exercise], harder!); };
