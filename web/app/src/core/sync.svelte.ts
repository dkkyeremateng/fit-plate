// Sends what was made on the phone and fetches what is new.
import { call, Failed, why } from './api';
import { data, sub, justDone, notMine, save, saveCopies, signedInAs } from './store.svelte';
import { listWords, plural } from './words';
import { toast } from './ui.svelte';
import { fetchReview } from './review.svelte';
import { everyones, fetchFood } from './food.svelte';
import { dropPicture, isPicture, pictureOf, placeOf } from './photos';
import type { Market, MarketTick, MealLog, Meals, Pictured } from './types';
import type { RecoveryDay } from './recovery.svelte';

let after = () => {};
export const onSync = (fn: () => void) => { after = fn; }; // runs each time it has sent or fetched something

let busy: Promise<void> | null = null, again = false, timer = 0, wait = 0;
export const waiting = () => Object.values(data.outbox).filter(x => !x.refused);
// What is only on this phone, in words. Empty when everything is sent.
export function unsentWords() {
  const days = (kind: string) => Object.keys(data.days).filter(k => k.startsWith(kind)).length;
  return listWords(([[Object.values(data.outbox).filter(x => !x.remove).length, 'workout'], [days('weights'), 'weight'], [days('waists'), 'waist measurement'], [days('walks'), 'walk'], [days('recovery'), 'check-in'], [Object.keys(data.mealLogs).length, 'meal'], [Object.keys(data.mealPics).length, 'picture'], [Object.keys(data.marketTicks).length + Object.keys(data.marketExtras).length, 'market change']] as [number, string][]).filter(x => x[0]).map(x => plural(...x)));
}

export function syncSoon(ms = 1200) {
  clearTimeout(timer);
  timer = setTimeout(sync, ms);
}
// One run at a time. A change made during a run starts another.
export function sync(): Promise<void> {
  clearTimeout(timer);
  if (busy) { again = true; return busy; }
  busy = run().finally(() => {
    busy = null;
    if (again) { again = false; sync(); }
  });
  return busy;
}

async function run() {
  if (notMine()) { location.reload(); return; }
  if (!data.me || sub.signedOut) return;
  const id = data.me.id, still = () => data.me?.id === id;
  try {
    if (data.mePatch) await sendMe(still);
    for (const key of Object.keys(data.outbox)) if (still()) await send(key, still);
    const days = Object.keys(data.days);
    for (const key of days) if (still()) await sendDay(key, still);
    for (const id of Object.keys(data.mealLogs)) if (still()) await sendLog(id, still);
    await sendMarket(still);
    if (still() && !data.stale && data.partner && days.some(k => k.includes('walks'))) await fetchTheirs(); // the streak may have changed
    if (still() && data.stale) await fetchTraining();
    for (const id of Object.keys(data.mealPics)) if (still()) await sendPicture(id, still); // last: they are big, and nothing waits for them
    Object.assign(sub, { online: true, trouble: false });
    wait = 0;
  } catch (error) {
    if (!still()) return;
    failed(error);
  }
  lookForDrawings();
  after();
}

function failed(error: any) {
  if (!(error instanceof Failed)) throw error;
  Object.assign(sub, { online: error.status !== 0, trouble: error.status >= 500 });
  if (error.status === 401) sub.signedOut = true; // sets stay on the phone until they sign in again
  else if (error.later) {
    wait = Math.min(300, wait * 2 || 5);
    syncSoon(wait * 1000);
  } else if (error.code === 'partner_not_available') setTimeout(refresh, 0, true); // your partner just changed what you can do
  else console.error(error);
}

/* ---- What the API says no to ---- It stays on the phone, with the reason, until they try again or take it away. */
function hold(key: string, error: Failed) {
  console.error('The API refused something', key, error.fields);
  data.held[key] = why(error);
  save();
}

async function sendMe(still: () => boolean) {
  const sent = JSON.stringify(data.mePatch);
  try {
    const me = await call('PATCH', '/v1/me', data.mePatch);
    if (!still() || JSON.stringify(data.mePatch) !== sent) return; // changed again meanwhile
    data.me = me;
  } catch (error: any) {
    if (error.later || error.status === 401) throw error;
    toast(error.fields?.[0]?.message || error.message);
  }
  data.mePatch = null;
  save();
  saveCopies();
}

async function send(key: string, still: () => boolean): Promise<void> {
  const item = data.outbox[key];
  if (!item || item.refused) return;
  const path = `/v1/workouts/${key}`;
  let answer;
  try {
    answer = await call(item.remove ? 'DELETE' : 'PUT', path, item.remove ? undefined : item.body);
  } catch (error: any) {
    if (!still()) return;
    if (error.later || error.status === 401) throw error;
    const now = data.outbox[key], saved = error.current;
    if (now?.remove && !item.remove) return send(key, still); // left or started again while this was on its way
    if (error.status === 409 && saved && !(saved.status === 'finished' && now.body.status !== 'finished')) {
      // Changed on another phone too. This phone has the newer sets, so send them again on top.
      now.body.revision = saved.revision + 1;
      if (data.draft?.id === key) data.draft!.revision = now.body.revision;
      save();
      return send(key, still);
    }
    if ([404, 409, 410].includes(error.status)) {
      delete data.outbox[key]; // deleted, or finished somewhere else
      if (data.draft?.id === key && error.status !== 404) data.draft!.gone = true;
    } else {
      Object.assign(now, { refused: error.fields?.[0]?.message || error.message });
      console.error('The API refused a workout', error.fields);
    }
    data.stale = true;
    return void save();
  }
  if (!still()) return;
  if (data.outbox[key] === item) delete data.outbox[key]; // a newer version stays, and goes next
  if (item.remove || item.body.status === 'finished') data.stale = true;
  save();
  const lost = ({ not_allowed: 'Your partner no longer lets you log for them, so only your own sets were saved.', edited_by_partner: 'Your partner changed their own sets, so those stay as they are.', deleted_by_partner: 'Your partner deleted their half of this workout.' } as Record<string, string>)[answer?.partner_result];
  if (lost && !item.told && item.body.status === 'finished') toast(lost);
}

/* ---- Weights, waist, walks and recovery ---- One value a day, so only the newest needs sending. */
export function changeDay(kind: string, day: string, value: number | true | null) {
  data.days[`${kind}/${day}`] = value;
  delete data.held[`days/${kind}/${day}`];
  save();
  syncSoon(400);
}
// Recovery sends only what changed, so what another phone saved that day stays.
type Recovery = Partial<RecoveryDay>;
const join = (old: any, change: any) => ({ ...old, ...change, ...(change.sore && { sore: { ...old?.sore, ...change.sore } }) });
export function changeRecovery(day: string, change: Recovery) {
  const key = `recovery/${day}`;
  data.days[key] = join($state.snapshot(data.days[key]), change);
  delete data.held[`days/${key}`];
  save();
  syncSoon(400);
}
function applyRecovery(list: RecoveryDay[], day: string, change: Recovery) {
  const old = list.find(d => d.logged_on === day) || { logged_on: day, sleep_hours: null, feels: null, sore: {}, stretch_minutes: null, easy_moves_minutes: null, rest_day: false, train_at: null };
  return [...list.filter(d => d.logged_on !== day), join(old, change) as RecoveryDay].sort((a, b) => a.logged_on.localeCompare(b.logged_on));
}
// Your days, with what the API hasn't got yet on top.
export function withRecovery(): RecoveryDay[] {
  let list: RecoveryDay[] = $state.snapshot(data.recovery?.days) || [];
  for (const [key, change] of Object.entries(data.days)) if (key.startsWith('recovery/')) list = applyRecovery(list, key.split('/')[1], $state.snapshot(change));
  return list;
}
function applyDay(progress: any, key: string, value: any) {
  const { weight, activity } = progress;
  if (/^(partner|recovery)/.test(key)) return;
  const [kind, day] = key.split('/');
  if (kind === 'weights') weight.days = [...weight.days.filter(w => w.logged_on !== day), ...(value === null ? [] : [{ logged_on: day, weight_kg: value }])].sort((a, b) => a.logged_on.localeCompare(b.logged_on));
  else if (kind === 'waists') progress.waist = { days: [...(progress.waist?.days || []).filter(w => w.logged_on !== day), ...(value === null ? [] : [{ logged_on: day, waist_cm: value }])].sort((a, b) => a.logged_on.localeCompare(b.logged_on)) };
  else activity.walk_days = [...activity.walk_days.filter(d => d !== day), ...(value === null ? [] : [day])];
}
// What the API sent, with what it hasn't got yet on top.
export function withDays() {
  const progress = $state.snapshot(data.progress), done = justDone();
  for (const [key, value] of Object.entries(data.days)) applyDay(progress, key, value);
  const { weight, waist, activity } = progress; // no waist in a copy from before the app kept it
  return { weight: weight.days as { logged_on: string; weight_kg: number }[], waist: (waist?.days || []) as { logged_on: string; waist_cm: number }[], goals: activity.weekly_goals, walks: activity.walk_days as string[], workoutDays: [...activity.workout_days, ...done.map(w => w.performed_on)] as string[], workouts: activity.workouts_done + done.length, lifts: activity.lifts };
}
async function sendDay(key: string, still: () => boolean) {
  const value = data.days[key], recovery = key.startsWith('recovery');
  if (data.held[`days/${key}`]) return;
  try {
    await call(recovery ? 'PATCH' : value === null ? 'DELETE' : 'PUT', `/v1/${key}`, recovery ? value : value === null ? undefined : key.startsWith('weights') ? { weight_kg: value } : key.startsWith('waists') ? { waist_cm: value } : undefined);
    if (still() && recovery) data.recovery = { ...data.recovery, days: applyRecovery(data.recovery?.days || [], key.split('/')[1], $state.snapshot(value)) };
    else if (still() && data.progress) applyDay(data.progress, key, value);
  } catch (error: any) {
    if (error.later || error.status === 401 || !still()) throw error;
    if (value !== null && data.days[key] === value) return hold(`days/${key}`, error);
    toast(why(error));
  }
  if (!still()) return;
  if (data.days[key] === value) delete data.days[key]; // changed again meanwhile: that goes next
  save();
  saveCopies();
}

/* ---- Meals ---- What someone had is kept here first, like their sets. Everything else about meals needs the API, which works it out. */
export const byTime = (a: MealLog, b: MealLog) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id);
// A meal time has one log a day, so a new one takes the place of the old.
export const putLog = (list: MealLog[], id: string, log: MealLog | null) => {
  const left = list.filter(l => l.id !== id && !(log?.time_id && l.date === log.date && l.time_id === log.time_id));
  return (log ? [...left, log] : left).sort(byTime);
};
async function sendLog(id: string, still: () => boolean) {
  const log = data.mealLogs[id], about = log || data.meals?.logs.find(l => l.id === id);
  if (data.held[`meals/${id}`]) return;
  try {
    if (log) {
      const { id: _, photo, drawn, drawing, partner_first, with: who, ...body } = $state.snapshot(log);
      await call('PUT', `/v1/meals/logs/${id}`, { ...body, ...(who !== undefined && { with_partner: !!who }) });
      if (log.offer && data.notes?.meals) data.notes.meals = data.notes.meals.filter(o => o.id !== log.offer);
      if (log.offer && data.notes?.corrections) data.notes.corrections = data.notes.corrections.filter(c => c.id !== log.offer);
    } else await call('DELETE', `/v1/meals/logs/${id}`);
    if (still() && data.meals) {
      const was = data.meals.logs.find(l => l.id === id);
      data.meals.logs = putLog(data.meals.logs, id, log && { ...log, offer: undefined, out: undefined, photo: was?.photo ?? null, drawn: was?.drawn, drawing: was?.drawing });
      sends++;
      // What a meal out had changes the portions after it.
      if (log?.out !== undefined || data.meals.weeks.some(w => w.days.some(d => d.date === about?.date && d.meals.some(m => m.out && m.time_id === about.time_id)))) data.stale = true;
    }
  } catch (error: any) {
    if (error.later || error.status === 401 || !still()) throw error;
    if (log && data.mealLogs[id] === log) return hold(`meals/${id}`, error);
    toast(why(error));
  }
  if (!still()) return;
  if (data.mealLogs[id] === log) delete data.mealLogs[id]; // changed again meanwhile: that goes next
  save();
  saveCopies();
}
async function sendPicture(id: string, still: () => boolean) {
  const what = data.mealPics[id], path = `/v1/meals/logs/${id}/photo`, place = placeOf(id, what);
  if (data.mealLogs[id]) return; // its meal goes first
  let now: Pictured = { photo: null, drawn: false, drawing: null }, picture: Blob | null = null;
  // One this phone can't read now is tried again next time, and holds nothing else up.
  try { if (isPicture(what)) picture = await pictureOf(place); } catch (error) { return console.warn('A picture could not be read', error); }
  try {
    if (picture) now = await call('PUT', path, picture); else if (what === 'remove') await call('DELETE', path);
    if (!still()) return;
    const log = data.meals?.logs.find(l => l.id === id);
    if (log) Object.assign(log, now);
    sends++;
  } catch (error: any) {
    if (error.later || error.status === 401 || !still()) throw error;
    toast(why(error));
  }
  if (isPicture(what)) await dropPicture(place).catch(error => console.warn('A sent picture is still on this phone', error));
  if (!still()) return;
  if (data.mealPics[id] === what) delete data.mealPics[id];
  save();
  saveCopies();
}
// Something was added for everyone, or taken out, since the recipes were fetched.
function catchUp({ sizes, own }: Meals) {
  const known = new Set([...(everyones()?.meals || []), ...(own?.meals.map(x => x.meal) || [])].map(m => m.id)), sized = Object.keys(sizes);
  if (sized.length !== known.size || sized.some(id => !known.has(id))) fetchFood().catch(error => console.warn('The newest recipes come later', error));
}
// Looks now and then if the drawings that are being made are ready, while the app is open.
let sends = 0, looking = 0, looks = 0; // sends: logs and pictures, so an answer from before one never takes its place
export function lookForDrawings() {
  if (looking || document.hidden) return;
  if (![...(data.meals?.logs || []), ...(data.meals?.own?.meals || [])].some(x => x.drawing?.state === 'waiting')) { looks = 0; return; }
  looking = setTimeout(async () => {
    const id = data.me?.id, turn = mealTurn, sent = sends;
    looks++;
    try {
      const answer = await call('GET', '/v1/meals');
      if (id && data.me?.id === id && mealTurn === turn && sends === sent) { data.meals = answer; catchUp(answer); saveCopies(); }
    } catch (error) { console.warn('The drawings show later', error); }
    looking = 0;
    lookForDrawings();
  }, looks < 12 ? 10e3 : 60e3);
}
let mealTurn = 0; // counts them, so an answer that was asked for earlier never takes the place of a newer one
export const sentSoFar = () => sends;
// before: sentSoFar() when it was asked for. What they logged since then isn't in it yet, so that stays and it is asked for again.
export function useMeals(answer: Meals, before = sends) {
  mealTurn++;
  const late = before !== sends && !!data.meals, id = data.me?.id;
  data.meals = late ? { ...answer, logs: data.meals!.logs } : answer;
  catchUp(answer);
  saveCopies();
  lookForDrawings();
  market('GET').catch(() => { data.stale = true; }); // the list follows the plan
  if (!late) return;
  const turn = mealTurn, now = sends;
  call('GET', '/v1/meals').then(next => { if (data.me?.id === id && mealTurn === turn) useMeals(next, now); }).catch(() => { data.stale = true; });
}

/* ---- The market ---- Ticks and things you add are kept here first. One request at a time, so an older answer never undoes a newer one. */
let line: Promise<unknown> = Promise.resolve(), asking = 0;
export const marketBusy = () => asking > 0;
// Every answer is the whole market. `sent` runs just before it is used.
export function market(method: string, path = '', body?: unknown, sent = () => {}): Promise<void> {
  const id = data.me?.id, still = () => data.me?.id === id;
  asking++;
  const turn = line.then(async () => {
    if (!still()) return;
    const answer: Market = await call(method, `/v1/market${path}`, body);
    if (!still()) return;
    sent();
    if (JSON.stringify(answer) !== JSON.stringify(data.market)) data.market = answer;
    save();
    saveCopies();
  }).finally(() => { asking--; });
  line = turn.catch(() => {});
  return turn;
}
async function sendMarket(still: () => boolean) {
  const refused = (error: any) => { if (error.later || error.status === 401 || !still()) throw error; toast(why(error)); };
  for (const [id, thing] of Object.entries(data.marketExtras)) {
    if (!still()) return;
    if (thing && data.held[`extras/${id}`]) continue;
    delete data.held[`extras/${id}`];
    const sent = () => { if (data.marketExtras[id] === thing) delete data.marketExtras[id]; };
    try { await market(thing ? 'PUT' : 'DELETE', `/extras/${id}`, thing || undefined, sent); } catch (error: any) {
      if (thing && !error.later && error.status !== 401 && still() && data.marketExtras[id] === thing) hold(`extras/${id}`, error); else { refused(error); sent(); save(); }
    }
  }
  const split = (key: string) => { const cut = key.indexOf('/'); return { list: key.slice(0, cut), id: key.slice(cut + 1) }; };
  const tick = async (ticks: [string, MarketTick][]): Promise<void> => {
    if (!ticks.length || !still()) return;
    const sent = () => { for (const [key, tick] of ticks) if (data.marketTicks[key] === tick) delete data.marketTicks[key]; }; // ticked again meanwhile: that goes next
    try { await market('POST', '/ticks', { ticks: ticks.map(([key, tick]) => ({ ...split(key), ...tick })) }, sent); } catch (error: any) {
      if (ticks.length > 1 && !error.later && error.status !== 401) { for (const one of ticks) await tick([one]); return; } // one bad one never takes the others with it
      refused(error);
      sent();
      save();
    }
  };
  await tick(Object.entries(data.marketTicks).filter(([key]) => !data.held[`extras/${split(key).id}`]).slice(0, 500));
}

/* ---- Fetching ---- */
let turn = 0;
export async function fetchTraining() {
  const mine = ++turn, mealsWere = mealTurn;
  data.stale = false; // anything that changes from here on sets it again
  try { await fetchAll(() => mine === turn, () => mealsWere === mealTurn); } catch (error) { data.stale = true; throw error; }
}
async function fetchAll(newest: () => boolean, sameMeals: () => boolean) {
  const id = data.me!.id, modes = ['solo', ...(data.partner?.can_log_for_them ? ['shared', 'separate'] : [])];
  const unsent = () => waiting().some(x => x.remove || x.body.status === 'finished');
  const [meals, bests, progress, recovery, past, plan, ...answers] = await Promise.all([call('GET', '/v1/meals'), call('GET', '/v1/bests'), call('GET', '/v1/progress'), call('GET', '/v1/recovery'), call('GET', '/v1/workouts?limit=20'), call('GET', '/v1/training/plan'), ...modes.map(mode => call('GET', `/v1/training?mode=${mode}`)), market('GET')]);
  if (data.me?.id !== id) return;
  await fetchTheirs();
  if (data.me?.id !== id || !newest()) return;
  if (data.stale) return syncSoon(0); // changed meanwhile, so these are from before that
  data.training = Object.fromEntries(modes.map((mode, i) => [mode, answers[i]]));
  data.plan = plan;
  if (sameMeals()) { data.meals = meals; catchUp(meals); }
  data.bests = bests.bests;
  data.progress = progress;
  data.recovery = recovery;
  data.history = { list: past.workouts, next: past.next_cursor };
  if (unsent()) data.stale = true; else Object.assign(data, { done: null, earlier: [] }); // these these are from before that workout
  save();
  saveCopies();
}

// What your partner lets you see. Anything they stop sharing leaves this phone here.
async function fetchTheirs() {
  const id = data.me!.id, before = data.partner?.user_id;
  let theirs: any = null, meals: any = null;
  if (before) {
    try {
      const [progress, list, plan] = await Promise.all([call('GET', '/v1/partner/progress'), data.partner.shares?.workouts ? call('GET', '/v1/partner/workouts?limit=20') : null, data.partner.shares?.meals ? call('GET', '/v1/partner/meals') : null]);
      meals = plan;
      theirs = { progress, workouts: list && { list: list.workouts, next: list.next_cursor } };
    } catch (error: any) {
      if (error.status !== 403 && error.status !== 404) throw error; // they changed their mind a moment ago
    }
  }
  if (data.me?.id !== id || data.partner?.user_id !== before) return;
  Object.assign(data, { theirs, theirMeals: meals });
  if (before) try { data.notes = await call('GET', '/v1/partner/notes'); } catch (error: any) { if (error.status !== 404) throw error; }
  saveCopies();
}
// The answer to /v1/partner.
export function usePartner({ partner, sharing, invite }: { partner: any; sharing: any; invite: any }) {
  if (partner?.user_id !== data.partner?.user_id) data.theirs = data.theirMeals = data.notes = null;
  Object.assign(data, { partner, sharing, invite });
  if (!invite) data.inviteCode = null;
  if (!partner?.can_log_for_them && !data.draft) data.choices.together = false;
  save();
  saveCopies();
}

let fetchedAt = 0;
// Everything, when the app opens or comes back after a while.
export async function refresh(force?: boolean): Promise<void> {
  if (notMine()) { location.reload(); return; }
  if (!force && Date.now() - fetchedAt < 5 * 60e3) return sync();
  try {
    const me = await call('GET', '/v1/me');
    signedInAs(me);
    const [partner, gear, catalogue, said] = await Promise.all([call('GET', '/v1/partner'), call('GET', '/v1/me/equipment'), call('GET', '/v1/catalogue'), call('GET', '/v1/me/exercises'), fetchFood(), fetchReview()]);
    if (data.me?.id !== me.id) return;
    usePartner(partner);
    Object.assign(data, { gear, catalogue, said: said.exercises, stale: true });
    saveCopies();
    fetchedAt = Date.now();
    sub.online = true;
  } catch (error) {
    failed(error);
    return after();
  }
  return sync();
}

addEventListener('online', () => { wait = 0; refresh(true); });
addEventListener('offline', () => { sub.online = false; after(); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && data.me) { wait = 0; refresh(); lookForDrawings(); } });

/* Your own settings. They work straight away and are sent when there is a connection. */
export function changeMe(patch: Record<string, any>) {
  const join = (a: any, b: any) => ({ ...a, ...b, ...(b.countdowns && { countdowns: { ...a?.countdowns, ...b.countdowns } }) });
  data.me = join(data.me, patch);
  data.mePatch = join(data.mePatch, patch);
  if ('warm_up' in patch || 'experience' in patch) data.stale = true;
  save();
  saveCopies();
  syncSoon(400);
}
