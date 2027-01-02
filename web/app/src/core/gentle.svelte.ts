// Gentle sessions for a day without lifting: stretches, and the warm-up moves on their own. They play like the cool-down.
import { data } from './store.svelte';
import { startGentle, led } from './follow.svelte';
import { breaks, type Step } from './pace.svelte';
import { offToday } from './days.svelte';
import { keep, muscles, recoveryOn, restingToday, suitsToday, trainToday } from './recovery.svelte';
import { doneToday, underWay } from './session.svelte';
import { rest } from './timers.svelte';
import { openTab, toast } from './ui.svelte';

export type Gentle = 'stretch' | 'moves';
const NAMES: Record<Gentle, string> = { stretch: 'Stretches', moves: 'Easy moves' };
export const LENGTHS: [number, string][] = [[3, '3 min'], [5, '5 min'], [10, '10 min']];
export const stretching = $state({ minutes: 5 });
const allowed = (list: (Step & { leave_out_tag?: string })[] = []) => list.filter(m => !m.leave_out_tag || !(data.plan?.leave_out || []).includes(m.leave_out_tag));
const lasts = (m: Step) => (m.seconds + breaks().warm_up) * (m.per_side ? 2 : 1);

// The least rested muscles first, as many as fit. There is time to go round twice in ten minutes.
export function stretchSteps(minutes = stretching.minutes): Step[] {
  const all = muscles(), list = allowed(data.catalogue.cool_down) as (Step & { muscle: string })[];
  const wanted = [...list].sort((a, b) => all[b.muscle].sore - all[a.muscle].sore || all[a.muscle].share - all[b.muscle].share), chosen: Step[] = [];
  let left = minutes * 60 + 25;
  for (let round = 0; round < 2; round++) {
    const fit = wanted.filter(m => { const sec = lasts(m); if (sec > left) return false; left -= sec; return true; });
    chosen.push(...list.filter(m => fit.includes(m))); // in their own order, so you don't get up and down more than needed
  }
  return chosen.flatMap((m, at) => (m.per_side ? [1, 2] : [0]).map(turn => ({ ...m, at, turn })));
}
// Squats and lunges are too much for very sore legs.
const BENDS = ['air_squat', 'step_back_lunge'], LEGS = ['glutes', 'front_legs', 'back_legs'];
const gentleMoves = () => { const legs = LEGS.some(id => muscles()[id]?.sore === 2); return allowed(data.catalogue.warm_up).filter(m => !legs || !BENDS.includes(m.move)); };
const steps = (kind: Gentle): Step[] => kind === 'stretch' ? stretchSteps() : gentleMoves().map((m, at) => ({ ...m, at }));
export const gentleMinutes = (kind: Gentle) => Math.max(1, Math.round(steps(kind).reduce((sum, m) => sum + m.seconds + breaks().warm_up, 0) / 60));
export const gentleDone = (kind: Gentle) => !!recoveryOn()?.[kind === 'stretch' ? 'stretch_minutes' : 'easy_moves_minutes'];

export function begin(kind: Gentle) {
  if (underWay() || led.guide || rest.on) return toast('Finish your workout first');
  const list = steps(kind), minutes = gentleMinutes(kind);
  openTab('workout'); // it uses the player of the workout
  startGentle(NAMES[kind], kind === 'stretch', list, finished => {
    if (finished) keep(kind === 'stretch' ? { stretch_minutes: minutes } : { easy_moves_minutes: minutes });
    // Today asks next when they want to train, if the muscles of the workout still rest.
    openTab(finished && kind === 'stretch' && suitsToday().kind === 'rest' && trainToday() === null && !restingToday() && !offToday() && !doneToday() ? 'today' : 'recovery');
  });
}
