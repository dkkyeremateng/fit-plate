// The day on show on Today, and everything on it in the order it happens. It goes back to today by itself after midnight.
import { adviceToday, restful } from '../core/advice.svelte';
import { daysChosen, trainingDays } from '../core/days.svelte';
import { gentleDone } from '../core/gentle.svelte';
import { mealOf } from '../core/food.svelte';
import { eatingHours, extrasOn, logged, mealHours, minuteNow, myTimes, planned, ready, settings, timesOf } from '../core/meals.svelte';
import { isOut } from '../core/out.svelte';
import { restedFrom, trainToday } from '../core/recovery.svelte';
import { myReminders } from '../core/reminders.svelte';
import { doneToday, underWay, workout } from '../core/session.svelte';
import { data, dayOf, justDone, today, weekOf } from '../core/store.svelte';
import type { Done, MealLog } from '../core/types';
import type { Meal } from '../core/food.svelte';
import { goal, trainedOn } from '../train/week.svelte';

const at = $state<{ day: string; on: string }>({ day: '', on: '' });
export const viewed = () => at.on === today() ? at.day : today();
export const seeDay = (day: string) => { Object.assign(at, { day, on: today() }); };

export type Lift = 'done' | 'rest' | 'under' | 'todo' | 'plan';
export type Item = { id: string; at: number; done: boolean } & ({ kind: 'meal'; name: string; meal?: Meal; log?: MealLog; out?: boolean } | { kind: 'extra'; log: MealLog } | { kind: 'workout'; state: Lift; name: string; label: string; did?: Done });
// The hour you usually train, in minutes after midnight: where you put it, else the time of your reminder.
export function workoutAt() {
  const own = data.meals?.settings.hours.workout;
  if (own !== undefined) return own;
  const info = myReminders();
  if (!info?.this_device) return 1020;
  const [h, m] = info.time.split(':').map(Number);
  return h * 60 + m;
}
const minuteOf = (when: string | number) => { const [h, m] = new Date(when).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: data.me?.timezone }).split(':').map(Number); return h % 24 * 60 + m; };
// Today it is when they said, else the usual time.
export const liftAt = () => trainToday() ?? workoutAt();
const LATEST = 1200, ROOM = 60; // not past 8 in the evening, and an hour away from every meal
// When the muscles of the workout are ready later today.
function readyAt() {
  const from = restedFrom();
  return adviceToday()?.wait === 'resting' && dayOf(from) === today() ? minuteOf(from) : null;
}
// The first half hour that suits it, or null.
export function suggestedAt() {
  const from = readyAt();
  if (from === null) return null;
  const hours = ready() ? mealHours(today()) : {}, eats = ready() ? myTimes().map(t => logged(today(), t.id)?.eaten_at ?? hours[t.id]) : [];
  for (let at = Math.ceil(Math.max(from, minuteNow()) / 30) * 30; at <= LATEST; at += 30) if (eats.every(eat => Math.abs(eat - at) >= ROOM)) return at;
  return null;
}
// "Better from this afternoon", until it is at a time that suits it.
export function betterWords() {
  const from = readyAt();
  return from !== null && from <= liftAt() ? '' : adviceToday()?.better || '';
}
export const canKeep = () => workoutAt() > minuteNow() - SOON;
// Later this week: the workouts still to do for the goal, on the days they chose, or else the days of their reminders. Without either nobody said when they train.
const ahead = $derived.by((): Record<string, string> => {
  const info = myReminders(), week = weekOf(today()), out: Record<string, string> = {};
  const chosen = daysChosen(), days: number[] = chosen ? trainingDays() : info?.this_device ? info.days : [];
  if (!days.length || !data.training.solo) return out;
  const trained = trainedOn(), here = week.indexOf(today()), turn = (l: string) => l === 'A' ? 'B' : 'A';
  let left = goal() - week.filter(d => trained.includes(d)).length, last = week.findLastIndex(d => trained.includes(d)), next = workout().label;
  if (!doneToday() && !restful(adviceToday()?.wait)) { left--; last = here; next = turn(next); }
  week.forEach((day, i) => { if (i > here && left > 0 && days.includes(i + 1) && (chosen || i - last > 1)) { out[day] = next; next = turn(next); last = i; left--; } });
  return out;
});
export function dayItems(day: string): Item[] {
  const items: Item[] = [], now = today(), usual = workoutAt();
  if (ready()) {
    const when = timesOf(day);
    for (const t of myTimes()) {
      const log = logged(day, t.id), plan = planned(day, t.id);
      if (day < now && !log && !plan) continue; // from before there was a plan
      items.push({ kind: 'meal', id: t.id, at: when[t.id], name: t.name, out: isOut(day, t.id), meal: isOut(day, t.id) ? undefined : mealOf(plan?.meal_id), log, done: !!log });
    }
    for (const log of extrasOn(day)) items.push({ kind: 'extra', id: log.id, at: when[log.id], log, done: true });
  }
  const did = day === now ? !underWay() && doneToday() : [...justDone(), ...data.history.list].find(w => w.performed_on === day), lift = { kind: 'workout' as const, id: 'workout' };
  if (did) items.push({ ...lift, at: !did.finished_at ? usual : dayOf(did.finished_at) > day ? 1439 : Math.max(300, minuteOf(did.finished_at) - 30), done: true, state: 'done', name: did.name, label: did.label, did });
  else if (day < now) { if (trainedOn().includes(day)) items.push({ ...lift, at: usual, done: true, state: 'done', name: 'Workout', label: '' }); }
  else if (day === now) items.push({ ...lift, at: liftAt(), done: false, state: underWay() ? 'under' : restful(adviceToday()?.wait) ? 'rest' : 'todo', name: workout().name, label: workout().label });
  else if (ahead[day]) items.push({ ...lift, at: usual, done: false, state: 'plan', name: data.training.solo.workouts.find((x: any) => x.label === ahead[day])?.name || 'Workout', label: ahead[day] });
  return items.sort((a, b) => a.at - b.at);
}
// The one thing that gets the big card. item: a meal or the workout. suits: what suits today instead of the workout. when: they have stretched,
// and now say when they train. fast: nothing comes before the fast is over. A workout under way comes first, then what has just come up, then
// what is next. Everything else is a small row. x: what it is about, or for the fast what comes after it.
export type Up = { card: 'item' | 'suits' | 'when'; x: Item } | { card: 'fast'; x?: Item } | null;
const SOON = 15, GONE = 180; // minutes before its time, and after
export function upNow(items: Item[]): Up {
  const now = minuteNow(), advice = adviceToday(), eat = eatingHours(today()), stretched = gentleDone('stretch');
  // While its muscles rest the workout isn't next, unless they chose the time themselves.
  const resting = advice?.wait === 'resting' && trainToday() === null;
  const open = items.filter(x => !x.done && !(x.kind === 'workout' && x.state === 'rest')), lift = open.find(x => x.kind === 'workout');
  const show = (x: Item): Up => x === lift && advice && (resting || !advice.wait) ? { card: 'suits', x } : { card: 'item', x };
  if (lift?.kind === 'workout' && lift.state === 'under') return { card: 'item', x: lift };
  const list = resting && stretched ? open.filter(x => x !== lift) : open;
  const here = list.findLast(x => x.at <= now + SOON && now - x.at < GONE);
  if (here) return show(here);
  if (resting && stretched && lift && now < LATEST) return { card: 'when', x: lift };
  const next = list.find(x => x.at > now && !(resting && x === lift));
  if (eat && now < eat.from && !(next && next.at < eat.from)) return { card: 'fast', x: next };
  return next ? show(next) : resting && !stretched && lift && lift.at > now ? show(lift) : null;
}
export const titleOf = (x: Item) => x.kind === 'workout' ? x.state === 'rest' ? 'Rest day' : x.name : x.log ? mealOf(x.log.meal_id)?.short_name || x.log.name : x.kind === 'meal' && x.out ? 'Eating out' : x.kind === 'meal' && x.meal ? x.meal.short_name : 'Nothing planned';
