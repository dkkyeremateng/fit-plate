// Everything the app knows, kept on the phone so a workout never needs a connection.
// `copies` came from the API and can be fetched again. `own` was made here, and is only safe once it has been sent.
const copies = ['me', 'partner', 'gear', 'catalogue', 'plan', 'said', 'training', 'bests', 'history', 'progress', 'sharing', 'invite', 'theirs'];
const own = ['draft', 'outbox', 'done', 'earlier', 'choices', 'mePatch', 'days', 'inviteCode', 'linkCodes', 'stale'];
const empty = () => ({
  me: null, partner: null, gear: null, catalogue: null,
  plan: null,                          // what the workouts were made for, and any offer of new ones
  said: [],                            // exercises you hid or wrote a note on
  training: {},                        // the answer to /v1/training for each mode
  bests: [], history: { list: [], next: null },
  progress: null,                      // the answer to /v1/progress
  sharing: null,                       // what your partner can see, or null before you choose
  invite: null,                        // your open invite. The code is in inviteCode, on the phone that made it
  theirs: null,                        // what your partner shares: { progress, workouts: { list, next } }
  inviteCode: null,
  linkCodes: {},                       // the codes of links for new accounts, by ID. Only on the phone that made them
  draft: null,                         // the workout under way
  outbox: {},                          // workouts the API hasn't got yet, by ID
  done: null,                          // the workout just finished, until the API has it
  earlier: [],                         // ones finished before that, while the API still hadn't got them
  mePatch: null,                       // changes to your account the API hasn't got yet
  days: {},                            // weights and walks the API hasn't got yet: 'weights/2026-03-02' -> kg, or null to remove it
  stale: false,                        // targets need fetching again
  // hiddenDemos: exercises shown without their figure. cooled: the last workout whose cool-down was done to the end
  // seenTheirs: your partner's last workout you looked at. walkedTogether: the last day you marked a walk for both
  // kept: exercises at their heaviest weight or most reps, and the weight, where you said no to a harder one
  // swaps: exercises changed before starting, for the next time only: { A: { planned: use }, B: {} }
  choices: { kept: {}, swaps: {}, together: false, sharing: 'shared', timer: 'rest', turnSec: 45, hiddenDemos: {}, cooled: null, seenTheirs: null, walkedTogether: null }
});

export const state = empty();
export const sub = { signedOut: false, online: navigator.onLine, full: false }; // for this visit only

const LAST = 'fitplate:user';
const read = key => { try { return JSON.parse(localStorage.getItem(key)); } catch { return null; } };
function write(kind, keys) {
  if (!state.me) return;
  try {
    localStorage.setItem(`fitplate:${state.me.id}:${kind}`, JSON.stringify(Object.fromEntries(keys.map(k => [k, state[k]]))));
    sub.full = false;
  } catch (error) {
    if (kind === 'own') sub.full = true; // the screen says so
    console.error('Could not save on this phone', error);
  }
}
export const save = () => write('own', own);
export const saveCopies = () => write('copies', copies);

export function openAccount(id) {
  Object.assign(state, empty(), read(`fitplate:${id}:copies`));
  const mine = read(`fitplate:${id}:own`);
  Object.assign(state, mine, { choices: { ...empty().choices, ...mine?.choices } });
  return !!state.me;
}
export const openLast = () => { const id = read(LAST); return !!id && openAccount(id); };
// Makes this account the one that opens next time.
export function signedInAs(me) {
  if (state.me?.id !== me.id) openAccount(me.id);
  state.me = { ...me, ...state.mePatch, countdowns: { ...me.countdowns, ...state.mePatch?.countdowns } };
  sub.signedOut = false;
  localStorage.setItem(LAST, JSON.stringify(me.id));
  saveCopies();
}
export function forget() {
  for (const kind of ['own', 'copies']) localStorage.removeItem(`fitplate:${state.me.id}:${kind}`);
  localStorage.removeItem(LAST);
  Object.assign(state, empty());
}
// Workouts finished on this phone that aren't in the history from the API yet, newest first.
export const justDone = () => [state.done, ...state.earlier].filter(w => w && !state.history.list.some(x => x.id === w.id));
// Someone else signed in from another tab or the installed app. Going on would save this person's sets to their account.
export const notMine = () => { const id = read(LAST); return !!id && !!state.me && id !== state.me.id; };
// Another tab saved something. Take it over, so two tabs never write over each other's sets.
export function onOtherTab(changed) {
  addEventListener('storage', event => {
    if (event.key === LAST || event.key === null) return location.reload();
    if (!state.me || !event.key?.startsWith(`fitplate:${state.me.id}:`) || !event.newValue) return;
    Object.assign(state, JSON.parse(event.newValue));
    changed();
  });
}

export const today = () => dayOf(new Date());
export const dayOf = when => new Date(when).toLocaleDateString('en-CA', { timeZone: state.me?.timezone }); // YYYY-MM-DD
export const addDays = (day, n) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
export const niceDay = day => {
  const gap = Math.round((Date.parse(today()) - Date.parse(day)) / 864e5);
  if (gap === 0 || gap === 1) return gap ? 'Yesterday' : 'Today';
  return new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', ...(day.slice(0, 4) !== today().slice(0, 4) && { year: 'numeric' }), timeZone: 'UTC' });
};
