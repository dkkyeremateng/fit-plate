// Checking what people ask to add for everyone. Its pages lie on the same sheet as your own meals and foods, and look the same.
import { call, Failed, why } from '../core/api';
import { everyones, fetchFood, foodOf, visiting, type Food } from '../core/food.svelte';
import { changing } from '../core/meals.svelte';
import { checking, fetchReview } from '../core/review.svelte';
import { data } from '../core/store.svelte';
import { sentSoFar, useMeals } from '../core/sync.svelte';
import type { CheckFood, Request, SharedItem, TypedFood } from '../core/types';
import { ask, toast } from '../core/ui.svelte';
import { listWords } from '../core/words';
import { changed, draftFood, draftMeal, foodBody, foodPage, goBack, goTo, mealBody, mealPage, mealSpot, open, page, wrong, type Checking, type FoodPage, type MealPage, type ReasonPage } from './own.svelte';

export function openReview() {
  open({ kind: 'review', top: 0 });
  fetchReview();
}
// New foods in a request aren't in anyone's list yet, so they come along while it is open.
const visit = (foods: CheckFood[]) => { visiting.foods = new Map(foods.map(f => [f.food.id, f.food])); };
const foodCheck = ({ food, typed }: CheckFood, check: Checking): FoodPage => ({ ...foodPage(food.id, '', draftFood(food.id, '', typed)), check });
export function goRequest({ meal, foods, id, version, from, asked_on }: Request) {
  const request = { id, version, from, asked_on };
  visit(foods);
  goTo(meal ? { ...mealPage(meal.meal.id, draftMeal(null, meal.typed)), check: { request, alike: meal.alike, foods: $state.snapshot(foods) as CheckFood[] } } : foodCheck(foods[0], { request, alike: foods[0].alike, foods: [] }));
}
export function goShared({ meal, food }: SharedItem) {
  visit([]);
  goTo(meal ? { ...mealPage(meal.meal.id, draftMeal(null, meal.typed)), check: { alike: meal.alike, foods: [] } } : foodCheck(food!, { alike: food!.alike, foods: [] }));
}

/* ---- A new food in a meal ---- Kept on the page of the meal until that is added. */
export const newIn = (p: MealPage, id: string) => p.check?.foods.find(f => f.food.id === id);
export const goNewFood = (p: MealPage, id: string) => { const f = newIn(p, id)!; goTo(foodCheck(f, { alike: f.alike, foods: [], meal: p })); };
const UNITS: Record<string, [string, string] | null> = { one: null, g: ['g', 'g'], cup: ['cup', 'cups'], tbsp: ['tbsp', 'tbsp'], tsp: ['tsp', 'tsp'], piece: ['piece', 'pieces'], bunch: ['bunch', 'bunches'], tin: ['tin', 'tins'], packet: ['packet', 'packets'], bottle: ['bottle', 'bottles'], ball: ['ball', 'balls'] };
// The food as the API will make it, so the figures of the meal follow a correction straight away.
function asFood(old: Food, typed: TypedFood): Food {
  const like = typed.like ? foodOf(typed.like) : undefined, from = typed.packet || like?.spoon?.per || like?.per, grams = typed.count === 'g' ? 1 : typed.grams || 0;
  return { ...old, name: typed.name, category: typed.category, unit: UNITS[typed.count], like: typed.like, unknown: !from, per: from && { grams, kcal: from.kcal, protein: from.protein, fat: from.fat, carbs: from.carbs } };
}
export function keepFood(p: FoodPage) {
  const typed = foodBody(p), foods = p.check!.meal!.check!.foods, at = foods.findIndex(f => f.food.id === p.id);
  if (!typed) return;
  foods[at] = { ...foods[at], typed, food: asFood(foods[at].food, typed) };
  visit($state.snapshot(foods) as CheckFood[]);
  p.check!.meal!.was = ''; // so leaving asks first
  goBack();
}
// One of ours in place of a new food. How much of it can't be known when they are counted in another way.
export function useOurs(p: FoodPage, id: string) {
  const meal = p.check!.meal!, foods = meal.d.foods, at = foods.findIndex(f => f.food === p.id), had = foods.some(f => f.food === id);
  const same = JSON.stringify(foodOf(id)?.spoon?.unit ?? foodOf(id)?.unit) === JSON.stringify(foodOf(p.id)?.unit), name = foodOf(id)!.name;
  if (had) foods.splice(at, 1); else foods[at] = { food: id, amount: same ? foods[at].amount : null };
  goBack(had ? '#own [data-field="foods"]' : `#own [data-field="a${at}"]`);
  toast(had ? `${name} was in it already. Check how much` : same ? `${name} is in it now` : `Say how much ${name} goes in`);
}

/* ---- Answers ---- */
async function answer(p: MealPage | FoodPage | ReasonPage, method: string, path: string, body: unknown, words: string, spot = (field: string) => field) {
  if (changing.busy) return;
  p.wrong = null;
  changing.busy = true;
  const id = data.me?.id;
  try {
    const got = await call(method, `/v1/review${path}`, body);
    if (data.me?.id !== id) return;
    checking.now = got;
    toast(words);
    while (page()?.kind !== 'review' && goBack()) { /* down to the list */ }
    visit([]);
    // What everyone has is different now, on this phone too.
    await fetchFood();
    const before = sentSoFar(), meals = await call('GET', '/v1/meals');
    if (data.me?.id === id) useMeals(meals, before);
  } catch (error) {
    const field = error instanceof Failed ? error.fields[0]?.field : '';
    if (error instanceof Failed && ['request_changed', 'not_found'].includes(error.code)) {
      toast(why(error));
      while (page()?.kind !== 'review' && goBack()) { /* down to the list */ }
      fetchReview();
    } else if (page() === p) wrong(p, field ? spot(field) : 'all', why(error));
    else if (page()) toast(why(error));
  } finally { changing.busy = false; }
}
export function addMeal(p: MealPage) {
  const { request, foods } = p.check!, body = mealBody(p), used = foods.filter(f => body.foods.some(x => x.food === f.food.id));
  const spot = (field: string) => { const [, i] = field.match(/^foods\[(\d+)\]/) || []; return i ? `x${used[+i].food.id}` : mealSpot(p, field.replace('meal.', '')); };
  return request ? answer(p, 'POST', `/requests/${request.id}/add`, { version: request.version, meal: body, foods: used.map(f => ({ id: f.food.id, food: f.typed })) }, `Everyone has ${body.name} now`, spot) : answer(p, 'PUT', `/items/${p.id}`, { meal: body }, 'Changed for everyone', spot);
}
export function addFood(p: FoodPage) {
  const { request } = p.check!, food = foodBody(p), spot = (field: string) => field.replace(/^(foods\[0\]\.)?food\./, '');
  if (!food) return;
  return request ? answer(p, 'POST', `/requests/${request.id}/add`, { version: request.version, foods: [{ id: p.id, food }] }, `Everyone has ${food.name} now`, spot) : answer(p, 'PUT', `/items/${p.id}`, { food }, 'Changed for everyone', spot);
}
export const goReason = (p: MealPage | FoodPage) => goTo({ kind: 'reason', id: p.id, isNew: false, d: { reason: '' }, was: JSON.stringify({ reason: '' }), wrong: null, top: 0, about: p }, '#own-reason');
export function sendReason(p: ReasonPage) {
  const request = p.about.check!.request, reason = p.d.reason;
  return request ? answer(p, 'POST', `/requests/${request.id}/refuse`, { version: request.version, reason }, 'Answer sent') : answer(p, 'POST', `/items/${p.id}/remove`, { reason }, 'Taken out for everyone');
}
