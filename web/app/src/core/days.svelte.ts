// The days of the week you train. Until you choose them they are only suggestions, and the workout shows every day.
// 1 is Monday and 7 is Sunday, as in the API.
import { call, why } from './api';
import { DAY_NAMES } from './progress.svelte';
import { restingToday, trainToday } from './recovery.svelte';
import { myReminders } from './reminders.svelte';
import { doneToday, underWay } from './session.svelte';
import { addDays, data, saveCopies, today, weekOf } from './store.svelte';
import { sync } from './sync.svelte';
import { toast } from './ui.svelte';
import { listWords } from './words';

export const FEWEST = 2, MOST = 4;
const USUAL: Record<number, number[]> = { 2: [1, 4], 3: [1, 3, 5], 4: [1, 2, 4, 5] };
export const trainingDays = (): number[] => data.plan?.training_days || USUAL[data.plan?.workouts_a_week] || USUAL[3];
export const daysChosen = () => !!data.plan?.days_chosen;
export const dayNames = (days: number[]) => listWords(days.map(d => DAY_NAMES[d - 1]));

const numberOf = (day: string) => weekOf(day).indexOf(day) + 1;
export const trainsOn = (day: string) => trainingDays().includes(numberOf(day));
// Today isn't one of them, and you didn't move your workout to it.
export const offToday = () => daysChosen() && !trainsOn(today()) && trainToday() === null && !underWay() && !doneToday() && !restingToday();
// "tomorrow" or "on Friday": the first of them after today.
export function nextWords() {
  const ahead = [1, 2, 3, 4, 5, 6, 7].find(n => trainsOn(addDays(today(), n)))!;
  return ahead === 1 ? 'tomorrow' : `on ${DAY_NAMES[numberOf(addDays(today(), ahead)) - 1]}`;
}

// How far a day is from each of the others, nearest first. The week goes round, so Sunday is next to Monday.
const apart = (day: number, days: number[]) => days.filter(d => d !== day).map(d => Math.min((day - d + 7) % 7, (d - day + 7) % 7)).sort();
const nearer = (a: number[], b: number[]) => { const i = a.findIndex((n, at) => n !== b[at]); return i < 0 ? 0 : a[i] - b[i]; };
// Another number of days: most of yours stay, with as much rest between them as there is.
export function fitDays(days: number[], n: number): number[] {
  if (`${days}` === `${USUAL[days.length]}`) return USUAL[n];
  const list = [...days];
  while (list.length > n) list.splice(list.indexOf([...list].sort((a, b) => nearer(apart(a, list), apart(b, list)) || b - a)[0]), 1);
  while (list.length < n) list.push([1, 2, 3, 4, 5, 6, 7].filter(d => !list.includes(d)).sort((a, b) => nearer(apart(b, list), apart(a, list)) || a - b)[0]);
  return list.sort();
}

// Shown at once and then saved. A few quick taps wait for each other, and only the last one is sent.
let waiting: number[] | null = null, sending = false;
export async function setDays(days: number[]) {
  const id = data.me?.id, was = $state.snapshot(data.plan);
  const show = (plan: any) => { data.plan = plan; if (myReminders()) myReminders().days = plan.training_days; };
  show({ ...was, training_days: days, days_chosen: true, workouts_a_week: days.length });
  waiting = days;
  if (sending) return;
  sending = true;
  try {
    while (waiting) {
      const these: number[] = waiting;
      waiting = null;
      const answer = await call('PUT', '/v1/training/plan/days', { days: these });
      if (data.me?.id !== id) break;
      if (!waiting) show(answer);
    }
    data.stale = true; // the goal for this week
  } catch (error) {
    if (data.me?.id === id) { show(was); toast(why(error)); data.stale = true; }
  }
  waiting = null;
  sending = false;
  if (data.me?.id !== id) return;
  saveCopies();
  sync();
}
