// The sets each muscle got this week, next to what the workouts give in a full week.
// The API says what one set of each exercise counts for. Adding it up here keeps it right without a connection.
import { data, justDone, today, weekOf } from './store.svelte';
import { known } from './session.svelte';

export const weekDays = () => weekOf(today());
function count(list: [id: string, sets: number][]) {
  const total: Record<string, number> = {};
  for (const [id, sets] of list) for (const m of known(id).muscles || []) total[m.id] = (total[m.id] || 0) + m.sets * sets;
  return total;
}
export const planDays = (): number => data.plan?.workouts_a_week || 3;
export function muscleWeek(): { id: string; name: string; done: number; plan: number }[] {
  const week = weekDays(), finished = [...data.history.list, ...justDone()].filter(w => week.includes(w.performed_on));
  const done = count(finished.flatMap(w => w.exercises.map((e: any) => [e.exercise_id, e.sets.length])));
  const both = count(data.training.solo.workouts.flatMap((w: any) => w.exercises.map((e: any) => [e.exercise_id, e.sets]))); // the two workouts take turns
  return (data.catalogue.muscles || []).map((m: any) => ({ ...m, done: done[m.id] || 0, plan: Math.round((both[m.id] || 0) / 2 * planDays()) }));
}
export const half = (n: number) => `${n > 0 && n < 1 ? '' : Math.floor(n)}${n % 1 ? '½' : ''}`;
