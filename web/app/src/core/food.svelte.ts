// What the meals are made of: foods, sides, recipes and eating plans. The same for everyone, so it is kept once on each phone.
import { call } from './api';
import { data } from './store.svelte';
import type { Own } from './types';

export type Size = 'breakfast' | 'main' | 'snack';
export interface Amount { food: string; amount: number }
export type Place = 'cupboard' | 'fridge' | 'freezer';
export interface Keeping { place: Place; days: number }
export interface Per { grams: number; kcal: number; protein: number; fat: number; carbs: number } // what one weighs, and what 100 g has
export interface Food {
  id: string; name: string; category: string; unit: [string, string] | null; keep: Keeping;
  raw?: 'fish' | 'shellfish' | 'chicken' | 'meat'; freezes?: boolean; chilled?: boolean; dry?: boolean; bulk?: { size: number; unit: string };
  usual_weeks?: number; limit?: { pack_g: number; day_g: number };
  per?: Per; spoon?: { unit: [string, string]; per: Per }; unknown?: boolean; own?: boolean;
  ready?: boolean; // a meal that is bought ready, so not for a pot
  shared?: boolean; like?: string; // someone added it, and it was checked for everyone
}
export interface Pinch { food: string; much: string } // a kitchen basic the steps use. Not in recipes kept from before they said so
export type PartId = 'starch' | 'protein' | 'veg';
export interface PlatePart { part: PartId; words: string; quarters?: number } // quarters of the plate, when somebody said
export interface Side { id: string; name: string; title: string; short: string; unit: [string, string] | null; takes: Amount[]; most: number; how: string; in_pot?: boolean; basics?: Pinch[] }
export interface Avoid { id: string; name: string; words: string; foods: string[]; note?: string }
export interface Meal {
  id: string; name: string; short_name: string; suits: Size[]; side: string; minutes: number; oil: string; tip: string; veg: string; protein: string;
  only_chosen?: boolean; ready?: boolean; ingredients: Amount[]; steps: string[]; own?: boolean; basics?: Pinch[];
  shared?: boolean; look?: string; // someone added it, and it was checked for everyone. look: the meal of ours whose drawing it has
  ahead?: number; freezes?: boolean; side_ahead?: boolean; // days it lasts in the fridge with the day it is cooked, if it can be frozen, and if its side cooks with it
  plate?: PlatePart[]; // for a meal someone added: what is on the plate, in words
  plans?: { id: string; with?: 'small' | 'avocado' }[]; // the ways of eating it suits, and how. Not in an answer kept from before it said so
  unknown?: string[]; // foods in it whose values nobody knows, so its figures are too low
}
export interface EatingPlan { id: string; name: string; about: string; carbs_g: number; vegetarian: boolean; health_check: boolean; under_65: boolean }
export interface MealTime { id: string; name: string; size: Size; order: number }
export interface Fast { hours: number; about: string; eating_hours: number; from_minute: number; meals_that_fit: number; strict: boolean }
export interface Library { foods: Food[]; sides: Side[]; avoid: Avoid[]; meals: Meal[]; eating_plans: EatingPlan[]; usual_times: MealTime[]; fasts: Fast[] }

const KEY = 'fitplate:food';
class Kept { all = $state.raw<Library | null>(read()); }
function read(): Library | null { try { return JSON.parse(localStorage.getItem(KEY)!); } catch { return null; } }
const kept = new Kept();
// What everyone has, and what your kitchen added.
export const library = () => all;
export const everyones = () => kept.all;
export async function fetchFood() {
  const got = await call('GET', '/v1/food');
  kept.all = got;
  try { localStorage.setItem(KEY, JSON.stringify(got)); } catch (error) { console.warn('The recipes only stay for this visit', error); }
}

export function forgetFood() { kept.all = null; localStorage.removeItem(KEY); }

const none: Own = { foods: [], meals: [] };
const own = $derived(data.meals?.own || none);
export const ownThings = () => own;
// Your own version of something takes the place of the one everyone has.
function mine<T extends { id: string }>(list: T[], others: T[]) { const ids = new Set(list.map(x => x.id)); return [...list, ...others.filter(x => !ids.has(x.id))]; }
const all = $derived.by((): Library | null => kept.all && (own.foods.length || own.meals.length) ? { ...kept.all, foods: mine([...own.foods.map(x => x.food), ...own.meals.flatMap(x => x.food || [])], kept.all.foods), meals: mine(own.meals.map(x => x.meal), kept.all.meals) } : kept.all);
const byId = <T extends { id: string }>(list?: T[]) => new Map((list || []).map(x => [x.id, x]));
const meals = $derived(byId(all?.meals)), sides = $derived(byId(kept.all?.sides)), foods = $derived(byId(all?.foods)), avoids = $derived(byId(kept.all?.avoid));
export const mealOf = (id: string | null | undefined) => id ? meals.get(id) : undefined;
export const sideOf = (id: string | null | undefined) => id ? sides.get(id) : undefined;
// New foods in a request, only while someone checks it.
class Visiting { foods = $state.raw(new Map<string, Food>()); }
export const visiting = new Visiting();
export const foodOf = (id: string) => visiting.foods.get(id) || foods.get(id);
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
// Sugar is bought by the bag and cooked by the spoon.
export const potUnit = (food?: Food) => food?.spoon?.unit ?? food?.unit ?? null;
export function amountOf(id: string, n: number, unit = foodOf(id)?.unit ?? null) {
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
// A meal of your own looks like the one that was chosen for it, or like the closest of ours.
export function lookFor(foods: Amount[], side = '') {
  const score = (m: Meal) => m.ingredients.filter(i => foods.some(f => f.food === i.food)).length / Math.max(foods.length, m.ingredients.length) + (side && m.side === side ? 0.25 : 0);
  const [best] = (kept.all?.meals || []).filter(m => !m.shared).map((m): [string, number] => [m.id, score(m)]).sort((a, b) => b[1] - a[1]);
  return best && best[1] >= 0.4 ? best[0] : 'plain';
}
const looks = $derived(new Map([...(kept.all?.meals || []).filter(m => m.shared).map((m): [string, string] => [m.id, m.look || lookFor(m.ingredients, m.side)]), ...own.meals.map(({ meal, typed }): [string, string] => [meal.id, typed.ready ? 'ready' : typed.look || lookFor(typed.foods, typed.side)])]));
export const lookOf = (id: string) => looks.get(id) || id;
export const dishArt = (id: string) => art.dish?.(lookOf(id)) || '';
export function photoOf(id: string | null | undefined) {
  const mine = id && own.meals.find(x => x.meal.id === id);
  return mine && mine.photo ? `/v1/kitchen/meals/${id}/photo?v=${mine.photo}` : '';
}
// What shows for it: the drawing made from that photo, once there is one, or the photo itself.
export function seenOf(id: string | null | undefined) {
  const mine = id && own.meals.find(x => x.meal.id === id);
  return mine && mine.photo && mine.drawn && mine.drawing?.state === 'ready' ? `/v1/kitchen/meals/${id}/drawing?v=${mine.drawing.tag}` : photoOf(id);
}
// A meal with a drawing of its own in the app.
export const hasArt = (id: string | null | undefined) => { const meal = mealOf(id); return !!meal && !meal.own && lookOf(meal.id) !== 'plain'; };
// A food that someone added: a food we know in its name, or the one it is most like. Otherwise a bag.
const BAG = '<path d="M24 26h32l4 38H20z" fill="#D9B98C"/><path d="M24 26h32l1 9H23z" fill="#B98F5C"/><path d="M33 31v-6a7 7 0 0 1 14 0v6" fill="none" stroke="#7A5A33" stroke-width="3" stroke-linecap="round"/>';
const BOTTLE = '<path d="M35 12h10v13c0 5 7 8 7 16v22a5 5 0 0 1-5 5H33a5 5 0 0 1-5-5V41c0-8 7-11 7-16z" fill="#8FB79B"/><path d="M28 42h24v15H28z" fill="#F6EFD9"/><path d="M34 9h12v6H34z" fill="#C8553D"/>';
function artOf(id: string) {
  const food = foodOf(id), like = food?.like || own.foods.find(x => x.food.id === id)?.typed.like;
  if (!food) return '';
  if (food.ready) return BOTTLE;
  const name = ` ${food.name.toLowerCase().replace(/[^\p{L}]+/gu, ' ')} `, found = Object.keys(art.food).filter(key => name.includes(` ${key.replaceAll('_', ' ')} `)).sort((a, b) => b.length - a.length)[0];
  return art.food[found || like || ''] || BAG;
}
export const foodArt = (id: string) => art.food[id] || artOf(id);
