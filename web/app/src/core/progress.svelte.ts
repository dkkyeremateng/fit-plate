// Weights and walks. They are saved on the phone first, so they work without a connection.
import { data, addDays, dayWords, today, weekOf } from './store.svelte';
import { changeDay, withDays } from './sync.svelte';
import { openSheet, toast } from './ui.svelte';

export const shortDay = (day: string) => dayWords(day, { weekday: 'short', day: 'numeric', month: 'short' });
export const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/* ---- Weight ---- The same sums as WeightTrend in internal/training, so they are right before the API has the latest weight. */
export interface Weight { logged_on: string; weight_kg: number; average_kg?: number }
const ENOUGH = 3; // weights in a week, before a change from one week to the next means anything
function average(list: Weight[], day: string) {
  const from = addDays(day, -6), near = list.filter(w => w.logged_on >= from && w.logged_on <= day);
  return { n: near.length, kg: near.length ? near.reduce((sum, w) => sum + w.weight_kg, 0) / near.length : 0 };
}
export function trend(list: Weight[]) {
  const now = average(list, today()), before = average(list, addDays(today(), -7));
  return { days: list.map((w, i) => ({ ...w, average_kg: average(list.slice(Math.max(0, i - 6), i + 1), w.logged_on).kg })), kg: now.n ? now.kg : null, change: now.n >= ENOUGH && before.n >= ENOUGH ? Math.round((now.kg - before.kg) * 10) / 10 : null };
}
// Without a copy of the progress yet there is nothing to add to, so what was saved here is all there is.
export const myDays = () => data.progress ? withDays() : null;
export const weighedToday = (): number | null => myDays()?.weight.find(w => w.logged_on === today())?.weight_kg ?? null;
// Saves a weight. What is wrong with it, or nothing.
export function saveWeight(day: string, typed: string | number | null | undefined) {
  const kg = Math.round(+(typed || 0) * 10) / 10;
  if (!day || day > today() || day < addDays(today(), -700)) return 'Choose today or a day in the last two years.';
  if (!(kg >= 35 && kg <= 250)) return 'Use a weight from 35 to 250 kg.';
  changeDay('weights', day, kg);
  toast(`Saved ${kg.toFixed(1)} kg`);
  return '';
}
export function removeWeight(day: string) {
  const kg = withDays().weight.find(w => w.logged_on === day)!.weight_kg;
  changeDay('weights', day, null);
  toast(`Removed ${kg.toFixed(1)} kg on ${shortDay(day)}`);
}
export const weightsOf = $state({ mine: true });
export function openWeights(mine: boolean) {
  weightsOf.mine = mine;
  openSheet('weights', { title: mine ? 'All weights' : `${data.partner.name}'s weights`, close: 'Done' });
}

/* ---- Walks and the week ---- */
export const walkedOn = (day: string) => !!myDays()?.walks.includes(day);
export const toggleWalk = (day: string) => changeDay('walks', day, walkedOn(day) ? null : true);
export function walkTogether() {
  data.choices.walkedTogether = today();
  changeDay('walks', today(), true);
  changeDay('partner/walks', today(), true);
  toast(`Saved a walk for you and ${data.partner.name}`);
}
export interface Week { goals: { workouts: number; walks: number }; workoutDays: string[]; walks: string[]; workouts: number; lifts: any[]; weight?: Weight[] }
export const inWeek = (days: string[]) => { const week = weekOf(today()); return week.filter(d => days.includes(d)).length; };
// What someone shares, in the same shape as your own. null when they share nothing of it.
export function theirDays(): Week | null {
  const a = data.theirs?.progress?.activity;
  return a ? { goals: a.weekly_goals, walks: a.walk_days, workoutDays: a.workout_days, workouts: a.workouts_done, lifts: a.lifts } : null;
}
