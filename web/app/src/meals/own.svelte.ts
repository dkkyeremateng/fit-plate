// Meals and foods of your own: the list of them, and a page to add or change one.
// The pages lie on top of each other, so a new food goes back to the meal it was for. Saving needs a connection.
import { tick } from 'svelte';
import { Failed, why } from '../core/api';
import { avoidOf, foodOf, library, mealOf, ownThings, photoOf, sideOf, type Amount, type Food, type Keeping, type Meal, type Per, type Size } from '../core/food.svelte';
import { basicOf } from '../core/market.svelte';
import { change, changing, send, shared } from '../core/meals.svelte';
import { shrink } from '../core/photos';
import { newID } from '../core/session.svelte';
import { data } from '../core/store.svelte';
import { ask, closeSheet, nameSheet, openSheet, openTab, toast, ui } from '../core/ui.svelte';
import { wide } from '../core/wide.svelte';
import { listWords, upper } from '../core/words';
import { keeping, seeFood } from '../market/keeping.svelte';
import { openBlock, picked } from './picked.svelte';

type Typed = number | null | undefined; // what a box for a number holds
export interface MealDraft {
  name: string; suits: Size; serves: Typed; foods: { food: string; amount: Typed }[]; side: string; steps: string; minutes: Typed; planned: boolean; look: string;
  picture?: Blob | null; url: string; // a new picture, or null to take it away
}
export interface FoodDraft {
  name: string; category: string; count: string; raw: string; has: string[]; values: 'like' | 'packet' | 'none'; like: string; packet: { kcal: Typed; protein: Typed; fat: Typed; carbs: Typed }; grams: Typed; keep: Keeping; every: number;
}
interface Base { id: string; isNew: boolean; was: string; wrong: { field: string; words: string } | null; top: number }
export type MealPage = Base & { kind: 'meal'; d: MealDraft; copied: boolean };
export type FoodPage = Base & { kind: 'food'; d: FoodDraft };
type Page = { kind: 'list'; top: number } | MealPage | FoodPage;

const own = $state<{ pages: Page[] }>({ pages: [] });
let after: ((id: string) => void) | null = null; // what to do with a new meal
export const page = (): Page | undefined => own.pages.at(-1);
export const forWhom = () => shared() ? `you and ${data.partner?.name}` : 'you';

/* ---- What people choose from ---- */
export const COUNTS: [string, string, one?: string][] = [['one', 'One by one'], ['g', 'By weight, in grams'], ['cup', 'Cups', 'cup'], ['tbsp', 'Tablespoons', 'tablespoon'], ['tsp', 'Teaspoons', 'teaspoon'], ['piece', 'Pieces', 'piece'], ['bunch', 'Bunches', 'bunch'], ['tin', 'Tins', 'tin'], ['packet', 'Packets', 'packet'], ['bottle', 'Bottles', 'bottle'], ['ball', 'Balls', 'ball']];
export const RAW: [string, string][] = [['', 'No, it is smoked, dried, tinned or cooked'], ['fish', 'Raw fish'], ['shellfish', 'Raw shrimps, crab or snails'], ['chicken', 'Raw chicken or other bird'], ['meat', 'Raw meat']];
const WEIGHS: Record<string, number> = { tbsp: 15, tsp: 5 };

/* ---- The pages ---- */
function draftMeal(id: string | null): MealDraft {
  const old = ownThings().meals.find(x => x.meal.id === id)?.typed;
  if (!old) return { name: '', suits: 'main', serves: 2, foods: [], side: '', steps: '', minutes: null, planned: true, look: '', url: '' };
  const { name, suits, serves, foods, side = '', steps, minutes, planned, look = '' } = $state.snapshot(old);
  return { name, suits, serves, foods, side, steps: steps.join('\n'), minutes, planned, look, url: photoOf(id) };
}
function draftFood(id: string | null, name: string): FoodDraft {
  const old = $state.snapshot(ownThings().foods.find(x => x.food.id === id)?.typed), blank = { kcal: null, protein: null, fat: null, carbs: null };
  if (!old) return { name, category: 'Greens & Veg', count: 'one', raw: '', has: [], values: 'like', like: '', packet: blank, grams: null, keep: { place: 'fridge', days: 7 }, every: 4 };
  return {
    name: old.name, category: old.category, count: old.count, raw: old.raw || '', has: old.has, values: old.like ? 'like' : old.packet ? 'packet' : 'none', like: old.like || '', packet: old.packet || blank,
    grams: old.grams || null, keep: old.keep || { place: 'fridge', days: 7 }, every: basicOf(id!)?.every_weeks || 0
  };
}
const mealPage = (id: string | null, d = draftMeal(id), copied = false): MealPage => ({ kind: 'meal', id: id || newID(), isNew: !id, d, was: JSON.stringify(d), wrong: null, top: 0, copied });
function foodPage(id: string | null, name = ''): FoodPage { const d = draftFood(id, name); return { kind: 'food', id: id || newID(), isNew: !id, d, was: JSON.stringify(d), wrong: null, top: 0 }; }

const titleOf = (p: Page) => p.kind === 'list' ? 'Your own meals and foods' : `${p.isNew ? 'Add a' : 'Change your'} ${p.kind}`;
const closeOf = (p: Page) => p.kind === 'list' ? 'Done' : own.pages.length > 1 ? 'Back' : 'Cancel';
const box = () => document.getElementById('own');
function open(p: Page, then: typeof after = null) {
  own.pages = [p];
  after = then;
  openSheet('own', { title: titleOf(p), close: closeOf(p), pop: true, stay, onClose() { own.pages.forEach(letGo); own.pages = []; after = null; } });
}
// `then` gets the ID of a new meal.
export function openOwn(kind: Page['kind'] = 'list', id: string | null = null, then: typeof after = null) {
  open(kind === 'list' ? { kind, top: 0 } : kind === 'meal' ? mealPage(id) : foodPage(id), then);
}
const letGo = (p: Page) => { if (p.kind === 'meal' && p.d.picture) URL.revokeObjectURL(p.d.url); };
// Shows the newest page, from the top or from where you left it.
async function turn(focus = '#own .sheet-head .link') {
  const p = page()!;
  nameSheet('own', titleOf(p), closeOf(p));
  await tick();
  box()?.scrollTo(0, p.top);
  document.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
}
function goTo(p: Page, focus?: string) {
  page()!.top = box()?.scrollTop || 0;
  own.pages.push(p);
  turn(focus);
}
export const goMeal = (id: string | null) => goTo(mealPage(id));
export const goFood = (id: string | null) => goTo(foodPage(id));
export const newFood = (typed: string) => goTo(foodPage(null, upper(typed.trim().replace(/\s+/g, ' ').slice(0, 40))), '#own-name');

// Back to the page under this one. False when there is none.
function goBack(focus?: string) {
  if (own.pages.length < 2) return false;
  letGo(own.pages.pop()!);
  turn(focus);
  return true;
}
const leave = () => { if (!goBack()) closeSheet('own'); };
function stay() {
  const p = page();
  if (!p || p.kind === 'list' || JSON.stringify(p.d) === p.was) return goBack();
  ask({ title: 'Leave without saving?', body: `What you typed for this ${p.kind} is lost.`, yes: 'Leave', no: 'Keep editing', onYes: leave });
  return true;
}

/* ---- What is wrong ---- Each field says so itself. The API checks them all. */
async function wrong(p: MealPage | FoodPage, field: string, words: string) {
  p.wrong = { field, words };
  await tick();
  const at = document.querySelector<HTMLElement>(`#own [data-field="${field}"]`) || document.querySelector<HTMLElement>('#own .err');
  at?.scrollIntoView({ block: 'center' });
  at?.focus({ preventScroll: true });
}
async function put(p: MealPage | FoodPage, body: unknown, spot = (field: string) => field) {
  p.wrong = null;
  try { await send('PUT', `/v1/kitchen/${p.kind}s/${p.id}`, body); return page() === p; } catch (error) {
    const field = error instanceof Failed ? error.fields[0]?.field : '';
    if (page() === p) wrong(p, field ? spot(field) : 'all', why(error));
    return false;
  }
}

/* ---- A meal ---- */
// Ours to start from. A side that cooks in the pot goes in as a food.
export function copyMeal(m: Meal) {
  const side = sideOf(m.side), foods: Amount[] = m.ingredients.map(i => ({ food: i.food, amount: +i.amount.toFixed(2) }));
  for (const t of side?.in_pot ? side.takes : []) { const had = foods.find(f => f.food === t.food); if (had) had.amount += t.amount * 2; else foods.push({ food: t.food, amount: t.amount * 2 }); }
  open(mealPage(null, { ...draftMeal(null), name: `${m.short_name}, ${shared() ? 'our' : 'my'} way`.slice(0, 50), suits: m.suits[0], foods, side: side && !side.in_pot ? side.id : '', steps: m.steps.join('\n'), minutes: m.minutes, look: m.id }, true));
}
export async function takeFood(p: MealPage, food: string) {
  p.d.foods.push({ food, amount: null });
  await tick();
  const el = document.querySelector<HTMLElement>(`#own [data-field="a${p.d.foods.length - 1}"]`);
  el?.focus({ preventScroll: true });
  el?.scrollIntoView({ block: 'center' });
}
export function dropFood(p: MealPage, i: number) {
  p.d.foods.splice(i, 1);
  p.wrong = null;
  document.querySelector<HTMLElement>('#own [data-field="foods"]')?.focus({ preventScroll: true });
}
// What one share of the pot has, as far as we know.
const inPot = (food?: Food): Per | undefined => food?.spoon?.per ?? food?.per;
export function shareOf(d: MealDraft) {
  const serves = d.serves || 0, known = d.foods.map(f => ({ per: inPot(foodOf(f.food)), amount: f.amount || 0 }));
  if (!(serves > 0) || !d.foods.length || known.some(k => !(k.amount > 0))) return null;
  const sum = (key: 'kcal' | 'protein') => known.reduce((all, { per, amount }) => all + (per ? amount * per.grams * per[key] / 100 : 0), 0) / serves;
  return { kcal: Math.round(sum('kcal') / 10) * 10, protein: Math.round(sum('protein')) };
}
export const unknownFoods = (d: MealDraft) => listWords(d.foods.map(f => foodOf(f.food)).filter(f => f?.unknown).map(f => f!.name));
// Honey in a meal has to be bought by somebody.
export const joinsBasics = (d: MealDraft) => listWords(d.foods.map(f => foodOf(f.food)).filter(f => f?.spoon && !basicOf(f.id)).map(f => f!.name));

export async function addPicture(p: MealPage, input: HTMLInputElement) {
  const file = input.files?.[0];
  if (!file) return;
  p.wrong = null;
  try {
    const picture = await shrink(file);
    if (!own.pages.includes(p)) return; // closed while it was loading
    letGo(p);
    Object.assign(p.d, { picture, url: URL.createObjectURL(picture) });
  } catch { p.wrong = { field: 'picture', words: "That photo couldn't be opened. Try another one." }; }
  input.value = ''; // so the same one can be chosen again
}
export function dropPicture(p: MealPage) {
  letGo(p);
  Object.assign(p.d, { picture: photoOf(p.id) ? null : undefined, url: '' });
}
export async function saveMeal(p: MealPage) {
  if (changing.busy) return;
  const d = $state.snapshot(p.d) as MealDraft, steps = d.steps.split('\n').map(s => s.trim().replace(/^\d+[.)]\s*/, '')).filter(Boolean), low = d.foods.findIndex(f => !((f.amount || 0) > 0));
  const body = { name: d.name, suits: d.suits, serves: Math.round(d.serves || 0), foods: d.foods.map(f => ({ food: f.food, amount: f.amount || 0 })), ...(d.side && { side: d.side }), steps, minutes: Math.round(d.minutes || 0), planned: d.planned, ...(d.look && { look: d.look }) };
  if (!await put(p, body, field => field === 'foods' && low >= 0 ? `a${low}` : field)) return;
  if (p.d.picture !== undefined) {
    try { await send(p.d.picture ? 'PUT' : 'DELETE', `/v1/kitchen/meals/${p.id}/photo`, p.d.picture || undefined); } catch (error) {
      if (page() === p) wrong(p, 'picture', `The meal is saved, but not the change to its photo. ${why(error)}`);
      return;
    }
    if (page() !== p) return;
  }
  const { id, isNew, copied } = p, then = after;
  if (goBack()) return toast(isNew ? 'Meal added' : 'Meal saved');
  closeSheet('own');
  if (isNew && then) return then(id);
  toast(isNew ? 'Saved. It is under All meals' : 'Meal saved');
  if (!copied) return;
  if (wide.current && ui.tab !== 'meals') openTab('meals');
  openBlock({ kind: 'library', id }, 'From all meals');
}
export const removeMeal = (p: MealPage) => ask({
  title: `Delete ${mealOf(p.id)?.name}?`, body: `It leaves the weeks${shared() ? ` of ${forWhom()}` : ''}, and the app picks something else for those days. What was logged stays.`, yes: 'Delete', no: 'Keep it', danger: true,
  async onYes() {
    if (!await change('DELETE', `/v1/kitchen/meals/${p.id}`, undefined, 'Meal deleted')) return;
    if (picked.now?.kind === 'library' && picked.now.id === p.id) { picked.now = null; closeSheet('block'); }
    if (page() === p) leave();
  }
});

/* ---- A food ---- */
export function setCategory(d: FoodDraft, category: string) {
  d.category = category;
  if (category !== 'Proteins') setRaw(d, '');
  if (category === 'Dry Goods & Oils') d.keep = { place: 'cupboard', days: 28 };
}
export function setRaw(d: FoodDraft, raw: string) {
  d.has = [...d.has.filter(id => id !== d.raw && id !== raw), ...(avoidOf(raw) ? [raw] : [])]; // raw meat can be of any kind, so that ticks nothing
  d.raw = raw;
}
export function setCount(d: FoodDraft, count: string) {
  if (!d.grams || d.grams === WEIGHS[d.count]) d.grams = WEIGHS[count] || null;
  d.count = count;
}
// The food it is like also says what to avoid it for.
const inIt = (food: string) => library()!.avoid.filter(a => a.foods.includes(food)).map(a => a.id);
export function setLike(d: FoodDraft, like: string) {
  const was = inIt(d.like), now = inIt(like);
  d.has = [...d.has.filter(id => !was.includes(id) && !now.includes(id)), ...now];
  d.like = like;
}
export async function saveFood(p: FoodPage) {
  if (changing.busy) return;
  const d = $state.snapshot(p.d) as FoodDraft, { kcal, protein, fat, carbs } = d.packet, basic = d.category === 'Basics';
  if (d.values === 'like' && !d.like) return wrong(p, 'like', "Choose the food it is most like, or say you don't know.");
  const blank = Object.entries(d.packet).find(([, n]) => typeof n !== 'number')?.[0];
  if (d.values === 'packet' && blank) return wrong(p, `packet.${blank}`, 'Type all four figures. If the packet leaves one out, choose "I don\'t know".');
  const body = {
    name: d.name, category: d.category, count: d.count, has: d.has, ...(d.raw && { raw: d.raw }), ...(d.values === 'like' && { like: d.like }), ...(d.values === 'packet' && { packet: { kcal, protein, fat, carbs } }),
    ...(d.values !== 'none' && d.count !== 'g' && { grams: d.grams || 0 }), ...(basic ? { every_weeks: d.every } : !d.raw && { keep: d.keep })
  };
  if (!await put(p, body)) return;
  const { id, isNew } = p, under = own.pages.at(-2);
  if (!goBack()) closeSheet('own');
  toast(isNew ? 'Food added' : 'Food saved');
  if (isNew && under?.kind === 'meal') takeFood(under, id);
}
export const removeFood = (p: FoodPage) => ask({
  title: `Delete ${foodOf(p.id)?.name}?`, body: 'It leaves your lists too.', yes: 'Delete', no: 'Keep it', danger: true,
  async onYes() {
    if (!await change('DELETE', `/v1/kitchen/foods/${p.id}`, undefined, 'Food deleted')) return;
    if (keeping.id === p.id) seeFood(null);
    if (page() === p) leave();
  }
});
