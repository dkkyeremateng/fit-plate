// How rested each muscle is, and what suits today. Only the sums: no screen, and nothing saved, so an Android app can give the same
// answers. The examples it must pass are in internal/training/testdata/recovery.json.
// It is an estimate. Changing a number here changes health advice, so have someone qualified look at it first.
export const REST = { base: 24, set: 8, most: 72 }; // hours: a day, and 8 more for every set, up to three days
export const NEARLY = 0.6;    // from this share of the rest on, training is fine if you start easy
export const LEANS = 2;       // a workout leans on a muscle from this many sets
export const SHORT_NIGHT = 5; // hours of sleep
const EVENING = 18, MORNING = 8, LOOK_BACK = 4, SORE_FOR = 3; // hours of the day, and days
const HOUR = 36e5;

export interface Worked { id: string; sets: number } // what one set counts for
export interface Did { performed_on: string; finished_at?: string | null; exercises: { exercise_id: string; sets: unknown[] }[] }
export interface Said { logged_on: string; sleep_hours?: number | null; feels?: string | null; sore?: Record<string, number> }
export type State = 'ready' | 'nearly' | 'resting';
// from and ready: when the rest started and when it is over. share: how much of it has passed. sets: how many worked it last time.
export interface Rested { id: string; from: number; ready: number; sets: number; sore: number; share: number; state: State }

const dayIn = (zone: string, at: number) => new Date(at).toLocaleDateString('en-CA', { timeZone: zone });
const plusDays = (day: string, n: number) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);
// An hour on a day, where someone lives.
export function timeIn(zone: string, day: string, hour: number) {
  const plain = Date.parse(day) + hour * HOUR, ahead = (at: number) => Date.parse(`${new Date(at).toLocaleString('sv-SE', { timeZone: zone }).replace(' ', 'T')}Z`) - at;
  return plain - ahead(plain - ahead(plain));
}
// Workouts added later have no time, or one from another day. They count as 6 in the evening.
function doneAt(w: Did, zone: string, now: number) {
  const at = w.finished_at ? Date.parse(w.finished_at) : NaN;
  return Math.min(now, dayIn(zone, at || 0) === w.performed_on ? at : timeIn(zone, w.performed_on, EVENING));
}

interface Facts { now: number; zone: string; muscles: string[]; worked: (exercise: string) => Worked[]; workouts: Did[]; days: Said[] }
export function restedNow({ now, zone, muscles, worked, workouts, days }: Facts): Record<string, Rested> {
  const today = dayIn(zone, now), out: Record<string, Rested> = {};
  for (const id of muscles) out[id] = { id, from: 0, ready: 0, sets: 0, sore: 0, share: 1, state: 'ready' };
  for (const w of workouts) {
    if (w.performed_on > today || w.performed_on < plusDays(today, -LOOK_BACK)) continue;
    const work: Record<string, { counts: number; sets: number }> = {};
    for (const e of w.exercises) for (const m of worked(e.exercise_id)) {
      const mine = work[m.id] ||= { counts: 0, sets: 0 };
      mine.counts += m.sets * e.sets.length;
      mine.sets += e.sets.length;
    }
    const from = doneAt(w, zone, now);
    for (const [id, { counts, sets }] of Object.entries(work)) {
      const ready = from + Math.min(REST.most, REST.base + REST.set * counts) * HOUR;
      if (counts && out[id] && ready > out[id].ready) Object.assign(out[id], { from, ready, sets });
    }
  }
  // Soreness counts more. A bit sore waits until tomorrow morning, very sore until the morning after. The newest answer counts.
  for (const m of Object.values(out)) {
    for (let ago = 0; ago < SORE_FOR; ago++) {
      const day = plusDays(today, -ago), said = days.find(d => d.logged_on === day)?.sore?.[m.id];
      if (said === undefined) continue;
      const until = timeIn(zone, plusDays(day, said), MORNING);
      if (said && until > now) Object.assign(m, { sore: said, from: m.from || timeIn(zone, day, 0), ready: Math.max(m.ready, until) });
      break;
    }
    m.share = m.ready <= now ? 1 : Math.max(0.04, (now - m.from) / (m.ready - m.from));
    m.state = m.share >= 1 ? 'ready' : m.sore === 2 || m.share < NEARLY ? 'resting' : 'nearly';
  }
  return out;
}

// The muscles a workout leans on.
export function leansOn(exercises: { muscles: Worked[]; sets: number }[]) {
  const work: Record<string, number> = {};
  for (const e of exercises) for (const m of e.muscles) work[m.id] = (work[m.id] || 0) + m.sets * e.sets;
  return Object.keys(work).filter(id => work[id] >= LEANS);
}
// What suits today, for a workout that leans on these muscles. from: when it suits better, for 'rest'. muscles: the ones it is about.
export type Suits = { kind: 'rest'; from: number; muscles: string[] } | { kind: 'light' | 'easy' | 'ready'; muscles: string[] };
export function suits(all: Record<string, Rested>, uses: string[], said?: Said): Suits {
  const those = (state: State) => uses.filter(id => all[id]?.state === state), resting = those('resting'), nearly = those('nearly');
  if (resting.length) return { kind: 'rest', from: Math.max(...resting.map(id => { const m = all[id]; return m.sore === 2 ? m.ready : m.from + NEARLY * (m.ready - m.from); })), muscles: resting };
  if (said?.feels === 'tired' || (said?.sleep_hours ?? 9) <= SHORT_NIGHT) return { kind: 'light', muscles: [] };
  return nearly.length ? { kind: 'easy', muscles: nearly } : { kind: 'ready', muscles: [] };
}
