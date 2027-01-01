// How you are: what you said today, what you did to recover, and how rested each muscle is. Only for the person whose phone this is,
// also when two people train together. It never goes to a partner.
import { data, addDays, dayOf, dayWords, justDone, now, today } from './store.svelte';
import { changeRecovery, withRecovery } from './sync.svelte';
import { doneToday, exercises, known, underWay } from './session.svelte';
import { leansOn, restedNow, suits, type Rested } from './rested';
import { listWords, plural } from './words';

export type Feels = 'tired' | 'all_right' | 'fresh';
export interface RecoveryDay { logged_on: string; sleep_hours: number | null; feels: Feels | null; sore: Record<string, number>; stretch_minutes: number | null; easy_moves_minutes: number | null; rest_day: boolean; train_at?: number | null }
export const SLEEP: [number, string][] = [[5, '5 or less'], [6, '6'], [7, '7'], [8, '8'], [9, '9 or more']];
export const FEELS: [Feels, string][] = [['tired', 'Tired'], ['all_right', 'All right'], ['fresh', 'Fresh']];
export const SORE: [number, string][] = [[0, 'No'], [1, 'A bit'], [2, 'Very']];
export const SLEEP_AIM = 7; // adults do best with 7 hours or more

/* ---- What was said ---- */
const days = $derived(withRecovery());
export const recoveryOn = (day = today()): RecoveryDay | undefined => days.find(d => d.logged_on === day);
export const keep = (change: Partial<RecoveryDay>) => changeRecovery(today(), change);
export const answered = () => { const said = recoveryOn(); return !!said && (said.sleep_hours !== null || said.feels !== null || Object.keys(said.sore).length > 0); };
export const setSore = (muscle: string, level: number) => keep({ sore: { [muscle]: level } });
// A rest day chosen by hand. Training after all ends it.
export const restingToday = () => !!recoveryOn()?.rest_day && !underWay() && !doneToday();

// When they want to train today, if they said so. Else it is the usual time.
export const trainToday = () => recoveryOn()?.train_at ?? null;

/* ---- Each muscle ---- */
export interface Muscle extends Rested { name: string }
const all = $derived.by((): Record<string, Muscle> => {
  const list: { id: string; name: string }[] = data.catalogue?.muscles || [];
  const found = restedNow({ now: now().getTime(), zone: data.me!.timezone, muscles: list.map(m => m.id), worked: id => known(id).muscles || [], workouts: [...justDone(), ...data.history.list], days });
  return Object.fromEntries(list.map(m => [m.id, { ...found[m.id], name: m.name }]));
});
export const muscles = () => all;
const YOUR: Record<string, string> = { front_legs: 'the front of your legs', back_legs: 'the back of your legs' };
export const yours = (id: string) => YOUR[id] || `your ${all[id].name.toLowerCase()}`;
export const areOrIs = (ids: string[]) => ids.length > 1 || ['shoulders', 'arms', 'glutes'].includes(ids[0]) ? 'are' : 'is';
export const theseMuscles = (ids: string[]) => ids.length > 3 ? 'Most of the muscles it uses' : capital(listWords(ids.map(yours)));
export const capital = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);

// "tomorrow evening", or "" when it is now.
export function whenWords(at: number) {
  if (at <= now().getTime()) return '';
  const day = dayOf(at), hour = +new Date(at).toLocaleTimeString('en-GB', { hour: '2-digit', hour12: false, timeZone: data.me!.timezone }).slice(0, 2) % 24;
  const part = hour < 12 ? 'morning' : hour < 17 ? 'afternoon' : 'evening';
  return day === today() ? part === 'evening' ? 'tonight' : `this ${part}` : day === addDays(today(), 1) ? `tomorrow ${part}` : dayWords(day, { weekday: 'long' });
}
export const readyWords = (m: Muscle) => m.state === 'ready' ? 'Ready' : capital(whenWords(m.ready));
export const setsWords = (m: Muscle) => {
  if (!m.sets) return 'Nothing in the last few days';
  const day = dayOf(m.from);
  return `${plural(m.sets, 'set')} ${day === today() ? 'today' : day === addDays(today(), -1) ? 'yesterday' : `on ${dayWords(day, { weekday: 'long' })}`}`;
};

/* ---- The workout that comes next ---- */
const uses = $derived(leansOn(exercises().map(ex => ({ muscles: ex.muscles || [], sets: ex.sets }))));
export const suitsToday = () => suits(all, uses, recoveryOn());
// From when none of the muscles it leans on has to rest. It stays the same once that has passed.
export const restedFrom = () => Math.max(0, ...uses.map(id => all[id]?.easy || 0));
// One line for the Train tab, when there is nothing to advise.
export function restedLine() {
  const waiting = uses.filter(id => all[id]?.state === 'resting').length;
  return waiting ? `${plural(waiting, 'muscle')} it uses ${waiting === 1 ? 'is' : 'are'} still resting` : 'The muscles it uses are rested';
}

/* ---- The last seven days, today last ---- */
export const lastWeek = () => Array.from({ length: 7 }, (_, i) => addDays(today(), i - 6));
export function sleepWords() {
  const nights = lastWeek().map(day => recoveryOn(day)?.sleep_hours).filter((h): h is number => !!h);
  return nights.length < 3 ? 'Answer the questions for a few days to see a pattern.' : `About ${(nights.reduce((a, b) => a + b, 0) / nights.length).toFixed(1).replace('.0', '')} hours a night. Most adults do best with ${SLEEP_AIM} or more.`;
}
