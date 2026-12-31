// What the meals are made of: foods, sides, recipes and eating plans. The same for everyone, so it is kept once on each phone.
import { call } from './api';

export type Size = 'breakfast' | 'main' | 'snack';
export interface Amount { food: string; amount: number }
export type Place = 'cupboard' | 'fridge' | 'freezer';
export interface Keeping { place: Place; days: number }
export interface Food {
  id: string; name: string; category: string; unit: [string, string] | null; keep: Keeping;
  raw?: 'fish' | 'shellfish' | 'chicken' | 'meat'; freezes?: boolean; chilled?: boolean; dry?: boolean; bulk?: { size: number; unit: string };
  usual_weeks?: number; first_basic?: boolean; limit?: { pack_g: number; day_g: number };
}
export interface Side { id: string; name: string; title: string; short: string; unit: [string, string] | null; takes: Amount[]; most: number; how: string }
export interface Avoid { id: string; name: string; words: string; foods: string[]; note?: string }
export interface Meal {
  id: string; name: string; short_name: string; suits: Size[]; side: string; minutes: number; oil: string; tip: string; veg: string; protein: string;
  only_chosen?: boolean; ingredients: Amount[]; steps: string[];
}
export interface EatingPlan { id: string; name: string; about: string; carbs_g: number; vegetarian: boolean; health_check: boolean; under_65: boolean }
export interface MealTime { id: string; name: string; size: Size; order: number }
export interface Fast { hours: number; about: string; eating_hours: number; from_minute: number; meals_that_fit: number; strict: boolean }
export interface Library { foods: Food[]; sides: Side[]; avoid: Avoid[]; meals: Meal[]; eating_plans: EatingPlan[]; usual_times: MealTime[]; fasts: Fast[] }

const KEY = 'fitplate:food';
class Kept { all = $state.raw<Library | null>(read()); }
function read(): Library | null { try { return JSON.parse(localStorage.getItem(KEY)!); } catch { return null; } }
const kept = new Kept();
export const library = () => kept.all;
export async function fetchFood() {
  const got = await call('GET', '/v1/food');
  kept.all = got;
  try { localStorage.setItem(KEY, JSON.stringify(got)); } catch (error) { console.warn('The recipes only stay for this visit', error); }
}

export function forgetFood() { kept.all = null; localStorage.removeItem(KEY); }

const byId = <T extends { id: string }>(list?: T[]) => new Map((list || []).map(x => [x.id, x]));
const meals = $derived(byId(kept.all?.meals)), sides = $derived(byId(kept.all?.sides)), foods = $derived(byId(kept.all?.foods)), avoids = $derived(byId(kept.all?.avoid));
export const mealOf = (id: string | null | undefined) => id ? meals.get(id) : undefined;
export const sideOf = (id: string | null | undefined) => id ? sides.get(id) : undefined;
export const foodOf = (id: string) => foods.get(id);
export const avoidOf = (id: string) => avoids.get(id);
// The full name, with the side someone gets.
export const nameOf = (meal: Meal, side?: string | null) => meal.name.replace('{side}', sideOf(side || meal.side)?.title || '');

/* ---- Amounts ---- */
const PARTS = ['', '¼', '½', '¾'];
export function fraction(n: number) {
  const quarters = Math.max(1, Math.round(n * 4));
  return `${Math.floor(quarters / 4) || ''}${PARTS[quarters % 4]}`;
}
export const withUnit = (n: number, unit: [string, string] | null) => unit ? `${fraction(n)} ${n <= 1 ? unit[0] : unit[1]}` : fraction(n);
export function amountOf(id: string, n: number) {
  const unit = foodOf(id)?.unit ?? null;
  if (n < 0.125) return 'a little';
  if (unit?.[0] === 'g') return n >= 1000 ? `${+(n / 1000).toFixed(2)} kg` : `${Math.round(n / 5) * 5} g`;
  if (unit?.[0] === 'tsp' && n >= 3) return `${fraction(n / 3)} tbsp`;
  return withUnit(n, unit);
}

/* ---- Pictures ---- Drawn by scripts of their own, fetched the first time a page needs them. */
class Art { dish = $state.raw<((id: string) => string) | null>(null); food = $state.raw<Record<string, string>>({}); }
const art = new Art();
let asked = false;
export function wantArt() {
  if (asked) return;
  asked = true;
  const from = (file: string) => import(/* @vite-ignore */ file);
  Promise.all([from('/food/dishes.js'), from('/food/foods.js')]).then(([dishes, all]) => { art.dish = dishes.default; art.food = all.default; }, error => {
    asked = false; // the next page that needs them tries again
    console.warn('The pictures of the meals could not be loaded', error);
  });
}
export const dishArt = (id: string) => art.dish?.(id) || '';
export const foodArt = (id: string) => art.food[id] || '';
