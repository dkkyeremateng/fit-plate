// How often you cook, and the pots that feed more than one day. The API plans them, this only shows them.
import type { Meal } from './food.svelte';
import { change as changeMarket } from './market.svelte';
import { change, dayName, leftWords, planned, send, shared } from './meals.svelte';
import { addDays, data, today } from './store.svelte';
import type { Pot, Use } from './types';
import { ask } from './ui.svelte';
import { plural } from './words';

export const WEEKLY = 7;
// An answer kept from before there was a choice has none of this.
export const cooking = () => data.meals?.kitchen.cooking || { every: 1, from: null, next: null, has_freezer: false };
export const RHYTHMS: [number, string, string][] = [
  [1, 'Every day', 'Each meal is cooked for that day.'],
  [2, 'Every 2 days', 'You eat from a pot on the day you cook and the next day.'],
  [3, 'Every 3 days', 'You eat from a pot on the day you cook and the next two days.'],
  [WEEKLY, 'Once a week', 'You eat from them for three days, and freeze the rest.']
];
export const rhythmName = (every = cooking().every) => RHYTHMS.find(r => r[0] === every)?.[1] || '';

const pots = $derived<Pot[]>(data.meals?.pots || []);
export const potOf = (day: string, time: string) => pots.find(p => p.uses.some(u => u.date === day && u.time_id === time));
export const cookedFirst = (day: string, time: string) => { const p = potOf(day, time); return !!p && p.cook_on < day; };
// Where a planned meal comes from. Empty when it is cooked that day.
export function fromWords(day: string, time: string) {
  const from = potOf(day, time)?.uses.find(u => u.date === day && u.time_id === time)?.from;
  return from === 'fridge' ? 'from the fridge' : from === 'freezer' ? 'from the freezer' : '';
}
export const toMake = (meal: Meal, day: string, time: string) => fromWords(day, time) || leftWords(meal.minutes);

export const lowerDay = (day: string) => dayName(day).replace(/^(Today|Tomorrow|Next)/, w => w.toLowerCase());
// "today", "tomorrow" or "on Monday".
export const onThe = (day: string) => { const words = lowerDay(day).replace('next ', ''); return /^to/.test(words) ? words : `on ${words}`; };
// How long a pot lasts: "3 days" when it feeds each day once, else "4 meals".
export function potSize(p: Pot) {
  const days = new Set(p.uses.map(u => u.date)).size, together = p.uses.length === days && p.uses.at(-1)!.date === addDays(p.cook_on, days - 1);
  return together && days > 1 ? plural(days, 'day') : plural(p.uses.length, 'meal');
}
export const cookedOn = (day: string) => pots.filter(p => p.cook_on === day);
export const thawFor = (day: string) => pots.filter(p => p.uses.some(u => u.date === day && u.from === 'freezer'));
export const count = (p: Pot, from: Use['from']) => p.uses.filter(u => u.from === from).length;
export const lastFrom = (p: Pot, from: Use['from']) => p.uses.filter(u => u.from === from).at(-1)?.date;

// What everyone takes of one side out of the whole pot. The days after next week have no plates yet, so they count like the others.
export function sideInPot(p: Pot, side: string) {
  const known = p.uses.map(u => planned(u.date, u.time_id)).filter(m => m?.plate || m?.partner_plate);
  const sum = known.reduce((all, m) => all + [m!.plate, m!.partner_plate].reduce((n, x) => n + (x?.side === side ? x.amount : 0), 0), 0);
  return known.length ? sum * p.uses.length / known.length : 0;
}
// What can still change of a pot. Once it is cooked, only one meal at a time can.
export const canChangePot = (day: string, time: string) => { const p = potOf(day, time); return !!p && p.cook_on >= today() && p.uses.length > 1 ? p : undefined; };

export const setCooking = (every: number, from: string | null) => change('PUT', '/v1/kitchen/cooking', { every, from }, every === 1 ? `${shared() ? 'You both' : 'You'} cook every day again` : 'Saved. Your meals follow');

// Meals that share their foods have to be chosen together, so turning it on plans the coming days again. `both`: who else eats from it.
export function flipFewer(both: string) {
  const more = !data.market!.fewer_foods, save = (words: string) => changeMarket('PATCH', '', { fewer_foods: more }, words);
  if (!more) { save('New weeks get more different foods again'); return; }
  const big = data.market!.lists.some(l => l.started_on);
  ask({
    title: 'Plan your meals again?', body: `To share more foods, the app picks other meals from tomorrow on${both}. Meals you chose yourself change too. Meals you've logged or cooked stay.${big ? ' You have started a bigger shop, so you may need other things than you bought.' : ''}`, yes: 'Plan them again', no: 'Not now',
    async onYes() { if (await save('Your meals share more foods now')) send('GET', '/v1/meals').catch(() => { data.stale = true; }); }
  });
}
// Cooking once a week needs the freezer, so the meals change when it goes.
export function flipFreezer() {
  const has = !data.market!.has_freezer, save = () => changeMarket('PATCH', '', { has_freezer: has });
  if (has || cooking().every !== WEEKLY) return save();
  ask({
    title: 'No freezer any more?', body: 'You cook once a week, and that needs one. The app will plan for cooking every 3 days instead, starting today.', yes: 'Change it', no: 'Keep the freezer',
    async onYes() { if (await save()) send('GET', '/v1/meals').catch(() => { data.stale = true; }); }
  });
}
