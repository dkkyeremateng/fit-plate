// The market list: what the planned meals need. The API works it out, this puts what you just did on top and into words.
import { why } from './api';
import { amountOf, foodOf, fraction, mealOf, type Food, type Keeping, type Place } from './food.svelte';
import { newID } from './session.svelte';
import { addDays, data, dayWords, save, sub, today, weekOf } from './store.svelte';
import { market, marketBusy, syncSoon } from './sync.svelte';
import { toast, toTop } from './ui.svelte';
import { listWords, plural } from './words';
import type { AtHome, MarketList, MarketRow } from './types';

export type ListID = MarketList['id'];
// In the order you would walk: [category, title, colour, short name].
export const STALLS = [['Greens & Veg', 'Fruit, greens and veg', 'sa', 'Veg'], ['Proteins', 'Proteins', 'sb', 'Proteins'], ['Starches', 'Starches', 'sc', 'Starches'], ['Dry Goods & Oils', 'Dry goods and oils', 'sd', 'Dry goods'], ['Basics', 'Kitchen basics', 'se', 'Basics']] as const;
export const CHOICES: [ListID, string][] = [['week', 'This week'], ['next', 'Next week']];
export const SHOPS: [ListID, string, string][] = [
  ['week', 'Every week', 'This week and next week each have a list.'],
  ['two', 'Every 2 weeks', 'The app plans your meals for two weeks. Buy what keeps once, and the fresh things each week.'],
  ['month', 'Every month', 'The app plans your meals for four weeks. Buy what keeps once, and the fresh things each week.']
];
export const BIG = { two: { days: 14, weeks: 'two weeks', times: 'twice', name: 'two-week' }, month: { days: 28, weeks: 'four weeks', times: 'four times', name: 'monthly' } } as const;
type BigID = keyof typeof BIG;
export const isBig = (id: string): id is BigID => id in BIG;
// How often this kitchen shops. A list kept from before there was a choice doesn't say.
export const shopsFor = (): ListID => data.market?.shop_for || 'week';
export const shopFor = (): ListID => isBig(shopsFor()) ? shopsFor() : data.choices.shopFor === 'next' ? 'next' : 'week';
export function shop(id: ListID) { data.choices.shopFor = id; save(); toTop(); }

/* ---- The lists, with what the API hasn't got yet on top ---- */
export interface Shown { key: string; id: string; name: string; category: string; row: MarketRow; food?: Food; bought: number; done: boolean }
export interface Shopping { id: ListID; ticks: string; from: string; to: string; started: string | null; ranOut: string | null; rows: Shown[]; covered: string[]; by: BigID[]; short: BigID | null; atHome: string[] }
const tickOf = (list: string, id: string) => data.marketTicks[`${list}/${id}`];
const lists = $derived.by((): Shopping[] => {
  const all = data.market?.lists || [], monday = weekOf(today())[0], coming = addDays(monday, 7);
  // Foods just ticked in a bigger shop. The other lists leave them out from then on.
  const big = (Object.keys(BIG) as BigID[]).map(id => {
    const list = all.find(l => l.id === id), ticked = Object.entries(data.marketTicks).filter(([key, t]) => key.startsWith(`${id}/`) && t.bought > 0);
    const started = list?.started_on || ticked.map(([, t]) => t.on).sort()[0] || null;
    return { id, started, foods: new Set(ticked.map(([key]) => key.slice(id.length + 1)).filter(foodOf)) };
  });
  return all.flatMap(l => {
    // After a Sunday without a connection, what was next week's list is this week's.
    const id = isBig(l.id) ? l.id : l.tick_list === monday ? 'week' : l.tick_list === coming ? 'next' : null;
    if (!id) return [];
    const extras = Object.entries(data.marketExtras), added = extras.flatMap(([key, x]): MarketRow[] => !x || l.rows.some(r => r.id === key) ? [] : x.list === l.tick_list ? [{ ...x, id: key, amount: 1 }] : isBig(id) && x.list === monday ? [{ ...x, id: key, amount: 1, weekly: true }] : []);
    const covered = new Set(l.covered), by = new Set(l.covered_by as BigID[]), rows: Shown[] = [];
    for (const row of [...l.rows.filter(r => data.marketExtras[r.id] !== null), ...added]) {
      const food = foodOf(row.id), bought = tickOf(row.list, row.id)?.bought ?? row.bought ?? 0;
      if (!food && !row.name) continue; // a food this phone hasn't heard of yet
      const other = food && big.find(b => b.id !== row.list && b.foods.has(row.id) && (id !== 'next' || addDays(b.started!, BIG[b.id].days) > coming));
      if (other && !(isBig(row.list) && bought > 0)) { covered.add(row.id); by.add(other.id); continue; }
      rows.push({ key: `${row.list}/${row.id}@${row.before || 0}`, id: row.id, name: food?.name || row.name!, category: food?.category || row.category!, row, food, bought, done: bought >= (row.enough ?? row.amount) });
    }
    const start = big.find(b => b.id === id)?.started || null;
    return [{ id, ticks: l.tick_list, from: id === 'week' && l.from < today() ? today() : start || l.from, to: isBig(id) && start ? addDays(start, BIG[id].days - 1) : l.to, started: start, ranOut: start ? null : l.ran_out_on, rows, covered: [...covered], by: [...by], short: l.short as BigID | null, atHome: l.at_home || [] }];
  });
});
export const shopping = (id = shopFor()) => lists.find(l => l.id === id);
export const isBought = (id: string) => lists.some(l => l.rows.some(r => r.id === id && r.bought > 0));
export const leftToBuy = () => shopping()?.rows.filter(r => !r.done).length ?? 0;

/* ---- Ticking ---- A ticked thing stays where it is for a moment, so a wrong tap is easy to take back and nothing moves under your finger. */
const STAY = 2200, staying = $state<{ keys: Record<string, boolean> }>({ keys: {} });
let leaving: any;
export const stays = (r: Shown) => !!staying.keys[r.key];
export function tick(r: Shown) {
  setTicks([[r, r.done ? r.row.before || 0 : r.row.amount]]);
  if (r.done) delete staying.keys[r.key]; else staying.keys[r.key] = true;
  clearTimeout(leaving);
  leaving = setTimeout(() => {
    // Someone moving around with a keyboard goes on to the next thing to buy.
    const row = document.activeElement?.closest('.stall .shop-row[aria-pressed="true"]');
    if (row) [...document.querySelectorAll<HTMLElement>('.stall .shop-row[aria-pressed="false"]')].find(el => row.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)?.focus({ preventScroll: true });
    staying.keys = {};
  }, STAY);
}
function setTicks(ticks: [{ id: string; row: { list: string } }, number][]) {
  for (const [{ id, row }, bought] of ticks) data.marketTicks[`${row.list}/${id}`] = { bought, on: today() };
  save();
  syncSoon(800);
}
export const untickWeekly = () => { setTicks(shopping()!.rows.filter(r => r.row.weekly && r.bought).map(r => [r, 0])); staying.keys = {}; toast('Ready for a new week'); };
export function untickAll() {
  const list = shopping()!, had = list.rows.filter(r => r.bought);
  for (const r of had) if (!r.food) data.marketExtras[r.id] = null;
  setTicks([...had.filter(r => r.food).map((r): [Shown, number] => [r, 0]), ...(list.by.some(b => b === list.id) ? list.covered.map((id): [{ id: string; row: { list: string } }, number] => [{ id, row: { list: list.ticks } }, 0]) : [])]);
  staying.keys = {};
  toast('Basket emptied');
}
export function addThing(typed: string, category: string) {
  const name = typed.trim().replace(/\s+/g, ' ');
  if (!name) return false;
  data.marketExtras[newID()] = { list: shopping()!.ticks, name, category };
  save();
  syncSoon(400);
  toast(`Added ${name}`);
  return true;
}
export function dropThing(r: Shown) {
  data.marketExtras[r.id] = null;
  delete data.marketTicks[`${r.row.list}/${r.id}`];
  save();
  syncSoon(400);
  toast(`${r.name} is off the list`);
}
export const look = () => { if (sub.online && !sub.signedOut && !marketBusy()) market('GET').catch(() => {}); }; // the next one tries again

/* ---- In words ---- */
export const weekday = (day: string) => dayWords(day, { weekday: 'long' });
export const longDay = (day: string) => dayWords(day, { day: 'numeric', month: 'long' });
export const shortDay = (day: string) => dayWords(day, { weekday: 'short', day: 'numeric', month: 'short' });
const measured = (food: Food) => ['g', 'tsp', 'tbsp'].includes(food.unit?.[0] || '');
const more = (r: Shown) => !r.done && r.bought > (r.row.before || 0);
const toGet = (r: Shown) => r.row.amount - (more(r) ? r.bought : r.row.before || 0);
export const amountWords = (r: Shown) => r.food ? amountOf(r.id, toGet(r)) + (more(r) ? ' more' : '') : '';
// The same in the way it is sold: oil by the bottle, dry food by weight, and never a pile of tablespoons.
const weighs = (n: number, unit: string) => n >= 1000 ? `${Math.ceil(n / 100) / 10} ${unit === 'g' ? 'kg' : n > 1000 ? 'litres' : 'litre'}` : `${Math.ceil(n / 10) * 10} ${unit}`;
const PACKS: Record<string, [name: string, sizes: number[]]> = { ml: ['bottle', [250, 500, 1000, 2000, 5000]], groundnut_paste: ['jar', [250, 500, 1000]] };
export function buyWords(r: Shown, list: ListID): string {
  const { food, row } = r, amount = amountWords(r), n = toGet(r);
  if (!food || n < 0.125) return amount;
  const whole = /^(cup,|cup of|slice)/.test(food.unit?.[0] || '') ? `Enough for ${amount}` : amount; // sold whole, counted as it is cut
  if (isBig(list) && row.weekly) return more(r) || !row.total || row.total <= n ? whole : `${whole}${/^[\d¼½¾]+$/.test(whole) ? ' now' : ''}, ${measured(food) ? amountOf(r.id, row.total) : fraction(row.total)} in all`;
  if (!food.bulk || onTrip(r)) return whole;
  const need = Math.round(food.bulk.size * n), about = `bout ${weighs(need, food.bulk.unit)}${more(r) ? ' more' : ''}`, pack = PACKS[food.bulk.unit] || PACKS[r.id];
  if (pack && isBig(list) && !more(r)) {
    const size = pack[1].find(x => x >= need) || pack[1].at(-1)!, count = Math.ceil(need / size);
    return `${plural(count, pack[0])} of ${weighs(size, food.bulk.unit)}. You need a${about}`;
  }
  return `A${about}${!more(r) && food.unit?.[0].startsWith('cup') ? `, or ${amount.replace(/ dry$/, '')}` : ''}`;
}
// Most of what keeps goes in the cupboard. That is said once above them, not on each.
export const inCupboard = (r: Shown) => isBig(r.row.list) && !r.row.weekly && !r.row.for?.length && r.row.keep?.place === 'cupboard' && !r.row.keep.own && !r.food?.dry;
const COLD = 2; // days raw fish and meat keep in the fridge at most
const onTrip = (r: Shown) => !!r.food?.raw && r.row.keep?.place !== 'freezer';
export function hintOf(r: Shown): string {
  const { food, row } = r, keep = row.keep;
  if (!food || !keep) return '';
  const have = row.home && !r.done ? `You have ${homeWords(food, row.home)}` : '', rest = keepHint(r);
  return have && rest ? `${have}. ${rest}` : have || rest;
}
function keepHint(r: Shown): string {
  const food = r.food!, { row } = r, keep = row.keep!;
  const meals = (row.for || []).map(id => mealOf(id)?.short_name).filter(name => !!name) as string[];
  if (meals.length) return `For ${meals.length > 1 ? plural(meals.length, 'meal') : meals[0]}`;
  const own = keep.own ? ' (your choice)' : '';
  if (inCupboard(r)) return '';
  if (isBig(row.list)) return (keep.place === 'freezer' ? 'Freeze in weekly packs' : keep.place === 'fridge' ? 'Keep in the fridge' : food.dry ? 'Keep somewhere dry' : 'Keeps in the cupboard') + own;
  if (food.raw) {
    const count = (n: number) => food.unit?.[0] === 'g' ? amountOf(r.id, n) : fraction(n), by = row.cook_by ? `ook by ${weekday(row.cook_by)}` : '';
    if (onTrip(r)) return row.weekly ? `Buy ${row.buy_on ? `on ${weekday(row.buy_on)}` : 'now'}${by && `, c${by}`}` : by && `C${by}`;
    if (more(r)) return `Freeze what you won't cook in ${COLD} days`;
    return row.keep_out === undefined ? by && `C${by}` : row.keep_out ? `Keep ${count(row.keep_out)} out, freeze ${count(row.amount - row.keep_out)}` : 'Freeze all of it';
  }
  const soon = 'Use in the first few days';
  if (keep.days < 7) return own ? soon + own : data.market!.has_freezer ? 'Use first, or freeze' : soon;
  return own && { cupboard: 'Keep in the cupboard', fridge: 'Keep in the fridge', freezer: 'Keep in the freezer' }[keep.place] + own;
}
const rawWords = (rows: Shown[]) => ['fish', 'shellfish', 'chicken', 'meat'].filter(word => rows.some(r => r.food?.raw === word));
const isRaw = (r: Shown) => !!r.food?.raw && !isBig(r.row.list);
// The rows of one stall, in groups. A bigger list says what is bought once and what every week. On a weekly list raw fish
// and meat come first, by the day to buy them. `all` are the rows that say what is there, `rows` the ones still shown.
export function groupsOf(list: ListID, all: Shown[], rows: Shown[]): [title: string, rows: Shown[]][] {
  const full = (groups: [string, Shown[]][]) => groups.filter(g => g[1].length);
  if (isBig(list)) return full([[`For ${BIG[list].weeks}`, rows.filter(r => !r.row.weekly)], [`Buy every week, ${BIG[list].times} in all`, rows.filter(r => r.row.weekly)]]);
  const raw = all.filter(isRaw);
  if (!raw.length) return [['', rows]];
  const frozen = raw.filter(r => !onTrip(r)), trips = raw.filter(onTrip), days = [...new Set(trips.map(r => r.row.buy_on || ''))].sort();
  return full([
    ...(frozen.length ? [[`Raw ${listWords(rawWords(frozen))}${trips.length ? ' to freeze' : ''}`, rows.filter(r => frozen.includes(r))] as [string, Shown[]]] : []),
    ...days.map((day): [string, Shown[]] => { const these = trips.filter(r => (r.row.buy_on || '') === day); return [`Raw ${listWords(rawWords(these))}${day ? ` to buy on ${weekday(day)}` : days.length > 1 ? ' to buy now' : ''}`, rows.filter(r => these.includes(r))]; }),
    ['Other proteins', rows.filter(r => !isRaw(r))]
  ]);
}
// How to store the raw fish and meat of a weekly list.
export function storeWords(all: Shown[]) {
  const raw = all.filter(isRaw);
  if (!raw.length) return '';
  const trips = raw.filter(onTrip), frozen = raw.filter(r => !onTrip(r)), first = trips.length ? trips : frozen, words = rawWords(first);
  const lasts = [...new Set(trips.length ? trips.map(r => r.row.keep!.days) : [COLD])].sort(), rest = trips.length ? `the rest of the ${listWords(rawWords(frozen))}` : 'the rest';
  const days = trips.length ? new Set(trips.map(r => r.row.buy_on)).size : 1;
  return `Raw ${listWords(words)} ${words.length > 1 ? 'keep' : 'keeps'} for ${lasts.join(' or ')} ${lasts.at(-1) === 1 ? 'day' : 'days'} in the fridge${days > 1 ? ', so buy each part on its day' : ''}.${frozen.length ? ` Freeze ${rest} the day you buy it, and move it to the fridge the night before you cook it.` : ''}`;
}

/* ---- Changes that need a connection ---- */
export const changing = $state({ busy: false });
export async function change(method: string, path: string, body?: unknown, words = '') {
  if (changing.busy) return false;
  changing.busy = true;
  try {
    await market(method, path, body);
    if (words) toast(words);
    return true;
  } catch (error) { toast(why(error)); return false; } finally { changing.busy = false; }
}

/* ---- How long food lasts ---- Our guess, until someone says how it goes in their own kitchen. */
export const PLACES: Record<Place, string> = { cupboard: 'Cupboard', fridge: 'Fridge', freezer: 'Freezer' };
export const LASTS: Record<number, string> = { 1: '1 day', 2: '2 days', 3: 'A few days', 7: '1 week', 14: '2 weeks', 28: 'A month or more' };
export const usualKeep = (food: Food): Keeping => food.freezes && data.market?.has_freezer ? { place: 'freezer', days: 28 } : food.keep;
export const placesFor = (food: Food) => (['cupboard', 'fridge', 'freezer'] as Place[]).filter(p => p === 'cupboard' ? !food.raw && !food.chilled : p === 'fridge' || !!data.market?.has_freezer);
export const daysFor = (food: Food, place: Place) => place === 'freezer' ? [7, 14, 28] : food.raw ? [1, COLD] : [3, 7, 14, 28];
// Chosen, and not saved yet. It shows at once, and only the last choice for a food goes to the API.
const wanted = $state<Record<string, Keeping>>({});
export function chosenKeep(food: Food): Keeping & { own: boolean; waits: boolean } {
  const mine = data.market?.keeps.find(k => k.food_id === food.id);
  if (wanted[food.id]) return { ...wanted[food.id], own: true, waits: !!mine?.waits };
  return { ...(mine?.keep || usualKeep(food)), own: !!mine?.keep, waits: !!mine?.waits };
}
export const keepWords = ({ place, days }: Keeping) => `${PLACES[place]}, ${LASTS[days].toLowerCase()}`;
export async function setKeep(food: Food, keep: Keeping) {
  const { id } = food, first = !wanted[id];
  wanted[id] = keep;
  if (!first) return;
  for (let sent: Keeping | null = null, ok = true; ok && sent !== wanted[id];) {
    while (changing.busy) await new Promise(done => setTimeout(done, 50)); // another food is being saved
    sent = wanted[id];
    ok = await change('PUT', `/keeps/${id}`, sent);
  }
  delete wanted[id];
}
export function setPlace(food: Food, place: Place) {
  const now = chosenKeep(food), usual = usualKeep(food), all = daysFor(food, place);
  return setKeep(food, { place, days: place === usual.place ? usual.days : place === 'freezer' ? 28 : all.includes(now.days) ? now.days : all.includes(7) ? 7 : all.at(-1)! });
}

/* ---- What they have at home ---- The planned meals use it first. A packet is just there or not. */
const atHome = $state<Record<string, Stock>>({});
type Stock = { amount: number } | { enough_for: ListID };
export const isPack = (food: Food) => !!food.spoon || !!homeSaved(food.id)?.pack || (!!food.own || !!food.shared) && !!basicOf(food.id);
const homeSaved = (id: string): AtHome | undefined => data.market?.home?.find(h => h.food_id === id);
export const homeOf = homeSaved;
// The ways to say how much: the food's own unit, and by weight where someone would know that. `size` is how many of its unit are in one.
export function measuresOf(food: Food): { name: string; size: number }[] {
  const unit = food.unit?.[1] || '', { bulk } = food;
  if (unit === 'g') return [{ name: 'g', size: 1 }, { name: 'kg', size: 1000 }];
  if (unit === 'tsp') return bulk?.unit === 'ml' ? [{ name: 'litres', size: 1000 / bulk.size }, { name: 'tbsp', size: 3 }] : [{ name: 'tbsp', size: 3 }];
  return [{ name: unit, size: 1 }, ...(bulk?.unit === 'g' ? [bulk.size >= 50 ? { name: 'kg', size: 1000 / bulk.size } : { name: 'g', size: 1 / bulk.size }] : [])];
}
export function homeWords(food: Food, n: number) {
  const ml = food.unit?.[0] === 'tsp' && food.bulk?.unit === 'ml' ? n * food.bulk.size : 0;
  return ml >= 1000 ? `${+(ml / 1000).toFixed(2)} ${ml > 1000 ? 'litres' : 'litre'}` : ml >= 100 ? `${Math.round(ml / 10) * 10} ml` : amountOf(food.id, n);
}
// Raw fish and meat in the fridge are only good for two days, so nobody has enough for a whole list.
export const enough = (food: Food) => !food.raw || !!data.market?.has_freezer;
// Several can be tapped one after the other. They go one by one, and only the last choice for each food.
export async function setHome(food: Food, stock: Stock) {
  const { id } = food, first = !atHome[id];
  atHome[id] = stock;
  if (!first) return;
  const ticked = Object.entries(data.marketTicks).filter(([key]) => key.endsWith(`/${id}`));
  for (const [key] of ticked) delete data.marketTicks[key]; // what was ticked is part of it
  let ok = true;
  for (let sent: Stock | null = null; ok && sent !== atHome[id];) {
    while (changing.busy) await new Promise(done => setTimeout(done, 50));
    sent = atHome[id];
    ok = await change('PUT', `/home/${id}`, sent);
  }
  delete atHome[id];
  if (ok || !ticked.length) return;
  for (const [key, was] of ticked) data.marketTicks[key] ??= was; // it didn't get there, so they still have what they ticked
  save();
}

/* ---- Kitchen basics ---- Things for the whole house. A pack lasts for weeks, so no meal works out how much. */
export const HOW_OFTEN: [number, string][] = [[0, "We don't buy it"], [1, 'Every week'], [2, 'Every 2 weeks'], [4, 'Every month'], [8, 'Every 2 months'], [12, 'Every 3 months']];
export const basicOf = (id: string) => data.market?.basics.find(b => b.food_id === id);
// The choices for one. Null leaves it to the meals. What a recipe counts, like a tin of milk, comes with the meal anyway.
export const oftenFor = (food: Food): [number | null, string][] => {
  const words = 'When a meal needs it', [, ...weeks] = HOW_OFTEN;
  return !food.spoon ? [[0, words], ...weeks] : !data.market?.never ? HOW_OFTEN : [[null, words], ...HOW_OFTEN];
};
export function oftenOf(food: Food): number | null {
  const basic = basicOf(food.id), { never } = data.market!;
  return basic?.by_meal || !basic && never && food.spoon && !never.includes(food.id) ? null : basic?.every_weeks || 0;
}
// Where it is now, on the lists as this phone has them.
export function basicWords(food: Food) {
  const basic = basicOf(food.id), on = (id: ListID) => !!lists.find(l => l.id === id)?.rows.some(r => r.id === food.id);
  if (!basic) return food.spoon ? '' : on('week') ? "On this week's list" : on('next') ? "On next week's list" : ''; // counted from the recipes
  if (basic.ticked) return 'Ticked on your list';
  if (basic.next_on && basic.next_on >= addDays(today(), 7)) return `Next on ${shortDay(basic.next_on)}`;
  return on('week') || !basic.by_meal ? "On this week's list" : on('next') ? "On next week's list" : '';
}
// For sugar and salt someone buys regularly: what a pack comes to for each person, and whether that is over the guideline.
export function eachDay(food: Food) {
  const basic = basicOf(food.id), every = basic?.every_weeks;
  if (!every || basic.by_meal || !food.limit) return null;
  const people = data.market!.shared ? 2 : 1, exact = food.limit.pack_g / every / 7 / people, each = exact < 10 ? Math.round(exact * 10) / 10 : Math.round(exact);
  return { each, most: food.limit.day_g, over: each > food.limit.day_g, people };
}
