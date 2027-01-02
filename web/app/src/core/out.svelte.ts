// Meals you eat out: nothing is planned or bought for them, but they count in your day, and the meals around them make room.
import { changing, dayName, extrasOn, logged, myTimes, numbers, planned, plannedOn, planOf, send, setMeals, settings, shared, target } from './meals.svelte';
import { DAY_NAMES, myDays, trend } from './progress.svelte';
import { data, today, weekOf } from './store.svelte';
import { toast } from './ui.svelte';
import { listWords, lower, plural } from './words';
import { why } from './api';

// Out, and nothing logged for it yet.
export const isOut = (day: string, time: string) => !!planned(day, time)?.out && !logged(day, time);
export const outWords = (day: string, time: string) => { const out = planned(day, time)?.out; return out && numbers() ? `counts as about ${out.kcal} kcal` : ''; };
// What your partner has at home then.
export const partnerHas = (day: string, time: string) => { const plan = planned(day, time); return shared() && plan?.out && plan.partner_plate ? plan.meal_id : null; };
// A main meal out, and the limit of an eating plan like keto.
export const MEAL_OUT = 1400;
export const carbLimit = () => data.meals?.carb_limit_g ?? null;

/* ---- What a day and a week come to ---- */
const kcalAt = (day: string, time: string) => { const log = logged(day, time), plan = planned(day, time); return log?.kcal ?? plan?.out?.kcal ?? plan?.plate?.kcal ?? 0; };
// The meals out of a day that aren't logged: with the planned ones they make the day.
export const outKcal = (day: string) => myTimes().filter(t => planned(day, t.id)?.out).reduce((sum, t) => sum + kcalAt(day, t.id), 0);
export const outOn = (day: string) => myTimes().filter(t => planned(day, t.id)?.out);
const dayKcal = (day: string) => myTimes().reduce((sum, t) => sum + kcalAt(day, t.id), 0) + extrasOn(day).reduce((sum, l) => sum + (l.kcal || 0), 0);
export const lessOn = (day: string) => planOf(day)?.days.find(d => d.date === day)?.less_kcal || 0;
// A day of the week on average, when it has a meal out and every day is known.
export function weekDay(day: string) {
  const week = weekOf(day);
  return target() && week.some(d => outOn(d).length) && week.every(d => plannedOn(d).length) ? Math.round(week.reduce((sum, d) => sum + dayKcal(d), 0) / 70) * 10 : null;
}
export const weekIsSmaller = (day: string) => weekOf(day).some(lessOn);
// If the other meals give something up for one out. The API has the last word. This is only for what the app says before.
export function makesRoom() {
  const { kcal_target, health_condition, weight_goal, height_cm, birth_year } = settings(), kg = trend(myDays()?.weight || []).kg;
  if (!kcal_target || health_condition !== false || weight_goal === 'gain' || birth_year && +today().slice(0, 4) - birth_year >= 65) return false;
  return !(height_cm && kg && kg / (height_cm / 100) ** 2 < 20);
}

/* ---- Every week ---- */
export const usualOut = () => settings().usual_out || [];
export const outEveryWeek = (day: number, time: string) => usualOut().some(x => x.time_id === time && x.days.includes(day));
export function usualWords() {
  const mine = myTimes(), all = DAY_NAMES.map((name, i) => ({ name, at: mine.filter(t => outEveryWeek(i + 1, t.id)) })).filter(d => d.at.length);
  const words = all.flatMap(d => d.at.length === mine.length && mine.length > 1 ? [`all of ${d.name}`] : d.at.map(t => `${d.name} ${lower(t.name)}`));
  return !words.length ? 'No usual days' : words.length > 2 ? `${plural(all.reduce((n, d) => n + d.at.length, 0), 'meal')} a week` : listWords(words).replace(/^a/, 'A');
}
export const saveUsual = (usual_out: { time_id: string; days: number[] }[]) => setMeals({ usual_out });

/* ---- One day ---- */
export async function saveOut(day: string, out: string[], home: string[], both: boolean) {
  if (changing.busy) return false;
  try {
    for (const [list, is] of [[out, true], [home, false]] as [string[], boolean][]) if (list.length) await send('PUT', `/v1/meals/out/${day}`, { time_ids: list, out: is, both });
  } catch (error) { toast(why(error)); return false; }
  const name = dayName(day), when = /^(Today|Tomorrow|Next)/.test(name) ? lower(name) : `on ${name}`;
  toast(out.length ? `You're eating out ${when}` : `You're home ${when}`);
  return true;
}
// A planned meal that is cooked already. Your part of it is still there.
export const cookedAlready = (day: string, time: string) => { const plan = planned(day, time); return !!plan?.cook_on && plan.cook_on < today() && !!plan.plate; };
