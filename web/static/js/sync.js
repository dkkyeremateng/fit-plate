// Sends what was made on the phone and fetches what is new.
import { call, Failed, why } from './api.js';
import { state, sub, justDone, notMine, save, saveCopies, signedInAs } from './store.js';
import { listWords, plural, toast } from './ui.js';

let show = () => {};
export const onSync = fn => { show = fn; };

let busy = null, again = false, timer = 0, wait = 0;
export const waiting = () => Object.values(state.outbox).filter(x => !x.refused);
// What is only on this phone, in words. Empty when everything is sent.
export function unsentWords() {
  const days = kind => Object.keys(state.days).filter(k => k.startsWith(kind)).length;
  return listWords([[Object.values(state.outbox).filter(x => !x.remove).length, 'workout'], [days('weights'), 'weight'], [days('walks'), 'walk']].filter(x => x[0]).map(x => plural(...x)));
}

export function syncSoon(ms = 1200) {
  clearTimeout(timer);
  timer = setTimeout(sync, ms);
}
// One run at a time. A change made during a run starts another.
export function sync() {
  clearTimeout(timer);
  if (busy) { again = true; return busy; }
  busy = run().finally(() => {
    busy = null;
    if (again) { again = false; sync(); }
  });
  return busy;
}

async function run() {
  if (notMine()) return location.reload();
  if (!state.me || sub.signedOut) return;
  const id = state.me.id, still = () => state.me?.id === id;
  try {
    if (state.mePatch) await sendMe(still);
    for (const key of Object.keys(state.outbox)) if (still()) await send(key, still);
    const days = Object.keys(state.days);
    for (const key of days) if (still()) await sendDay(key, still);
    if (still() && !state.stale && state.partner && days.some(k => k.includes('walks'))) await fetchTheirs(); // the streak may have changed
    if (still() && state.stale) await fetchTraining();
    sub.online = true;
    wait = 0;
  } catch (error) {
    if (!still()) return;
    failed(error);
  }
  show();
}

function failed(error) {
  if (!(error instanceof Failed)) throw error;
  sub.online = error.status !== 0;
  if (error.status === 401) sub.signedOut = true; // sets stay on the phone until they sign in again
  else if (error.later) {
    wait = Math.min(300, wait * 2 || 5);
    syncSoon(wait * 1000);
  } else if (error.code === 'partner_not_available') setTimeout(refresh, 0, true); // your partner just changed what you can do
  else console.error(error);
}

async function sendMe(still) {
  const sent = JSON.stringify(state.mePatch);
  try {
    const me = await call('PATCH', '/v1/me', state.mePatch);
    if (!still() || JSON.stringify(state.mePatch) !== sent) return; // changed again meanwhile
    state.me = me;
  } catch (error) {
    if (error.later || error.status === 401) throw error;
    toast(error.fields?.[0]?.message || error.message);
  }
  state.mePatch = null;
  save();
  saveCopies();
}

async function send(key, still) {
  const item = state.outbox[key];
  if (!item || item.refused) return;
  const path = `/v1/workouts/${key}`;
  let answer;
  try {
    answer = await call(item.remove ? 'DELETE' : 'PUT', path, item.remove ? undefined : item.body);
  } catch (error) {
    if (!still()) return;
    if (error.later || error.status === 401) throw error;
    const now = state.outbox[key], saved = error.current;
    if (now?.remove && !item.remove) return send(key, still); // left or started again while this was on its way
    if (error.status === 409 && saved && !(saved.status === 'finished' && now.body.status !== 'finished')) {
      // Changed on another phone too. This phone has the newer sets, so send them again on top.
      now.body.revision = saved.revision + 1;
      if (state.draft?.id === key) state.draft.revision = now.body.revision;
      save();
      return send(key, still);
    }
    if ([404, 409, 410].includes(error.status)) {
      delete state.outbox[key]; // deleted, or finished somewhere else
      if (state.draft?.id === key && error.status !== 404) state.draft.gone = true;
    } else {
      Object.assign(now, { refused: error.fields?.[0]?.message || error.message });
      console.error('The API refused a workout', error.fields);
    }
    state.stale = true;
    return save();
  }
  if (!still()) return;
  if (state.outbox[key] === item) delete state.outbox[key]; // a newer version stays, and goes next
  if (item.remove || item.body.status === 'finished') state.stale = true;
  save();
  const lost = { not_allowed: 'Your partner no longer lets you log for them, so only your own sets were saved.', edited_by_partner: 'Your partner changed their own sets, so those stay as they are.', deleted_by_partner: 'Your partner deleted their half of this workout.' }[answer?.partner_result];
  if (lost && !item.told && item.body.status === 'finished') toast(lost);
}

/* ---- Weights and walks ---- One value a day, so only the newest needs sending. */
export function changeDay(kind, day, value) {
  state.days[`${kind}/${day}`] = value;
  save();
  syncSoon(400);
}
function applyDay({ weight, activity }, key, value) {
  if (key.startsWith('partner')) return;
  const [kind, day] = key.split('/');
  if (kind === 'weights') weight.days = [...weight.days.filter(w => w.logged_on !== day), ...(value === null ? [] : [{ logged_on: day, weight_kg: value }])].sort((a, b) => a.logged_on.localeCompare(b.logged_on));
  else activity.walk_days = [...activity.walk_days.filter(d => d !== day), ...(value === null ? [] : [day])];
}
// What the API sent, with what it hasn't got yet on top.
export function withDays() {
  const { weight, activity } = structuredClone(state.progress), done = justDone();
  for (const [key, value] of Object.entries(state.days)) applyDay({ weight, activity }, key, value);
  return { weight: weight.days, goals: activity.weekly_goals, walks: activity.walk_days, workoutDays: [...activity.workout_days, ...done.map(w => w.performed_on)], workouts: activity.workouts_done + done.length, lifts: activity.lifts };
}
async function sendDay(key, still) {
  const value = state.days[key];
  try {
    await call(value === null ? 'DELETE' : 'PUT', `/v1/${key}`, value !== null && key.startsWith('weights') ? { weight_kg: value } : undefined);
    if (still() && state.progress) applyDay(state.progress, key, value);
  } catch (error) {
    if (error.later || error.status === 401 || !still()) throw error;
    toast(why(error));
  }
  if (!still()) return;
  if (state.days[key] === value) delete state.days[key]; // changed again meanwhile: that goes next
  save();
  saveCopies();
}

/* ---- Fetching ---- */
export async function fetchTraining() {
  const id = state.me.id, modes = ['solo', ...(state.partner?.can_log_for_them ? ['shared', 'separate'] : [])];
  const unsent = () => waiting().some(x => x.remove || x.body.status === 'finished');
  const [bests, progress, history, plan, ...answers] = await Promise.all([call('GET', '/v1/bests'), call('GET', '/v1/progress'), call('GET', '/v1/workouts?limit=20'), call('GET', '/v1/training/plan'), ...modes.map(mode => call('GET', `/v1/training?mode=${mode}`))]);
  if (state.me?.id !== id) return;
  await fetchTheirs();
  if (state.me?.id !== id) return;
  state.training = Object.fromEntries(modes.map((mode, i) => [mode, answers[i]]));
  state.plan = plan;
  state.bests = bests.bests;
  state.progress = progress;
  state.history = { list: history.workouts, next: history.next_cursor };
  if (!unsent()) Object.assign(state, { stale: false, done: null, earlier: [] }); // otherwise these are from before that workout
  save();
  saveCopies();
}

// What your partner lets you see. Anything they stop sharing leaves this phone here.
async function fetchTheirs() {
  const id = state.me.id, before = state.partner?.user_id;
  let theirs = null;
  if (before) {
    try {
      const [progress, list] = await Promise.all([call('GET', '/v1/partner/progress'), state.partner.shares?.workouts ? call('GET', '/v1/partner/workouts?limit=20') : null]);
      theirs = { progress, workouts: list && { list: list.workouts, next: list.next_cursor } };
    } catch (error) {
      if (error.status !== 403 && error.status !== 404) throw error; // they changed their mind a moment ago
    }
  }
  if (state.me?.id !== id || state.partner?.user_id !== before) return;
  state.theirs = theirs;
  saveCopies();
}
// The answer to /v1/partner.
export function usePartner({ partner, sharing, invite }) {
  if (partner?.user_id !== state.partner?.user_id) state.theirs = null;
  Object.assign(state, { partner, sharing, invite });
  if (!invite) state.inviteCode = null;
  if (!partner?.can_log_for_them && !state.draft) state.choices.together = false;
  save();
  saveCopies();
}

let fetchedAt = 0;
// Everything, when the app opens or comes back after a while.
export async function refresh(force) {
  if (notMine()) return location.reload();
  if (!force && Date.now() - fetchedAt < 5 * 60e3) return sync();
  try {
    const me = await call('GET', '/v1/me');
    signedInAs(me);
    const [partner, gear, catalogue, said] = await Promise.all([call('GET', '/v1/partner'), call('GET', '/v1/me/equipment'), call('GET', '/v1/catalogue'), call('GET', '/v1/me/exercises')]);
    if (state.me.id !== me.id) return;
    usePartner(partner);
    Object.assign(state, { gear, catalogue, said: said.exercises, stale: true });
    saveCopies();
    fetchedAt = Date.now();
    sub.online = true;
  } catch (error) {
    failed(error);
    return show();
  }
  return sync();
}

addEventListener('online', () => { wait = 0; refresh(true); });
addEventListener('offline', () => { sub.online = false; show(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && state.me) { wait = 0; refresh(); } });

/* Your own settings. They work straight away and are sent when there is a connection. */
export function changeMe(patch) {
  const join = (a, b) => ({ ...a, ...b, ...(b.countdowns && { countdowns: { ...a?.countdowns, ...b.countdowns } }) });
  state.me = join(state.me, patch);
  state.mePatch = join(state.mePatch, patch);
  if ('warm_up' in patch || 'experience' in patch) state.stale = true;
  save();
  saveCopies();
  syncSoon(400);
}
