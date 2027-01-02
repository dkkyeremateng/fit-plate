// Meals and foods of your own: the list of them, and a page to add or change one.
// The pages lie on top of each other, so a new food goes back to the meal it was for. Saving needs a connection.
import { tick } from 'svelte';
import { Failed, why } from '../core/api';
import { describePlate, estimate, findNames, looker, lookOn, lookUnasked, lookWrong, newLook, newNaming, totals, writeRecipe, type Naming } from '../core/estimates.svelte';
import { avoidOf, everyones, foodOf, library, lookOf, mealOf, ownThings, photoOf, sideOf, visiting, type Amount, type Food, type Keeping, type Meal, type PartId, type Per, type PlatePart, type Size } from '../core/food.svelte';
import { canChangePot, lowerDay } from '../core/cooking.svelte';
import { basicOf } from '../core/market.svelte';
import { canSwap, change, changing, everyLog, fullName, logged, myTimes, numbers, plannedOn, plateFor, saveLog, send, shared, weeksLeft } from '../core/meals.svelte';
import { pictureAt, shrink } from '../core/photos';
import { newID } from '../core/session.svelte';
import { data, niceDay, save, today } from '../core/store.svelte';
import type { Alike, Asked, CheckFood, MealLog, TypedFood, TypedMeal, TypedReady } from '../core/types';
import { ask, closeSheet, nameSheet, onlyOnce, openSheet, openTab, toast, ui } from '../core/ui.svelte';
import { wide } from '../core/wide.svelte';
import { listWords, lower, upper } from '../core/words';
import { keeping, seeFood } from '../market/keeping.svelte';
import { openBlock, picked } from './picked.svelte';

type Typed = number | null | undefined; // what a box for a number holds
export interface MealDraft {
  name: string; suits: Size; serves: Typed; foods: { food: string; amount: Typed }[]; side: string; steps: string; minutes: Typed; planned: boolean; look: string; ahead: number;
  from: string; instead: boolean; // the meal it started from, and if it takes its place
  plate: Record<PartId, { words: string; quarters: number }>; // what is on it, in words
  ready?: ReadyDraft; // they buy it ready, so of the rest only the name, when they have it, `planned` and the picture count
  picture?: Blob | null; url: string; // a new picture, or null to take it away
}
// values: what the label gives figures for. Everything it has in it is in `has`, as for a food.
export interface ReadyDraft { values: 'hundred' | 'one' | 'none'; label: { kcal: Typed; protein: Typed; fat: Typed; carbs: Typed }; size: Typed; has: string[]; lasts: 'weeks' | 'days'; from?: '' | 'label' | 'known' | 'guess' }
export interface FoodDraft {
  name: string; category: string; count: string; raw: string; has: string[]; values: 'like' | 'packet' | 'none'; like: string; packet: { kcal: Typed; protein: Typed; fat: Typed; carbs: Typed }; grams: Typed; keep: Keeping; every: number;
}
// What someone sent, on the page of the person who checks it. Without a request, everyone has it already.
export interface Checking { request?: { id: string; version: number; from: string; asked_on: string }; alike: Alike[]; foods: CheckFood[]; meal?: MealPage } // foods: the new ones in a meal. meal: the page of the meal this food is in
interface Base { id: string; isNew: boolean; was: string; wrong: { field: string; words: string } | null; top: number; check?: Checking }
// brief: only the ingredients, for a meal that is there already. slot: the planned meal it was opened from.
export interface Slot { day: string; time: string }
export type MealPage = Base & { kind: 'meal'; d: MealDraft; copied: boolean; brief: boolean; fold?: 'plate'; slot?: Slot; photo?: PhotoStep; seeing?: '' | 'ask' | 'busy'; notes?: { missing: string[]; unsure: string[] } };
// fold: the row that is open from the start. seeing: the words for the plate are on their way from the picture, or the question before that.
// photo: it starts from a picture, and the recipe isn't there yet. notes: what the recipe that came back says about itself.
export interface PhotoStep { busy: boolean; asking: boolean; naming: Naming }
export type FoodPage = Base & { kind: 'food'; d: FoodDraft };
export type ReasonPage = Base & { kind: 'reason'; d: { reason: string }; about: MealPage | FoodPage };
// start: the ways to add one. pick: the meal to start from. see: the page of one of their own meals.
export type Page = { kind: 'list'; top: number } | { kind: 'start'; top: number } | { kind: 'pick'; top: number } | { kind: 'review'; top: number } | { kind: 'see'; id: string; top: number } | MealPage | FoodPage | ReasonPage;

const own = $state<{ pages: Page[] }>({ pages: [] });
let after: ((id: string) => void) | null = null; // what to do with a new meal
export const page = (): Page | undefined => own.pages.at(-1);
export const forWhom = () => shared() ? `you and ${data.partner?.name}` : 'you';

/* ---- What people choose from ---- */
export const COUNTS: [string, string, one?: string][] = [['one', 'One by one'], ['g', 'By weight, in grams'], ['cup', 'Cups', 'cup'], ['tbsp', 'Tablespoons', 'tablespoon'], ['tsp', 'Teaspoons', 'teaspoon'], ['piece', 'Pieces', 'piece'], ['bunch', 'Bunches', 'bunch'], ['tin', 'Tins', 'tin'], ['packet', 'Packets', 'packet'], ['bottle', 'Bottles', 'bottle'], ['ball', 'Balls', 'ball']];
export const RAW: [string, string][] = [['', 'No, it is smoked, dried, tinned or cooked'], ['fish', 'Raw fish'], ['shellfish', 'Raw shrimps, crab or snails'], ['chicken', 'Raw chicken or other bird'], ['meat', 'Raw meat']];
const WEIGHS: Record<string, number> = { tbsp: 15, tsp: 5 };

/* ---- The pages ---- */
export const PARTS: [PartId, string, string][] = [['starch', 'Starch', 'Fried yam, cut in thick sticks'], ['protein', 'Protein', 'Fried chicken with onions'], ['veg', 'Veg, fruit or sauce', 'Green pepper sauce']];
const plateFrom = (said: PlatePart[] = []) => Object.fromEntries(PARTS.map(([id]) => { const { words = '', quarters = 0 } = said.find(x => x.part === id) || {}; return [id, { words, quarters }]; })) as MealDraft['plate'];
export function draftMeal(id: string | null, old: TypedMeal | undefined = ownThings().meals.find(x => x.meal.id === id)?.typed): MealDraft {
  if (!old) return { name: '', suits: 'main', serves: 2, foods: [], side: '', steps: '', minutes: null, planned: true, look: '', ahead: 0, from: '', instead: false, plate: plateFrom(), url: '' };
  const { name, suits, serves, foods, side = '', steps, minutes, planned, look = '', ahead = 0, from = '', instead = false, plate, ready } = $state.snapshot(old);
  return { ...(ready && { ready: draftReady(ready) }), name, suits, serves, foods, side, steps: steps.join('\n'), minutes, planned, look, ahead, from, instead, plate: plateFrom(plate), url: photoOf(id) };
}
const noLabel = { kcal: null, protein: null, fat: null, carbs: null };
function draftReady(old?: TypedReady): ReadyDraft {
  if (!old) return { values: numbers() ? 'hundred' : 'none', label: noLabel, size: null, has: [], lasts: 'weeks' };
  return { values: !old.values ? 'none' : old.size ? 'hundred' : 'one', label: old.values || noLabel, size: old.size || null, has: old.has, lasts: old.keep.days > 7 ? 'weeks' : 'days' };
}
export function draftFood(id: string | null, name: string, typed: TypedFood | undefined = ownThings().foods.find(x => x.food.id === id)?.typed): FoodDraft {
  const old = $state.snapshot(typed), blank = { kcal: null, protein: null, fat: null, carbs: null };
  if (!old) return { name, category: 'Greens & Veg', count: 'one', raw: '', has: [], values: 'like', like: '', packet: blank, grams: null, keep: { place: 'fridge', days: 7 }, every: 4 };
  return {
    name: old.name, category: old.category, count: old.count, raw: old.raw || '', has: old.has, values: old.like ? 'like' : old.packet ? 'packet' : 'none', like: old.like || '', packet: old.packet || blank,
    grams: old.grams || null, keep: old.keep || { place: 'fridge', days: 7 }, every: basicOf(id!)?.every_weeks || 0
  };
}
export const mealPage = (id: string | null, d = draftMeal(id), copied = false): MealPage => ({ kind: 'meal', id: id || newID(), isNew: !id, d, was: JSON.stringify(d), wrong: null, top: 0, copied, brief: false });
export function foodPage(id: string | null, name = '', d = draftFood(id, name)): FoodPage { return { kind: 'food', id: id || newID(), isNew: !id, d, was: JSON.stringify(d), wrong: null, top: 0 }; }

function titleOf(p: Page) {
  if (p.kind === 'list') return 'Your own meals and foods';
  if (p.kind === 'start') return 'Add a meal';
  if (p.kind === 'pick') return 'Change one of our meals';
  if (p.kind === 'see') return 'Your own meal';
  if (p.kind === 'review') return 'Meals and foods to check';
  if (p.kind === 'reason') return p.about.check!.request ? "Don't add it" : 'Take it out';
  if (p.kind === 'meal' && p.d.ready) return p.isNew ? 'Add something ready' : 'Change your meal';
  if (p.kind === 'meal' && (p.copied || p.brief && !p.isNew)) return 'Change the ingredients';
  return p.check ? `${p.check.request || p.check.meal ? 'Check' : 'Change'} this ${p.kind}` : `${p.isNew ? 'Add a' : 'Change your'} ${p.kind}`;
}
const closeOf = (p: Page) => p.kind === 'list' || p.kind === 'review' ? 'Done' : own.pages.length > 1 ? 'Back' : p.kind === 'see' ? 'Done' : 'Cancel';
const box = () => document.getElementById('own');
export function open(p: Page, then: typeof after = null) {
  if (page()?.kind === 'see') return goTo(p); // from the page of the meal, which is there again after it
  if (p.kind === 'list') seeAnswers();
  own.pages = [p];
  after = then;
  openSheet('own', { title: titleOf(p), close: closeOf(p), pop: true, stay, onClose() { own.pages.forEach(letGo); own.pages = []; after = null; visiting.foods = new Map(); } });
}
// `then` gets the ID of a new meal.
export function openOwn(kind: 'list' | 'meal' | 'food' = 'list', id: string | null = null, then: typeof after = null) {
  open(kind === 'list' ? { kind, top: 0 } : kind === 'food' ? foodPage(id) : id ? mealPage(id) : { kind: 'start', top: 0 }, then);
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
export function goTo(p: Page, focus?: string) {
  page()!.top = box()?.scrollTop || 0;
  own.pages.push(p);
  turn(focus);
}
export const goMeal = (id: string | null) => goTo(id ? mealPage(id) : { kind: 'start', top: 0 });
export const goPick = () => goTo({ kind: 'pick', top: 0 });
export const goSee = (id: string) => goTo({ kind: 'see', id, top: 0 });
export const goBlank = () => goTo(mealPage(null));
export const goPhoto = () => goTo({ ...mealPage(null), photo: { busy: false, asking: false, naming: newNaming() } });
export const goReady = () => { const d = { ...draftMeal(null), suits: 'snack' as Size, planned: false, ready: draftReady() }; goTo({ ...mealPage(null, d), ...(looker() && { photo: { busy: false, asking: false, naming: newNaming() } }) }); };
export const goFood = (id: string | null) => goTo(foodPage(id));
export const newFood = (typed: string) => goTo(foodPage(null, upper(typed.trim().replace(/\s+/g, ' ').slice(0, 40))), '#own-name');

// Back to the page under this one. False when there is none.
export function goBack(focus?: string) {
  if (own.pages.length < 2) return false;
  letGo(own.pages.pop()!);
  turn(focus);
  return true;
}
export const changed = (p: MealPage | FoodPage | ReasonPage) => JSON.stringify(p.d) !== p.was;
const leave = () => { if (!goBack()) closeSheet('own'); };
function stay() {
  const p = page();
  if (!p || !('d' in p) || !changed(p)) return goBack();
  ask({ title: 'Leave without saving?', body: p.kind === 'reason' ? 'What you typed is lost.' : `What you ${p.check ? 'changed in' : 'typed for'} this ${p.kind} is lost.`, yes: 'Leave', no: 'Keep editing', onYes: leave });
  return true;
}

/* ---- What is wrong ---- Each field says so itself. The API checks them all. */
export async function wrong(p: MealPage | FoodPage | ReasonPage, field: string, words: string) {
  if (p.kind === 'meal' && !/^(name|foods|all|a\d+)$/.test(field)) p.brief = false; // it is on the full page
  p.wrong = { field, words };
  await tick();
  const at = document.querySelector<HTMLElement>(`#own [data-field="${field}"]`) || document.querySelector<HTMLElement>('#own .err');
  at?.scrollIntoView({ block: 'center' });
  at?.focus({ preventScroll: true });
}
async function put(p: MealPage | FoodPage, body: unknown, spot = (field: string) => field) {
  p.wrong = null;
  const before = sent();
  try {
    await send('PUT', `/v1/kitchen/${p.kind}s/${p.id}`, body);
    const lost = before.filter(x => !sent().some(y => y.id === x.id)); // it can't be cooked from like this
    takenBack = lost.length ? `Saved. The request for ${listWords(lost.map(x => x.name))} was taken back, because steps or food values are missing now` : '';
    return page() === p;
  } catch (error) {
    const field = error instanceof Failed ? error.fields[0]?.field : '';
    if (page() === p) wrong(p, field ? spot(field) : 'all', why(error));
    return false;
  }
}

/* ---- Adding it for everyone ---- A request, which someone checks. */
let takenBack = '';
const saved = (words: string) => toast(takenBack || words);
const requests = () => [...ownThings().meals.map(x => ({ id: x.meal.id, name: x.meal.name, request: x.request })), ...ownThings().foods.map(x => ({ id: x.food.id, name: x.food.name, request: x.request }))];
const sent = () => requests().filter(x => x.request?.state === 'waiting');
export const requestOf = (id: string) => requests().find(x => x.id === id)?.request;
export const onDay = (day: string) => { const words = niceDay(day); return /^(Today|Yesterday)$/.test(words) ? words.toLowerCase() : `on ${words}`; };
export const REQUEST: Record<Asked['state'], string> = { waiting: 'Waiting to be checked', added: 'Everyone has it', refused: 'Not added for everyone. Tap to see why', removed: 'Taken out again. Tap to see why' };
const answer = (r: Asked) => `${r.state} ${r.answered_on}`;
export const answersToSee = () => requests().some(x => x.request && x.request.state !== 'waiting' && data.choices.seenAnswers[x.id] !== answer(x.request));
function seeAnswers() {
  for (const { id, request } of requests()) if (request && request.state !== 'waiting') data.choices.seenAnswers[id] = answer(request);
  save();
}
// Foods of your own that go along with a meal, because nobody else has them.
export const goesAlong = (id: string) => (ownThings().meals.find(x => x.meal.id === id)?.typed.foods || []).map(f => foodOf(f.food)).filter(f => f?.own && !everyones()?.foods.some(x => x.id === f.id)).map(f => f!.name);
export const askEveryone = (p: MealPage | FoodPage) => changed(p) ? toast('Save your changes first') : change('PUT', `/v1/kitchen/${p.kind}s/${p.id}/request`, undefined, 'Request sent');
export const takeBack = (p: MealPage | FoodPage) => change('DELETE', `/v1/kitchen/${p.kind}s/${p.id}/request`, undefined, 'Request taken back');

/* ---- A meal ---- */
// A meal to start from: ours, or one of their own as they typed it. A side that cooks in the pot goes in as a food.
function copyOf(m: Meal): MealDraft {
  const short = m.short_name.replace(/, (my|our) way( \d+)?$/, ''), taken = new Set(library()!.meals.map(x => x.short_name.toLowerCase()));
  const nameWith = (n: number) => { const end = `, ${shared() ? 'our' : 'my'} way${n > 1 ? ` ${n}` : ''}`; return short.slice(0, 50 - end.length) + end; };
  let n = 1;
  while (taken.has(nameWith(n).toLowerCase())) n++;
  const mine = { name: nameWith(n), from: m.id, instead: false, url: '' };
  if (m.own) return { ...draftMeal(m.id), ...mine };
  const side = sideOf(m.side), foods: Amount[] = m.ingredients.map(i => ({ food: i.food, amount: +i.amount.toFixed(2) })), look = lookOf(m.id);
  for (const t of side?.in_pot ? side.takes : []) { const had = foods.find(f => f.food === t.food); if (had) had.amount += t.amount * 2; else foods.push({ food: t.food, amount: t.amount * 2 }); }
  return { ...draftMeal(null), ...mine, suits: m.suits[0], foods, side: side && !side.in_pot ? side.id : '', steps: m.steps.join('\n'), minutes: m.minutes, look: look === 'plain' ? '' : look, ahead: m.freezes ? 3 : m.ahead ? 2 : 0, planned: !m.only_chosen };
}
// Other ingredients for a meal. One of ours becomes their own, in its place unless they say otherwise.
export function changeFoods(m: Meal, slot?: Slot) {
  open(m.own ? { ...mealPage(m.id), brief: true } : { ...mealPage(null, { ...copyOf(m), instead: true }, true), brief: true, slot });
}
export const startFrom = (m: Meal) => goTo({ ...mealPage(null, copyOf(m)), brief: true });
// Their own meal that the app plans where it would plan this one.
export const insteadOf = (id: string) => ownThings().meals.find(x => x.typed.instead && x.typed.from === id && !x.meal.only_chosen)?.meal;

/* ---- From a picture ---- A draft to check. Nothing is saved before they do that themselves. */
// From something they logged. That gets the recipe with it, and its figures when it has none.
export async function recipeFrom(log: MealLog, url: string) {
  const p: MealPage = { ...mealPage(null, { ...draftMeal(null), name: log.name.slice(0, 50) }), photo: { busy: false, asking: false, naming: newNaming() } };
  open(p, id => {
    const meal = mealOf(id), name = ownThings().meals.find(x => x.meal.id === id)?.typed.name, now = everyLog().find(l => l.id === log.id);
    if (!meal || !name || !now) return saved('Saved. It is under All meals');
    if (canFill(now, meal)) fillFrom(now, meal);
    else if (now.name !== name) saveLog({ ...now, name }); // the name is what they have in common
    saved(`Saved. You see it with this ${now.time_id ? lower(now.time_name) : 'meal'}`);
  });
  const now = page() as MealPage;
  if (await pictureOf(now, url)) cookFrom(now);
}
async function pictureOf(now: MealPage, url: string) {
  try {
    const picture = await pictureAt(url);
    if (page() !== now) return false;
    Object.assign(now.d, { picture, url: URL.createObjectURL(picture) });
    now.was = JSON.stringify(now.d);
    return true;
  } catch { wrong(now, 'picture', "The picture couldn't be read. Add it again."); return false; }
}
// Something they bought and logged, to keep for next time: its name, its picture, and what the label said. Without that, the figures of what they had are for all of it.
export function keepFrom(log: MealLog, url: string) {
  const { label, kcal, protein_g, carbs_g, fat_g } = log, had = { kcal, protein: protein_g, fat: fat_g, carbs: carbs_g }, all = Object.values(had).every(n => typeof n === 'number');
  const figures = !numbers() ? { values: 'none' } : label ? { values: 'hundred', label: { kcal: label.kcal, protein: label.protein_g, fat: label.fat_g, carbs: label.carbs_g }, size: label.size, from: label.from } : all ? { values: 'one', label: had } : {};
  open(mealPage(null, { ...draftMeal(null), name: log.name.slice(0, 50), suits: myTimes().find(t => t.id === log.time_id)?.size || 'snack', planned: false, ready: { ...draftReady(), ...figures } as ReadyDraft }), id => {
    const meal = mealOf(id), now = everyLog().find(l => l.id === log.id);
    if (meal && now) {
      if (canFill(now, meal)) fillFrom(now, meal);
      else if (!now.plate && now.kcal !== null && plateOf(now, meal)?.kcal === now.kcal) saveLog({ ...now, meal_id: id, name: meal.name, estimated: false, label: null }); // they had all of it
      else if (now.name !== meal.name) saveLog({ ...now, name: meal.name });
    }
    saved('Saved. Next time, choose it by its name');
  });
  if (url) pictureOf(page() as MealPage, url);
}
// The recipe of what they typed in: a meal of their own with the same name.
export const recipeOf = (log: MealLog) => log.skipped || log.meal_id ? undefined : ownThings().meals.find(x => x.typed.name.toLowerCase() === log.name.toLowerCase())?.meal;
const plateOf = (log: MealLog, meal: Meal) => plateFor(meal, myTimes().find(t => t.id === log.time_id)?.size);
export const canFill = (log: MealLog, meal: Meal) => numbers() && !meal.unknown && !!plateOf(log, meal) && [log.kcal, log.protein_g, log.carbs_g, log.fat_g].every(n => (n ?? null) === null);
// One portion of it. From then on it is that meal, as if they had chosen it from the list.
export function fillFrom(log: MealLog, meal: Meal) {
  const { side, kcal, protein_g, carbs_g, fat_g } = plateOf(log, meal)!;
  return saveLog({ ...log, meal_id: meal.id, name: fullName(meal, side), kcal, protein_g, carbs_g, fat_g, estimated: false, label: null });
}
// A name for the picture they just added. The recipe waits until they checked it. The label of something ready is read at once when the name is clear.
export async function nameFrom(p: MealPage) {
  const step = p.photo;
  if (!step || !p.d.picture || !lookOn() && !lookUnasked()) return;
  if (lookUnasked()) { step.asking = true; return; }
  if (p.d.name.trim()) return;
  step.naming = newNaming();
  const mine = step.naming, picture = $state.snapshot(p.d.picture) as Blob;
  if (!await findNames(mine, picture) || p.photo?.naming !== mine || p.d.name.trim()) return;
  if (!p.d.ready) callIt(p, mine.names[0]); else if (mine.names.length === 1) callReady(p, mine.names[0]);
}
export function callReady(p: MealPage, name: string) {
  callIt(p, name);
  const r = p.d.ready!;
  if (numbers() && (r.from || Object.values(r.label).every(n => !Number.isFinite(n)))) readLabel(p, true); // what they typed stays
}
export function callIt(p: MealPage, name: string) { p.photo!.naming.given = p.d.name = name; p.wrong = null; }
export async function cookFrom(p: MealPage) {
  if (!p.photo || p.photo.busy) return;
  p.wrong = null;
  if (!p.d.picture) return wrong(p, 'picture', 'Add a picture of the meal first.');
  if (!p.d.name.trim()) return wrong(p, 'name', 'Say what it is first. The name makes the recipe a lot better.');
  if (lookUnasked()) { p.photo.asking = true; return; }
  p.photo.naming.wrong = '';
  p.photo.busy = true;
  try {
    const { missing, unsure, steps, plate, ...draft } = await writeRecipe(p.d.name, $state.snapshot(p.d.picture) as Blob);
    if (!own.pages.includes(p)) return; // closed while it was written
    Object.assign(p.d, { ...draft, steps: steps.join('\n'), plate: plateFrom(plate), planned: false }); // nobody has cooked it yet, so they choose it themselves
    p.notes = { missing, unsure };
    p.photo = undefined;
    p.top = 0;
    if (page() === p) turn();
  } catch (error) {
    if (p.photo) p.photo.busy = false;
    if (page() === p) wrong(p, 'picture', lookWrong(error));
  }
}

/* ---- What is on the plate ---- In words, for meals of their own. */
export const canDescribe = (id: string) => !!photoOf(id) && (lookOn() || lookUnasked());
export function describe(id: string) {
  open({ ...mealPage(id), fold: 'plate' });
  const p = page() as MealPage;
  if (canDescribe(id)) seePlate(p);
  showPart('plate');
}
// Goes to a field without saying that something is wrong with it.
async function showPart(field: string) {
  await tick();
  const at = document.querySelector<HTMLElement>(`#own [data-part="${field}"]`);
  at?.scrollIntoView({ block: 'start' });
  at?.focus({ preventScroll: true });
}
export async function seePlate(p: MealPage) {
  if (p.seeing === 'busy' || !p.d.url) return;
  p.wrong = null;
  if (!p.d.name.trim()) return wrong(p, 'name', 'Say what it is first.');
  if (lookUnasked()) { p.seeing = 'ask'; return; }
  p.seeing = 'busy';
  try {
    const said = await describePlate(p.d.name.slice(0, 50), p.d.picture ? $state.snapshot(p.d.picture) as Blob : await pictureAt(p.d.url));
    if (own.pages.includes(p)) p.d.plate = plateFrom(said);
  } catch (error) { if (page() === p) wrong(p, 'plate', lookWrong(error)); } finally { p.seeing = ''; }
}

// What the label of something ready says, as far as the picture tells.
// quiet: they didn't tap for it, so the page doesn't move.
export async function readLabel(p: MealPage, quiet = false) {
  if (p.seeing === 'busy' || !p.d.url) return;
  p.wrong = null;
  if (!p.d.name.trim()) return wrong(p, 'name', 'Say what it is first.');
  if (lookUnasked()) { p.seeing = 'ask'; return; }
  p.seeing = 'busy';
  try {
    const look = newLook(), { url } = p.d;
    const ok = await estimate(look, p.d.name.slice(0, 50), p.d.picture ? $state.snapshot(p.d.picture) as Blob : await pictureAt(url));
    if (!own.pages.includes(p) || p.d.url !== url) return; // another picture by now
    const one = look.foods?.find(f => f.label), all = totals(look), r = p.d.ready!;
    const not = (words: string) => { if (quiet) p.wrong = { field: 'label', words }; else wrong(p, 'label', words); };
    if (!ok) return not(look.wrong);
    if (one) Object.assign(r, { values: 'hundred', label: { kcal: one.label!.kcal, protein: one.label!.protein_g, fat: one.label!.fat_g, carbs: one.label!.carbs_g }, size: one.grams, from: one.label!.from });
    else if (all) Object.assign(r, { values: 'one', label: all, size: null, from: 'guess' });
    else not("The picture doesn't tell what is in it. Type it from the label, or take a picture of the side with the figures.");
  } catch { if (page() === p) wrong(p, 'label', "The picture couldn't be read. Add it again."); } finally { p.seeing = ''; }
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
    if (p.d.ready) p.d.ready.from = '';
    if (p.photo) {
      if (p.photo.naming.given && p.d.name === p.photo.naming.given) p.d.name = ''; // that was the name of the picture before this one
      p.photo.naming = newNaming();
      nameFrom(p);
    }
  } catch { p.wrong = { field: 'picture', words: "That photo couldn't be opened. Try another one." }; }
  input.value = ''; // so the same one can be chosen again
}
export function dropPicture(p: MealPage) {
  letGo(p);
  Object.assign(p.d, { picture: photoOf(p.id) ? null : undefined, url: '' });
  if (p.d.ready) p.d.ready.from = '';
}
export function mealBody(p: MealPage) {
  if (p.d.ready) return readyBody($state.snapshot(p.d) as MealDraft);
  const d = $state.snapshot(p.d) as MealDraft, steps = d.steps.split('\n').map(s => s.trim().replace(/^\d+[.)]\s*/, '')).filter(Boolean);
  const plate: PlatePart[] = PARTS.map(([part]) => ({ part, words: d.plate[part].words.trim(), ...(d.plate[part].quarters && { quarters: d.plate[part].quarters }) })).filter(x => x.words);
  return { name: d.name, suits: d.suits, serves: Math.round(d.serves || 0), foods: d.foods.map(f => ({ food: f.food, amount: f.amount || 0 })), ...(d.side && { side: d.side }), steps, minutes: Math.round(d.minutes || 0), planned: d.planned, ...(d.look && { look: d.look }), ...(d.ahead && d.suits === 'main' && { ahead: d.ahead }), ...(d.from && { from: d.from, ...(d.instead && { instead: true }) }), plate };
}
function readyBody({ name, suits, planned, ready }: MealDraft) {
  const { values, label, size, has, lasts } = ready!;
  return { name, suits, serves: 0, foods: [], steps: [], minutes: 0, planned, ready: {
    ...(values !== 'none' && { values: label }), ...(values === 'hundred' && { size: size || 0 }), has, keep: lasts === 'weeks' ? { place: 'cupboard', days: 28 } : { place: 'fridge', days: 3 }
  } };
}
// What is missing of the label. The API checks the rest.
function unlabelled({ values, label, size }: ReadyDraft): [string, string] | undefined {
  if (values === 'none') return;
  const blank = Object.entries(label).find(([, n]) => !Number.isFinite(n))?.[0];
  if (blank) return [`ready.values.${blank}`, `Type all four figures. If the label leaves one out, choose "I don't know".`];
  if (values === 'hundred' && !((size || 0) > 0)) return ['ready.size', 'Say how much is in one. It is on the label too, like 330 ml.'];
}
// What one of it has.
export function inOne({ values, label, size }: ReadyDraft) {
  const by = values === 'one' ? 1 : (size || 0) / 100;
  if (values === 'none' || !(by > 0) || Object.values(label).some(n => !Number.isFinite(n))) return null;
  return { kcal: Math.round(label.kcal! * by / 10) * 10, protein: Math.round(label.protein! * by), fat: Math.round(label.fat! * by), carbs: Math.round(label.carbs! * by) };
}
// An amount that is missing is said next to its food.
export function mealSpot(p: MealPage, field: string) { const low = p.d.foods.findIndex(f => !((f.amount || 0) > 0)); return field === 'foods' && low >= 0 ? `a${low}` : field; }
export async function saveMeal(p: MealPage) {
  if (changing.busy) return;
  const blank = p.d.ready && unlabelled(p.d.ready);
  if (blank) return wrong(p, ...blank);
  if (!await put(p, mealBody(p), field => mealSpot(p, field))) return;
  if (p.d.picture !== undefined) {
    try { await send(p.d.picture ? 'PUT' : 'DELETE', `/v1/kitchen/meals/${p.id}/photo`, p.d.picture || undefined); } catch (error) {
      if (page() === p) wrong(p, 'picture', `The meal is saved, but not the change to its photo. ${why(error)}`);
      return;
    }
    if (page() !== p) return;
  }
  const { id, isNew, copied, slot } = p, then = after, took = p.d.instead && (isNew || !(JSON.parse(p.was) as MealDraft).instead);
  // Next to the old one: it still goes on the day it was opened from.
  const placed = !(slot && !p.d.instead && fits(slot)) || await change('PUT', `/v1/meals/plan/${slot.day}/${slot.time}`, { meal_id: id, ...(canChangePot(slot.day, slot.time) && { whole_pot: true }) });
  own.pages = own.pages.filter(x => x.kind !== 'start' && x.kind !== 'pick');
  const words = !placed ? `Saved, but it isn't on ${lowerDay(slot!.day)} yet` : took ? placeWords(id, p.d.from) : isNew ? 'Meal added' : 'Meal saved';
  // A new one shows its own page, to log it or to put it in the week.
  if (isNew && !then && !slot && !copied) {
    letGo(p);
    own.pages[own.pages.length - 1] = { kind: 'see', id, top: 0 };
    await turn();
    onlyOnce();
    return saved(words);
  }
  if (goBack()) return saved(words);
  closeSheet('own');
  if (isNew && then) return then(id);
  saved(took || !isNew || slot && fits(slot) ? words : 'Saved. It is under All meals');
  if (isNew && placed) askPot(p);
  if (!copied || slot) return;
  if (wide.current && ui.tab !== 'meals') openTab('meals');
  openBlock({ kind: 'library', id }, 'From all meals');
}
// They changed the meal, and there is a pot of the old one now. Only they know if this is what they really cooked.
function askPot(p: MealPage) {
  const { from } = p.d, pot = from && (data.meals?.pots || []).find(x => x.meal_id === from && x.cook_on <= today() && x.uses.some(u => fits({ day: u.date, time: u.time_id })));
  if (!pot) return;
  const old = mealOf(from)!.short_name;
  ask({
    title: 'Did you cook it this way?', body: `Your days still have ${old} from the pot ${pot.cook_on === today() ? 'of today' : `you cooked ${onDay(pot.cook_on)}`}. If you made ${mealOf(p.id)?.short_name || 'your version'} instead, those days change to it.`, yes: 'Yes, I did', no: `No, it is ${old}`, closes: true,
    onYes: () => change('PUT', `/v1/kitchen/meals/${p.id}`, { ...mealBody(p), in_pot: true }, 'Those days have your version now')
  });
}
const fits = (slot: Slot) => canSwap(slot.day) && !logged(slot.day, slot.time);
// What became of the days that had the old one.
function placeWords(id: string, from: string) {
  const old = mealOf(from)?.short_name, stays = weeksLeft().some(day => plannedOn(day).some(m => m.meal_id === from)), size = data.meals?.sizes[id];
  if (!stays) return `Saved. It takes the place of ${old}`;
  if (size?.misfit?.why === 'avoided' || size?.misfit?.why === 'meat') return `Saved. You don't eat something in it, so your days keep ${old}`;
  return size?.suits_partner === false ? `Saved. Where it doesn't suit ${data.partner?.name}, ${old} stays` : 'Saved. What you ate or cooked already stays';
}
export const removeMeal = (p: MealPage) => ask({
  title: `Delete ${mealOf(p.id)?.name}?`, body: `It leaves the weeks${shared() ? ` of ${forWhom()}` : ''}, and the app ${p.d.instead && mealOf(p.d.from) ? `goes back to ${mealOf(p.d.from)!.short_name}` : 'picks something else for those days'}. What was logged stays.`, yes: 'Delete', no: 'Keep it', danger: true,
  async onYes() {
    if (!await change('DELETE', `/v1/kitchen/meals/${p.id}`, undefined, 'Meal deleted')) return;
    if (picked.now?.kind === 'library' && picked.now.id === p.id) { picked.now = null; closeSheet('block'); }
    own.pages = own.pages.filter(x => x.kind !== 'see' || x.id !== p.id);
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
// What was typed, or nothing when something is missing. The page says what.
export function foodBody(p: FoodPage) {
  const d = $state.snapshot(p.d) as FoodDraft, { kcal, protein, fat, carbs } = d.packet;
  if (d.values === 'like' && !d.like) return void wrong(p, 'like', "Choose the food it is most like, or say you don't know.");
  const blank = Object.entries(d.packet).find(([, n]) => !Number.isFinite(n))?.[0];
  if (d.values === 'packet' && blank) return void wrong(p, `packet.${blank}`, 'Type all four figures. If the packet leaves one out, choose "I don\'t know".');
  return {
    name: d.name, category: d.category, count: d.count, has: d.has, ...(d.raw && { raw: d.raw }), ...(d.values === 'like' && { like: d.like }), ...(d.values === 'packet' && { packet: { kcal, protein, fat, carbs } }),
    ...(d.values !== 'none' && d.count !== 'g' && { grams: d.grams || 0 }), ...(d.category !== 'Basics' && !d.raw && { keep: d.keep })
  } as TypedFood;
}
export async function saveFood(p: FoodPage) {
  if (changing.busy) return;
  const body = foodBody(p);
  if (!body || !await put(p, body.category === 'Basics' ? { ...body, every_weeks: p.d.every } : body)) return;
  const { id, isNew } = p, under = own.pages.at(-2);
  if (!goBack()) closeSheet('own');
  saved(isNew ? 'Food added' : 'Food saved');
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
