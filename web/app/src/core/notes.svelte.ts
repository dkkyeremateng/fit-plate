// What you said about an exercise: never show it, or a note to yourself. Only you get to see these.
import { call, why } from './api';
import { data, saveCopies } from './store.svelte';
import { sync } from './sync.svelte';
import { ask, closeSheet, toast } from './ui.svelte';
import { known } from './session.svelte';

interface Replaced { label: string; exercise_id: string; use: string }
type Told = (what: { id: string; hidden: boolean; replaced: Replaced[] }) => void;
const listeners: Told[] = [];
export const onHidden = (fn: Told) => { listeners.push(fn); }; // after one is hidden or shown again

export const noteOf = (id: string): string => data.said.find(c => c.exercise_id === id)?.note || '';
export const hiddenOnes = () => data.said.filter(c => c.hidden).map(c => known(c.exercise_id));

async function send(id: string, change: object) {
  const answer = await call('PATCH', `/v1/me/exercises/${id}`, change), { exercise } = answer;
  data.said = [...data.said.filter(c => c.exercise_id !== id), ...(exercise.hidden || exercise.note ? [exercise] : [])];
  if ('hidden' in change) data.stale = true;
  saveCopies();
  return answer;
}
// True once it is saved.
export async function saveNote(id: string, note: string) {
  try { await send(id, { note }); } catch (error: any) { toast(error.fields?.[0]?.message || why(error)); return false; }
  toast(note.trim() ? 'Note saved' : 'Note removed');
  return true;
}
async function setHidden(id: string, hidden: boolean) {
  let answer;
  try { answer = await send(id, { hidden }); } catch (error) { return toast(why(error)); }
  const { replaced } = answer;
  closeSheet('watch');
  listeners.forEach(fn => fn({ id, hidden, replaced }));
  toast(!hidden ? `${known(id).name} can be in swaps and new workouts again` : replaced.length ? `${known(replaced[0].use).name} takes its place` : `You won't see ${known(id).name} again`);
  await sync();
}
export function hideExercise(id: string) {
  const now = data.training.solo.workouts.some((w: any) => w.exercises.some((x: any) => x.exercise_id === id));
  ask({
    title: `Never show ${known(id).name}?`, yes: 'Never show it', no: 'Keep it', onYes: () => setHidden(id, true),
    body: `${now ? 'Another exercise takes its place in your workouts.' : "It won't be in swaps or new workouts."} Your history stays. You can bring it back under Your plan.`
  });
}
export const showExercise = (id: string) => setHidden(id, false);
