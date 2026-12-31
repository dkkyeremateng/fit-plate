// How often you want a meal planned. In a shared kitchen the plan is for both, so what your partner says counts there too.
import { mealOf } from '../core/food.svelte';
import { change, dayName, logged, myTimes, shared, weeksLeft, plannedOn } from '../core/meals.svelte';
import { data, today } from '../core/store.svelte';
import type { Taste } from '../core/types';
import { ask } from '../core/ui.svelte';
import { lower } from '../core/words';

const said = (id: string) => data.meals?.tastes?.[id];
export const myTaste = (id: string): Taste => said(id)?.me || 'usual';
export const theirTaste = (id: string): Taste => said(id)?.partner || 'usual';
export const isLeftOut = (id: string) => myTaste(id) === 'never' || theirTaste(id) === 'never';
export const isWanted = (id: string) => !isLeftOut(id) && (myTaste(id) === 'more' || theirTaste(id) === 'more');
// For a small card.
export const tasteWord = (id: string) => myTaste(id) === 'never' ? 'You left it out' : theirTaste(id) === 'never' ? `${data.partner?.name} left it out` : isWanted(id) ? 'More often' : '';

const SAID: Record<Taste, string> = { more: "You'll see it more often", usual: 'Planned as usual', never: "The app won't plan it" };
// The days that still have it, apart from what is cooked or eaten.
const toCome = (id: string) => weeksLeft().filter(day => plannedOn(day).some(m => m.meal_id === id && myTimes().some(t => t.id === m.time_id) && !logged(day, m.time_id) && !(m.cook_on && m.cook_on < today())));
export function setTaste(id: string, plan: Taste) {
  if (plan === myTaste(id)) return;
  const send = (change_planned: boolean) => { change('PUT', `/v1/meals/tastes/${id}`, { plan, change_planned }, change_planned ? 'Left out, and other meals are planned' : SAID[plan]); };
  const days = plan === 'never' ? toCome(id) : [];
  if (!days.length) return send(false);
  const name = dayName(days[0]), when = days.length > 1 ? `on ${days.length} days` : `for ${/^(Today|Tomorrow|Next)/.test(name) ? lower(name) : name}`;
  ask({ title: 'Plan something else then?', body: `${mealOf(id)!.short_name} is planned ${when}${shared() ? `, for you and ${data.partner?.name}` : ''}. Keep it there if you have bought the food already. After that the app won't plan it.`, yes: 'Plan something else', no: 'Keep it there', onYes: () => send(true), onNo: () => send(false) });
}
