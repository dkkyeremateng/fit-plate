// What ends up on a plate, as it is eaten: cooked weights, and no oil or ginger in the list. The recipe has those.
import { amountOf, foodOf, ownThings, sideOf, withUnit, type Food, type Meal, type Side } from '../core/food.svelte';
import type { Dished } from '../core/types';
import { lower } from '../core/words';

export interface Served { food: string; name: string; much: (plate: Dished) => string } // '' if it isn't on that plate
export interface Part { name: string; foods: Served[] }

// Gives taste, or is what it cooks in.
const TASTE = new Set(['onions', 'pepper', 'shito_pack', 'ginger', 'garlic', 'lime', 'lemon', 'koobi', 'momoni', 'waakye_leaves', 'dawadawa', 'prekese', 'baobab', 'tomato_paste']);
const FRUIT = new Set(['banana', 'pawpaw', 'pineapple', 'mango', 'watermelon', 'orange', 'tangerine', 'apple', 'guava', 'soursop', 'passion_fruit', 'alasa']);
const NUTS = new Set(['groundnuts', 'groundnut_paste', 'cashews', 'tiger_nuts', 'coconut', 'agushi']), MILK = new Set(['evap_milk', 'milk_powder', 'yoghurt']);
// Foods that are weighed or counted raw, and the side that says how they are eaten.
const EATEN_AS: Record<string, string> = { rice: 'rice', rice_peas: 'waakye', oats: 'oats', maize: 'maize', yam: 'yam', cassava: 'cassava' };
const COOKED_MEAT = 0.74, COOKED_BEANS = 2.5; // what is left of 1 g, and the cups one dry cup becomes
// Nobody sees the beans in koose. The first food is the one that says how much there is.
const MADE: Record<string, { name: string; part: string; of: string[] }> = {
  koko_koose: { name: 'Koose', part: 'Protein', of: ['beans'] },
  pancakes_fruit: { name: 'Pancakes', part: 'Starch', of: ['wheat_flour', 'eggs', 'evap_milk'] },
  atadwe_milkye: { name: 'Atadwe milkye', part: 'Starch', of: ['tiger_nuts', 'rice', 'evap_milk'] }
};
const ORDER = ['Protein', 'Starch', 'Veg', 'Fruit', 'Milk and yoghurt', 'Nuts and seeds', 'Also on it'];

const isTaste = (id: string, food?: Food): boolean => TASTE.has(id) || (food?.category === 'Basics' && !MILK.has(id)) || (food?.category === 'Dry Goods & Oils' && /\boil\b|shea butter/i.test(food.name)) || (!!food?.like && TASTE.has(food.like));
function partOf(id: string, food?: Food) {
  const kind = food?.like || id;
  if (MILK.has(kind)) return 'Milk and yoghurt';
  if (NUTS.has(kind)) return 'Nuts and seeds';
  if (FRUIT.has(kind)) return 'Fruit';
  return { Proteins: 'Protein', Starches: 'Starch', 'Greens & Veg': 'Veg' }[food?.category || ''] || 'Also on it';
}
function asEaten(id: string, n: number): Served {
  const food = foodOf(id), name = (food?.name || id).replace(/,? ?\(?weight without bone\)/, x => x.startsWith(',') ? ')' : ''), side = sideOf(EATEN_AS[id]);
  if (side) return { food: id, name: food!.name, much: ({ scale }) => `about ${withUnit(n * scale / side.takes[0]!.amount, side.unit)}` };
  if (food?.unit?.[0] === 'g' && food.raw) return { food: id, name, much: ({ scale }) => `about ${Math.max(10, Math.round(n * scale * COOKED_MEAT / 10) * 10)} g cooked${name === food.name ? '' : ', without bones'}` };
  if (food?.category === 'Proteins' && food.unit?.[0] === 'cup dry') return { food: id, name, much: ({ scale }) => `about ${withUnit(n * scale * COOKED_BEANS, ['cup cooked', 'cups cooked'])}` };
  // "Half a handful of 25 g" is for weighing it out.
  const unit = food?.unit?.[0] || '', grams = !food?.raw && /^piece of \d+ g$/.test(unit) && food?.per?.grams;
  if (grams) return { food: id, name, much: ({ scale }) => `about ${Math.max(5, Math.round(n * scale * grams / 5) * 5)} g` };
  if (unit.startsWith('handful')) return { food: id, name, much: ({ scale }) => withUnit(n * scale, ['handful', 'handfuls']) };
  return { food: id, name, much: ({ scale }) => amountOf(id, n * scale, food?.spoon?.unit ?? food?.unit ?? null) };
}
const madeFrom = (id: string, n: number) => { const much = amountOf(id, n), dry = much.endsWith(' dry'); return `made with ${much.replace(/ dry$/, '')} of ${dry ? 'dry ' : ''}${lower(foodOf(id)?.name || id)}`; };

// The parts of a plate, and what else is in the food. An amount in a recipe is for two servings, and a plate's scale is for one.
export function served(meal: Meal, sides: Side[]): { parts: Part[]; also: string[] } {
  const from = ownThings().meals.find(x => x.meal.id === meal.id)?.typed.from, made = MADE[meal.id] || MADE[from || ''], has = (id: string) => meal.ingredients.some(i => i.food === id);
  const mixed = made && made.of.every(has) ? made : undefined;
  let seen = meal.ingredients.filter(i => !isTaste(i.food, foodOf(i.food)));
  if (!seen.length && !sides.length) seen = meal.ingredients;
  const parts: Part[] = [], put = (part: string, food: Served) => { const same = parts.find(p => p.name === part); if (same) same.foods.push(food); else parts.push({ name: part, foods: [food] }); };
  for (const side of sides) { const food = side.takes[0]!.food; put(partOf(food, foodOf(food)), { food, name: side.name, much: plate => plate.side === side.id ? withUnit(plate.amount, side.unit) : '' }); }
  for (const i of seen) {
    if (mixed?.of.includes(i.food)) { if (i.food === mixed.of[0]) put(mixed.part, { food: i.food, name: mixed.name, much: ({ scale }) => madeFrom(i.food, i.amount / 2 * scale) }); }
    else put(partOf(i.food, foodOf(i.food)), asEaten(i.food, i.amount / 2));
  }
  return { parts: parts.sort((a, b) => ORDER.indexOf(a.name) - ORDER.indexOf(b.name)), also: meal.ingredients.filter(i => !seen.includes(i)).map(i => lower(foodOf(i.food)?.name || i.food).replace(/ \(.*/, '')) };
}
