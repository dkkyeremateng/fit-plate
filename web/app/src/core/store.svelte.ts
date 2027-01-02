import type { Data, Done, Me } from './types';

// Everything the app knows, kept on the phone so a workout never needs a connection.
// `copies` came from the API and can be fetched again. `own` was made here, and is only safe once it has been sent.
const copies: (keyof Data)[] = ['me', 'partner', 'gear', 'catalogue', 'plan', 'said', 'training', 'bests', 'history', 'progress', 'recovery', 'meals', 'market', 'theirMeals', 'sharing', 'invite', 'theirs', 'notes'];
const own: (keyof Data)[] = ['draft', 'outbox', 'done', 'earlier', 'choices', 'mePatch', 'days', 'mealLogs', 'mealPics', 'mealsAsked', 'marketTicks', 'marketExtras', 'held', 'inviteCode', 'linkCodes', 'stale'];
const empty = (): Data => ({
  me: null, partner: null, gear: null, catalogue: null,
  plan: null,                          // what the workouts were made for, and any offer of new ones
  said: [],                            // exercises you hid or wrote a note on
  training: {},                        // the answer to /v1/training for each mode
  bests: [], history: { list: [], next: null },
  progress: null,                      // the answer to /v1/progress
  recovery: null,                      // the answer to /v1/recovery
  meals: null,                         // the answer to /v1/meals
  market: null,                        // the answer to /v1/market
  theirMeals: null,                    // what your partner plans to eat, when they share it
  sharing: null,                       // what your partner can see, or null before you choose
  invite: null,                        // your open invite. The code is in inviteCode, on the phone that made it
  theirs: null,                        // what your partner shares: { progress, workouts: { list, next } }
  notes: null,                         // cheers and workouts sent between you: the answer to /v1/partner/notes
  inviteCode: null,
  linkCodes: {},                       // the codes of links for new accounts, by ID. Only on the phone that made them
  draft: null,                         // the workout under way
  outbox: {},                          // workouts the API hasn't got yet, by ID
  done: null,                          // the workout just finished, until the API has it
  earlier: [],                         // ones finished before that, while the API still hadn't got them
  mePatch: null,                       // changes to your account the API hasn't got yet
  days: {},                            // what the API hasn't got yet: 'weights/2026-03-02' -> kg, or null to remove it. 'waists/2026-03-02' -> cm. 'recovery/2026-03-02' -> only what changed
  mealLogs: {},                        // meals you logged that the API hasn't got yet, by ID. null: remove it
  mealPics: {},                        // pictures it hasn't got yet, by the ID of their log: 'remove', or 'add:' and where core/photos.ts keeps it
  marketTicks: {},                     // ticks the API hasn't got yet: 'list/id' -> how much was bought, and when
  marketExtras: {},                    // things you put on the market list that it hasn't got yet, by ID. null: take it off
  held: {},                            // what the API said no to, and why: 'meals/ID', 'days/weights/2026-03-02' or 'extras/ID'. It waits for you
  mealsAsked: false,                   // you said "not now" to the questions about food
  stale: false,                        // targets need fetching again
  // hiddenDemos: exercises shown without their figure. cooled: the last workout whose cool-down was done to the end
  // seenTheirs: your partner's last workout you looked at. walkedTogether: the last day you marked a walk for both
  // kept: exercises at their heaviest weight or most reps, and the weight, where you said no to a harder one
  // shopFor: the market list on show. folded: the parts of it that are shut
  // seenAnswers: the answers you saw about adding something for everyone, by its ID
  // swaps: exercises changed before starting, for the next time only: { A: { planned: use }, B: {} }
  // reminder: when this phone reminds of a workout, or null
  choices: { kept: {}, swaps: {}, together: false, sharing: 'shared', timer: 'rest', turnSec: 45, hiddenDemos: {}, cooled: null, seenTheirs: null, walkedTogether: null, shopFor: 'week', folded: {}, seenAnswers: {}, reminder: null }
});

export const data = $state(empty());
export const sub = $state({ signedOut: false, online: navigator.onLine, full: false, trouble: false }); // for this visit only. trouble: the server answers, but something is wrong there

const LAST = 'fitplate:user';
const read = (key: string) => { try { return JSON.parse(localStorage.getItem(key)!); } catch { return null; } };
function write(kind: string, keys: (keyof Data)[]) {
  if (!data.me) return;
  try {
    localStorage.setItem(`fitplate:${data.me.id}:${kind}`, JSON.stringify(Object.fromEntries(keys.map(k => [k, data[k]]))));
    if (kind === 'own') sub.full = false; // the copies can fit when what was made here doesn't
  } catch (error) {
    if (kind === 'own') sub.full = true; // the screen says so
    console.error('Could not save on this phone', error);
  }
}
export const save = () => write('own', own);
export const saveCopies = () => write('copies', copies);

export function openAccount(id: string) {
  Object.assign(data, empty(), read(`fitplate:${id}:copies`));
  const mine = read(`fitplate:${id}:own`);
  Object.assign(data, mine, { choices: { ...empty().choices, ...mine?.choices } });
  return !!data.me;
}
export const openLast = () => { const id = read(LAST); return !!id && openAccount(id); };
// Makes this account the one that opens next time.
export function signedInAs(me: Me) {
  if (data.me?.id !== me.id) openAccount(me.id);
  data.me = { ...me, ...data.mePatch, countdowns: { ...me.countdowns, ...data.mePatch?.countdowns } };
  sub.signedOut = false;
  localStorage.setItem(LAST, JSON.stringify(me.id));
  saveCopies();
}
export function forget() {
  if (!data.me) return;
  for (const kind of ['own', 'copies']) localStorage.removeItem(`fitplate:${data.me.id}:${kind}`);
  localStorage.removeItem(LAST);
  Object.assign(data, empty());
}
// Workouts finished on this phone that aren't in the history from the API yet, newest first.
export const justDone = (): Done[] => ([data.done, ...data.earlier] as (Done | null)[]).filter((w): w is Done => !!w && !data.history.list.some(x => x.id === w.id));
// Someone else signed in from another tab or the installed app. Going on would save this person's sets to their account.
export const notMine = () => { const id = read(LAST); return !!id && !!data.me && id !== data.me.id; };
// Another tab saved something. Take it over, so two tabs never write over each other's sets.
export function onOtherTab(changed: () => void) {
  addEventListener('storage', event => {
    if (event.key === LAST || event.key === null) return location.reload();
    if (!data.me || !event.key?.startsWith(`fitplate:${data.me.id}:`) || !event.newValue) return;
    Object.assign(data, JSON.parse(event.newValue));
    changed();
  });
}

// The minute it is, so what depends on the day or the hour follows by itself, also when the app stays open past midnight.
const hand = $state({ minute: minuteNow() });
function minuteNow() { return Math.floor(Date.now() / 6e4); }
const wind = () => { hand.minute = minuteNow(); };
setInterval(wind, 5000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) wind(); });
export const now = () => { hand.minute; return new Date(); };
// The hour in the person's own time zone, 0 to 23.
export const hourNow = () => +now().toLocaleTimeString('en-GB', { hour: '2-digit', hour12: false, timeZone: data.me?.timezone }).slice(0, 2) % 24;
export const today = () => dayOf(now());
export const dayOf = (when: Date | string | number): string => new Date(when).toLocaleDateString('en-CA', { timeZone: data.me?.timezone }); // YYYY-MM-DD
export const addDays = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
export const niceDay = (day: string) => {
  const gap = Math.round((Date.parse(today()) - Date.parse(day)) / 864e5);
  if (gap === 0 || gap === 1) return gap ? 'Yesterday' : 'Today';
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...(day.slice(0, 4) !== today().slice(0, 4) && { year: 'numeric' }), timeZone: 'UTC' });
};
// Monday first.
export const weekOf = (day: string) => { const at = (new Date(`${day}T12:00:00Z`).getUTCDay() + 6) % 7; return Array.from({ length: 7 }, (_, i) => addDays(day, i - at)); };
export const dayWords = (day: string, how: Intl.DateTimeFormatOptions) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { ...how, timeZone: 'UTC' });
