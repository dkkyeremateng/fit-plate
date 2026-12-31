// Past workouts: look back, fix, delete or add one. Changing them needs a connection.
import { call, why } from './api';
import { data, addDays, niceDay, saveCopies, today } from './store.svelte';
import { fetchTraining } from './sync.svelte';
import { ask, bring, closeSheet, isOpen, openSheet, toast } from './ui.svelte';
import { plural } from './words';
import { known, newID, nextLabel } from './session.svelte';

export const setCount = (w: any): number => w.exercises.reduce((n: number, e: any) => n + e.sets.length, 0);
export const older = $state({ shown: 6 });
export async function showOlder(theirs = false) {
  const past = theirs ? data.theirs.workouts : data.history;
  older.shown += 20;
  if (past.list.length >= older.shown || !past.next) return;
  try {
    const more = await call('GET', `/v1/${theirs ? 'partner/' : ''}workouts?limit=20&cursor=${encodeURIComponent(past.next)}`);
    Object.assign(past, { list: [...past.list, ...more.workouts], next: more.next_cursor });
  } catch (error) { older.shown = past.list.length; toast(why(error)); }
}

/* ---- Edit or add ---- */
interface PastSet { weight: string | number; reps: string | number; goal: number; was?: any }
interface Past { saved: any; id: string; day: string; label: string; lifts: { id: string; felt: string | null; sets: PastSet[] }[]; busy: boolean; first: string; settled: boolean; error: string } // settled: nothing left to lose
export const editing = $state<{ past: Past | null }>({ past: null });
const planned = (label: string): any[] => data.training.solo.workouts.find((w: any) => w.label === label).exercises;
// Where to start for an exercise: the current target when it is in a plan, otherwise a blank to fill in.
function fresh(id: string) {
  const ex = known(id), target = ['A', 'B'].flatMap(planned).flatMap(s => [s, ...s.alternatives]).find(s => s.exercise_id === id)?.targets[0].target;
  const sets: PastSet[] = target ? target.sets.map((s: any) => ({ weight: s.weight_kg ?? '', reps: s.reps, goal: target.target_reps })) : Array.from({ length: ex.default_sets }, () => ({ weight: '', reps: ex.rep_min, goal: ex.rep_min }));
  return { id, felt: null, sets };
}
const copy = ({ day, label, lifts }: Past) => JSON.stringify([day, label, lifts.map(l => [l.id, l.sets.map(s => [`${s.weight}`, `${s.reps}`])])]);
function sheet() {
  openSheet('past', { title: editing.past!.saved ? 'Edit workout' : 'Add a past workout', close: 'Cancel', onClose() {
    const mine = editing.past!;
    if (mine.settled || mine.busy || copy(mine) === mine.first) { if (mine.settled || !mine.busy) editing.past = null; return; }
    ask({
      title: mine.saved ? 'Leave without saving?' : 'Leave without adding it?', body: mine.saved ? 'The workout stays as it was.' : 'What you filled in will be gone.',
      yes: 'Leave', no: 'Keep changing', onYes() { editing.past = null; }, onNo() { editing.past = mine; sheet(); }
    });
  } });
}
export function openPast(id?: string) {
  const saved = id ? $state.snapshot(data.history.list.find(w => w.id === id)) : null, label = saved?.label || nextLabel();
  editing.past = {
    saved, id: saved?.id || newID(), label, day: saved?.performed_on || addDays(today(), -1), busy: false, first: '', settled: false, error: '',
    lifts: saved ? saved.exercises.map((e: any) => ({ id: e.exercise_id, felt: e.felt, sets: e.sets.map((s: any) => ({ weight: s.weight_kg ?? '', reps: s.reps, goal: s.target_reps, was: s })) })) : planned(label).map(s => fresh(s.exercise_id))
  };
  editing.past.first = copy(editing.past);
  sheet();
}
export const pastWorkout = (label: string) => { Object.assign(editing.past!, { label, lifts: planned(label).map(s => fresh(s.exercise_id)) }); };
export const addSet = (li: number) => { const { sets } = editing.past!.lifts[li]; sets.push({ ...$state.snapshot(sets.at(-1)!), was: null }); };
export function dropSet(li: number, si: number) {
  const { lifts } = editing.past!;
  lifts[li].sets.splice(si, 1);
  if (!lifts[li].sets.length) lifts.splice(li, 1);
}
export const addLift = (id: string) => { editing.past!.lifts.push(fresh(id)); };
function wrongIn(words: string) {
  editing.past!.error = words;
  bring('#past-error', 'center');
}
export async function savePast() {
  const past = editing.past!;
  if (past.busy) return;
  const wrong = (value: string | number, most: number) => !(+value > 0 && +value <= most);
  const bad = past.lifts.map(l => ({ ex: known(l.id), at: l.sets.findIndex(s => (!known(l.id).is_bodyweight && wrong(s.weight, 300)) || wrong(s.reps, 600) || +s.reps % 1) })).find(x => x.at >= 0);
  if (!past.day) return wrongIn('Choose the day.');
  if (!past.lifts.length) return wrongIn('Add at least one exercise, or delete the workout instead.');
  if (bad) return wrongIn(`Check ${bad.ex.name}, set ${bad.at + 1}. ${bad.ex.is_bodyweight ? 'It needs a whole number.' : 'It needs a weight and whole reps.'}`);
  const { saved } = past;
  const body = {
    revision: (saved?.revision || 0) + 1, label: past.label, mode: saved?.mode || 'solo', status: 'finished', performed_on: past.day, started_at: saved?.started_at || null, finished_at: saved?.finished_at || null,
    exercises: past.lifts.map(l => ({ exercise_id: l.id, felt: l.felt, sets: l.sets.map(s => {
      const weight = known(l.id).is_bodyweight ? null : +s.weight;
      return { weight_kg: weight, reps: +s.reps, target_reps: s.goal, guided: !!s.was?.guided && s.was.reps === +s.reps && s.was.weight_kg === weight };
    }) }))
  };
  past.busy = true;
  try {
    await call('PUT', `/v1/workouts/${past.id}`, body);
    past.settled = true;
    closeSheet('past');
    editing.past = null;
    toast(saved ? 'Workout updated' : 'Workout added');
    await reload();
  } catch (error: any) {
    past.busy = false;
    if (error.status === 409 || error.status === 410) {
      past.settled = true;
      closeSheet('past');
      editing.past = null;
      toast('This workout was changed on another device. Here is the newest version.');
      await reload();
    } else {
      editing.past = past;
      if (!isOpen('past')) sheet(); // left while it was saving, so don't lose it
      wrongIn(why(error));
    }
  }
}
export function deletePast(id: string) {
  const w = data.history.list.find(x => x.id === id);
  ask({
    title: 'Delete this workout?', yes: 'Delete', no: 'Keep it', danger: true,
    body: `${w.name}, ${niceDay(w.performed_on)}, with ${plural(setCount(w), 'set')}. This can't be undone.${w.with_partner ? " Your partner's sets stay in their history." : ''}`,
    async onYes() {
      try {
        await call('DELETE', `/v1/workouts/${id}`);
        toast('Workout deleted');
        await reload();
      } catch (error) { toast(why(error)); }
    }
  });
}
async function reload() {
  data.stale = true;
  try { await fetchTraining(); } catch { saveCopies(); }
}
