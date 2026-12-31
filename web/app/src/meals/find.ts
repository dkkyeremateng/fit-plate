import { foodOf, library, sideOf, type Meal } from '../core/food.svelte';
import { problemsOf } from '../core/meals.svelte';
// Everything a meal can be found by: its name, and what is in it.
const wordsOf = (m: Meal) => { const side = sideOf(m.side); return [m.name, m.short_name, side?.name, side?.title, ...[...m.ingredients, ...(side?.takes || [])].map(i => foodOf(i.food)?.name)].join(' ').toLowerCase(); };
export function found(list: Meal[], typed: string) {
  const words = typed.toLowerCase().split(/\s+/).filter(Boolean);
  return words.length ? list.filter(m => { const all = wordsOf(m); return words.every(w => all.includes(w)); }) : list;
}
// Meals that suit everyone eating come first.
export const bestFirst = () => [...library()!.meals].sort((a, b) => problemsOf(a.id).length - problemsOf(b.id).length);
