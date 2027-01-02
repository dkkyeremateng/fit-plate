// Your meals: what is planned, what you had, and your eating hours. The API plans and sizes them, this only shows them.
import { call, why } from './api';
import { avoidOf, foodOf, hasArt, library, mealOf, nameOf, ownThings, seenOf, type Meal, type MealTime, type Size } from './food.svelte';
import { dropPicture, isPicture, keepPicture, pictureOf, placeOf } from './photos';
import { newID } from './session.svelte';
import { addDays, data, dayWords, niceDay, now, save, saveCopies, today, weekOf } from './store.svelte';
import { DAY_NAMES, trend, myDays } from './progress.svelte';
import { lookForDrawings, putLog, sentSoFar, syncSoon, useMeals } from './sync.svelte';
import { openTab, toast } from './ui.svelte';
import type { MealLog, Meals, Misfit, Pictured, Planned, Plate } from './types';
import { listWords, lower, plural, upper } from './words';

export const ready = () => !!data.meals && !!library();
export const settings = () => data.meals!.settings;
export const numbers = () => !!data.meals?.numbers;      // may calories, protein and carbs be shown?
export const target = () => numbers() ? settings().kcal_target : null;
export const shared = () => !!data.meals?.kitchen.shared; // one plan for the two of you
export const myTimes = () => settings().meal_times;
export const kitchenTimes = () => data.meals!.kitchen.times;

/* ---- The week on show ---- It goes back to today by itself after midnight. */
const at = $state<{ day: string; on: string }>({ day: '', on: '' });
export const mealDay = () => at.on === today() && (!data.meals || data.meals.weeks.some(w => at.day <= addDays(w.monday, 6))) ? at.day : today();
export const seeMealDay = (day: string) => { Object.assign(at, { day, on: today() }); };
export const weekShown = () => weekOf(mealDay());
export const seeWeek = (monday: string) => seeMealDay(monday > today() ? monday : today());
// How many weeks from now the one on show is. Two are planned, or all the weeks of a bigger shop.
export const weeksAhead = () => Math.round((Date.parse(weekShown()[0]) - Date.parse(weekOf(today())[0])) / 6048e5);
export const theWeek = () => ['this week', 'next week'][weeksAhead()] || `the week of ${dayWords(weekShown()[0], { day: 'numeric', month: 'long' })}`;
export const inTheWeek = () => weeksAhead() > 1 ? `in ${theWeek()}` : theWeek();
export function weekChoices(): [string, string][] {
  const all = (data.meals?.weeks || []).map(w => w.monday).filter(monday => monday >= weekOf(today())[0]);
  return all.map((monday, i) => [monday, all.length > 2 ? dayWords(monday, { day: 'numeric', month: 'short' }) : ['This week', 'Next week'][i]]);
}
export const planOf = (day = mealDay()) => data.meals?.weeks.find(w => w.monday === weekOf(day)[0]);
export const plannedOn = (day: string): Planned[] => planOf(day)?.days.find(d => d.date === day)?.meals || [];
export const planned = (day: string, time: string) => plannedOn(day).find(m => m.time_id === time);
export const platesOn = (day: string) => plannedOn(day).filter(m => m.plate && myTimes().some(t => t.id === m.time_id)).map(m => m.plate!);
export const total = <T extends Record<string, any>>(list: T[], key: keyof T): number => list.reduce((sum, x) => sum + (x[key] || 0), 0);
export const canSwap = (day: string) => day >= today();
export const weeksLeft = () => (data.meals?.weeks || []).flatMap(w => w.days.map(d => d.date)).filter(canSwap); // from today to the end of the plan
export const dayName = (day: string) => day === today() ? 'Today' : day === addDays(today(), 1) ? 'Tomorrow' : day > addDays(weekOf(today())[6], 7) ? dayTitle(day) : `${day > weekOf(today())[6] ? 'Next ' : ''}${DAY_NAMES[weekOf(day).indexOf(day)]}`;

/* ---- What you had ---- */
const logs = $derived.by((): MealLog[] => {
  let list = data.meals?.logs || [];
  for (const [id, log] of Object.entries(data.mealLogs)) list = putLog(list, id, log);
  return list;
});
export const allLogs = () => logs;
export const logged = (day: string, time: string) => logs.find(l => l.date === day && l.time_id === time);
export const logsOn = (day: string) => logs.filter(l => l.date === day);
export const extrasOn = (day: string) => logsOn(day).filter(l => !myTimes().some(t => t.id === l.time_id));
export const loggedCount = (day: string) => myTimes().filter(t => logged(day, t.id)).length;
export const skippedCount = (day: string) => myTimes().filter(t => logged(day, t.id)?.skipped).length;
export const loggedWords = (day: string) => `${loggedCount(day)} of ${plural(myTimes().length, 'meal')} logged${skippedCount(day) ? `, ${skippedCount(day)} skipped` : ''}`;
// Different things they had, to log one again: first what wasn't planned, because that isn't in the plan or had to be typed in. Newest first.
export function hadLately(day = today()) {
  const seen = new Set<string>(), one = (l: MealLog) => { const key = mealOf(l.meal_id)?.id || l.name.toLowerCase(); return !l.skipped && !seen.has(key) && !!seen.add(key); };
  const all = [...logs, ...(data.meals?.had_before || [])].filter(l => l.date <= day).sort((a, b) => b.date.localeCompare(a.date));
  return [...all.filter(l => !l.planned), ...all.filter(l => l.planned)].filter(one);
}
export const AMOUNTS = { half: ['About half', 0.5], all: ['All of it', 1], more: ['Extra', 1.5] } as const;
export const logTitle = (l: MealLog) => mealOf(l.meal_id)?.short_name || l.name;
export const logWords = (l: MealLog) => l.skipped ? 'Skipped' : [l.amount === 'all' ? '' : AMOUNTS[l.amount][0], numbers() && l.kcal !== null ? `${l.estimated ? 'about ' : ''}${l.kcal} kcal` : '', l.with ? `with ${l.with}` : ''].filter(Boolean).join(', ').replace(/^(with|about)/, word => upper(word));

const pictures = $state<Record<string, string>>({}); // of logs whose picture still waits on this phone
const photoAt = (log: MealLog) => log.photo ? `/v1/meals/logs/${log.id}/photo?v=${log.photo}` : '';
export function pictureUrl(log: MealLog) {
  if (data.mealPics[log.id] === 'remove') return '';
  return pictures[log.id] || photoAt(log);
}
// What shows for a log: a drawing in the place of the picture, once there is one. Empty for the drawing the app has of a meal.
export function seenUrl(log: MealLog) {
  if (!log.drawn || !log.photo || data.mealPics[log.id]) return pictureUrl(log);
  if (hasArt(log.meal_id)) return '';
  return log.drawing?.state === 'ready' ? `/v1/meals/logs/${log.id}/drawing?v=${log.drawing.tag}` : pictureUrl(log);
}
export const showsPhoto = (log: MealLog) => !log.skipped && !!pictureUrl(log) && seenUrl(log) === pictureUrl(log);
// Every picture of your own that a page may show. The list of everything you logged fetches its older ones itself.
export const ownPictures = () => [...[...logs, ...(data.meals?.had_before || [])].filter(l => !l.skipped && !data.mealPics[l.id]).map(l => { const url = seenUrl(l); return url.startsWith('blob:') ? photoAt(l) : url; }), ...ownThings().meals.map(x => seenOf(x.meal.id))].filter(Boolean);
// What the API says about the picture of a log.
export function setPicture(id: string, { photo, drawn, drawing }: Pictured) {
  for (const list of [data.meals?.logs || [], older.logs]) { const log = list.find(l => l.id === id); if (log) Object.assign(log, { photo, drawn, drawing }); }
  saveCopies();
  lookForDrawings();
}
export async function readPictures() {
  for (const [id, what] of Object.entries(data.mealPics)) {
    if (!isPicture(what) || pictures[id]) continue;
    try { const picture = await pictureOf(placeOf(id, what)); if (picture) pictures[id] = URL.createObjectURL(picture); } catch (error) { console.warn('A picture could not be read', error); }
  }
}
/* Older ones, a page at a time, while the list of everything you logged is open. */
export const older = $state<{ logs: MealLog[]; next: string | null; busy: boolean; wrong: string }>({ logs: [], next: null, busy: false, wrong: '' });
export async function readOlder(first = false) {
  if (older.busy) return;
  Object.assign(older, { busy: true, wrong: '' });
  if (first) Object.assign(older, { logs: [], next: null });
  const id = data.me?.id;
  try {
    const answer = await call('GET', `/v1/meals/logs${older.next ? `?before=${older.next}` : ''}`);
    if (data.me?.id === id) Object.assign(older, { logs: [...answer.logs, ...older.logs], next: answer.next_before });
  } catch (error) { older.wrong = why(error); }
  older.busy = false;
}
// The two weeks that are always here, and the older ones under them.
export const everyLog = () => { const here = new Set(logs.map(l => l.id)), from = addDays(today(), -13); return [...older.logs.filter(l => !here.has(l.id) && l.date < from && !(l.id in data.mealLogs)), ...logs]; };
const inOlder = (id: string, log: MealLog | null) => { if (older.logs.some(l => l.id === id)) older.logs = putLog(older.logs, id, log); };

const letGo = (id: string, mark?: string) => { if (isPicture(mark)) dropPicture(placeOf(id, mark!)).catch(error => console.warn('A picture is still on this phone', error)); };
// `picture`: a new one, null to take it away, or nothing to leave it.
export async function saveLog(log: MealLog, picture?: Blob | null) {
  const place = newID(), was = data.mealPics[log.id];
  if (picture) await keepPicture(place, picture);
  if (picture !== undefined) {
    if (pictures[log.id]) { URL.revokeObjectURL(pictures[log.id]); delete pictures[log.id]; }
    if (picture) pictures[log.id] = URL.createObjectURL(picture);
    data.mealPics[log.id] = picture ? `add:${place}` : 'remove';
    letGo(log.id, was);
  }
  data.mealLogs[log.id] = log;
  delete data.held[`meals/${log.id}`];
  inOlder(log.id, picture === null ? { ...log, photo: null } : log);
  save();
  syncSoon(400);
}
function forgetPicture(id: string) {
  letGo(id, data.mealPics[id]);
  delete data.mealPics[id];
  if (pictures[id]) { URL.revokeObjectURL(pictures[id]); delete pictures[id]; }
}
// Back to what the API has, or nothing when it never got it.
export function restoreLog(id: string) {
  forgetPicture(id);
  delete data.mealLogs[id];
}
export function removeLog(id: string) {
  data.mealLogs[id] = null;
  inOlder(id, null);
  delete data.held[`meals/${id}`];
  forgetPicture(id);
  save();
  syncSoon(400);
}

/* ---- Why a meal doesn't suit someone ---- */
export const planNames = (ids = settings().eating_plans) => ids.length ? lower(listWords(ids.map(id => lower(library()!.eating_plans.find(p => p.id === id)?.name || id)))) : 'balanced';
export function misfitWords(m: Misfit) {
  if (m.why === 'avoided') return `Not for you. It has ${listWords((m.foods || []).map(id => avoidOf(id)?.words || id))}.`;
  if (m.why === 'unknown') return `Some of its food values aren't known, so nobody can say if it fits your ${planNames()} plan.`;
  const about = m.why === 'meat' ? 'It has meat or fish.' : m.why === 'starch' ? 'It is built around its starch.'
    : m.why === 'protein' ? numbers() ? `It has only ${m.grams} g of protein before the starch.` : 'It has too little protein.'
      : numbers() ? `Even a small portion goes over ${m.grams} g of carbs.` : 'It has too many carbs.';
  return `Doesn't fit your ${planNames()} plan. ${about}`;
}
export function problemsOf(id: string) {
  const size = data.meals?.sizes[id];
  return size ? [size.misfit && misfitWords(size.misfit), size.suits_partner === false && data.partner && `Doesn't suit ${data.partner.name}.`].filter(Boolean) as string[] : [];
}
// The same in a few words, for a small card. The meal itself says why.
export function problemWord(id: string) {
  const size = data.meals?.sizes[id], partner = size?.suits_partner === false ? data.partner?.name : '';
  return size?.misfit ? partner ? 'Suits neither of you' : "Doesn't suit you" : partner ? `Doesn't suit ${partner}` : '';
}
export const plateFor = (meal: Meal, size?: Size) => { const plates = data.meals?.sizes[meal.id]?.plates; return plates && (plates[size || meal.suits[0]] || plates[meal.suits[0]]); };
// The foods in a meal whose values nobody knows. Its figures leave them out, so they are never shown as if they were right.
export const unknownIn = (meal?: Meal) => listWords((meal?.unknown || []).map(id => foodOf(id)?.name || id));
export function kcalWords(plate?: Plate | null, meal?: Meal, protein = false) {
  if (!plate || !numbers()) return '';
  if (meal?.unknown) return protein ? 'food values not known' : 'calories not known';
  return `${plate.kcal} kcal${protein ? `, ${plate.protein_g}\u00a0g protein` : ''}`;
}
export const fullName = (meal: Meal, side?: string | null) => nameOf(meal, side);

/* ---- The hours of the day ---- In minutes after midnight. */
export const clock = (minute: number) => { const m = ((Math.round(minute) % 1440) + 1440) % 1440, h = Math.floor(m / 60); return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}`; };
export const timeWords = (l?: MealLog) => l && !l.skipped && typeof l.eaten_at === 'number' ? `, ${clock(l.eaten_at)}` : ''; // when they had it, after the name of the meal
export const clockWords = (minute: number) => minute === 720 ? '12 noon' : minute === 1440 ? 'midnight' : clock(minute);
export const minuteNow = () => { const [h, m] = now().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: data.me?.timezone }).split(':').map(Number); return h % 24 * 60 + m; };
// As usual, or on one day. After a late meal they can start later once, and still get all their hours.
export function eatingHours(day = '') {
  if (!ready()) return null;
  const { fast_hours, eating_from, later_start } = settings(), fast = library()?.fasts.find(f => f.hours === fast_hours);
  if (!fast || eating_from === null) return null;
  const from = day && later_start?.date === day ? later_start.from : eating_from;
  return { from, to: Math.min(1440, from + fast.eating_hours * 60) };
}
// Nobody whose weight is low hears that a fast could be longer.
const ateAt = (day: string) => lowWeight() ? [] : logsOn(day).filter(l => !l.skipped && typeof l.eaten_at === 'number').map(l => l.eaten_at!);
// The last meal after the eating hours of a day, and the first one before them.
export const ateLate = (day: string) => { const eat = eatingHours(day), last = Math.max(-1, ...ateAt(day)); return eat && last > eat.to ? last : null; };
export const ateEarly = (day: string) => { const eat = eatingHours(day), first = Math.min(1440, ...ateAt(day)); return eat && first < eat.from ? first : null; };
const halves = (minutes: number) => { const n = Math.round(minutes / 30); return `${n > 1 ? Math.floor(n / 2) : ''}${n % 2 ? '½' : ''}`; };
// The fast that is running now, when they ate outside their hours: how long it really is, and what a full one would be.
export function realFast() {
  const day = today(), eat = eatingHours(day), minute = minuteNow();
  if (!eat || minute >= eat.from && minute < eat.to) return null;
  const morning = minute < eat.from, early = morning ? ateEarly(day) : null, usual = eatingHours()!.from;
  if (early !== null) return { words: `You ate at ${clockWords(early)} today. Your eating hours still start at ${clockWords(eat.from)}.`, start: null };
  const evening = morning ? addDays(day, -1) : day, next = addDays(evening, 1), at = ateLate(evening);
  if (at === null) return null;
  const { from } = eatingHours(next)!, fast = settings().fast_hours!, full = at + fast * 60 - 1440, when = morning ? 'today' : 'tomorrow', ate = `You last ate at ${clockWords(at)}${morning ? ' yesterday' : ''}`;
  if (from !== usual) return { words: `${ate}, so you start at ${clockWords(from)} ${when}. After that it is ${clockWords(usual)} again.`, start: { date: next, from: null, name: `Start at ${clockWords(usual)} after all`, about: '' } };
  return { words: `${ate}, so this fast is about ${halves(1440 - at + from)} hours.`,
    start: full > usual ? { date: next, from: full, name: `Start later ${when}`, about: `You would eat from ${clockWords(full)}, after a full ${fast} hours. Only that day.` } : null };
}
export const startLater = (start: { date: string; from: number | null }) => setMeals({ later_start: start.from === null ? null : { date: start.date, from: start.from } }, start.from === null ? 'You start at your usual time' : `You start at ${clockWords(start.from)}`);
export const makeWords = (meal: Meal, end = '') => meal.ready ? 'ready to have' : leftWords(meal.minutes) + end;
export const leftWords = (m: number) => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
const USUAL: Record<string, number> = { breakfast: 450, snack_am: 630, lunch: 780, snack_pm: 960, dinner: 1140, snack_eve: 1230 };
const usualAt = (t: MealTime) => USUAL[t.id] ?? (t.order < 10 ? 390 : t.order < 30 ? 690 : t.order < 50 ? 1050 : 1260);
// Everything stays inside the eating hours, with room between meals. As usual, or on one day.
export function mealHours(day = ''): Record<string, number> {
  const eat = eatingHours(day), lo = eat ? eat.from : 300, hi = eat ? eat.to - 30 : 1380, times = myTimes(), own = settings().hours;
  const list = times.map(t => ({ id: t.id, at: Math.min(hi, Math.max(lo, own[t.id] ?? usualAt(t))) })).sort((a, b) => a.at - b.at), gap = Math.min(60, (hi - lo) / Math.max(1, times.length - 1));
  list.forEach((x, i) => { if (i) x.at = Math.max(x.at, list[i - 1].at + gap); });
  for (let i = list.length - 1; i >= 0; i--) list[i].at = Math.min(list[i].at, i === list.length - 1 ? hi : list[i + 1].at - gap);
  return Object.fromEntries(list.map(x => [x.id, Math.round(x.at / 15) * 15]));
}
// When they had each meal and everything extra of a day, by the id of its time or its log, and the usual hour where nobody said. An extra without
// a time comes after the last meal that was logged.
export function timesOf(day: string): Record<string, number> {
  const hours = mealHours(day), at = Object.fromEntries(kitchenTimes().map(t => [t.id, usualAt(t)]));
  for (const t of myTimes()) at[t.id] = logged(day, t.id)?.eaten_at ?? hours[t.id];
  const last = Math.max(540, ...myTimes().filter(t => logged(day, t.id)).map(t => at[t.id]));
  extrasOn(day).forEach((log, i) => { at[log.id] = log.eaten_at ?? last + 20 + i * 10; });
  return at;
}
export function lowWeight() {
  const cm = data.meals && settings().height_cm, kg = trend(myDays()?.weight || []).kg;
  return !!cm && !!kg && kg / (cm / 100) ** 2 < 18.5;
}

// Half their height in cm, for the common guide about the waist. It is for adults with a BMI under 35, and not for anyone with a health condition
// or a pregnancy, so it stays away unless all of that is known.
export function halfHeight() {
  if (!data.meals) return null;
  const { height_cm: cm, birth_year: born, health_condition: care } = settings(), kg = trend(myDays()?.weight || []).kg ?? myDays()?.weight.at(-1)?.weight_kg;
  return cm && born && kg && care === false && +today().slice(0, 4) - born > 18 && kg / (cm / 100) ** 2 < 35 ? Math.round(cm / 2) : null;
}

/* ---- Changes ---- Each answer has everything, so the page follows by itself. */
export const changing = $state({ busy: false });
export async function change(method: string, path: string, body?: unknown, words = ''): Promise<boolean> {
  if (changing.busy) return false;
  try {
    await send(method, path, body);
    if (words) toast(words);
    return true;
  } catch (error) {
    toast(why(error));
    return false;
  }
}
// The same, for a page that says by itself what went wrong.
export async function send(method: string, path: string, body?: unknown) {
  changing.busy = true;
  const id = data.me?.id, before = sentSoFar();
  try {
    const answer: Meals = await call(method, path, body);
    if (data.me?.id === id) useMeals(answer, before);
  } finally { changing.busy = false; }
}
export const setMeals = (patch: Record<string, unknown>, words = '') => change('PATCH', '/v1/meals/settings', patch, words);
export const pickMeal = (day: string, time: string, meal: string | null, pot = false, words = pot ? 'Meals changed' : 'Meal changed') => change('PUT', `/v1/meals/plan/${day}/${time}`, { meal_id: meal, ...(pot && { whole_pot: true }) }, words);
export const planWeek = (monday: string, how: 'again' | 'fix' | 'copy', words: string) => change('POST', '/v1/meals/plan', { monday, how }, words);
// Someone who never answered the questions about food, and didn't say "not now".
export const unasked = () => ready() && settings().health_condition === null && !data.mealsAsked;
export const doneAsking = () => { data.mealsAsked = true; save(); };

/* ---- Your partner's week ---- */
export const canSeeTheirs = () => !!data.partner && !shared() && !!data.partner.shares?.meals && !!data.theirMeals;
export const whose = $state<{ meals: 'me' | 'partner' }>({ meals: 'me' });
export const dayTitle = (day: string) => dayWords(day, { weekday: 'long', day: 'numeric', month: 'long' });
export const whichDay = (day: string) => day > today() ? dayTitle(day) : niceDay(day);
export const goMeals = () => { seeMealDay(today()); whose.meals = 'me'; openTab('meals'); };
