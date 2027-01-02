import { foodOf, library, sideOf, type Meal } from '../core/food.svelte';
import { problemsOf } from '../core/meals.svelte';
import { isLeftOut, isWanted } from './tastes.svelte';
// Everything a meal can be found by: its name, and what is in it.
const wordsOf = (m: Meal) => { const side = sideOf(m.side); return [m.name, m.short_name, side?.name, side?.title, ...[...m.ingredients, ...(side?.takes || [])].map(i => foodOf(i.food)?.name)].join(' ').toLowerCase(); };
export function found(list: Meal[], typed: string) {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return words.length ? list.filter(m => { const all = wordsOf(m); return words.every(w => all.includes(w)); }) : list;
}
// Meals that suit everyone eating come first, and of those what someone wants more often. What was left out comes last.
const place = (id: string) => isLeftOut(id) ? 9 : problemsOf(id).length || (isWanted(id) ? -1 : 0);
export const bestFirst = () => [...library()!.meals].sort((a, b) => place(a.id) - place(b.id));
// Only by name, for what someone had: their own first, then the ones that start with what they typed.
export function named(list: Meal[], typed: string) {
  const text = typed.trim().toLowerCase(), words = text.split(/\s+/).filter(Boolean), rank = (m: Meal) => (m.own ? 0 : 2) + (text && m.short_name.toLowerCase().startsWith(text) ? 0 : 1);
  return list.filter(m => { const all = `${m.name} ${m.short_name}`.toLowerCase(); return words.every(w => all.includes(w)); }).sort((a, b) => rank(a) - rank(b) || a.short_name.localeCompare(b.short_name));
}
