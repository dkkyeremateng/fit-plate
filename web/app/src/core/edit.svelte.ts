// Changing the two workouts by hand: add, remove, reorder, and more or fewer sets.
// The API looks over every change and says what is wrong. Nothing is saved until it is all fine.
import { call, why } from './api';
import { data } from './store.svelte';
import { ask, closeSheet, openSheet, toast } from './ui.svelte';
import { listWords } from './words';
import { watch } from './watch.svelte';
import { known, workout } from './session.svelte';
import { onHidden } from './notes.svelte';
import { plan, planAnswers, saveWorkouts, type Form, type NewWorkout } from './plan.svelte';
import type { Exercise } from './types';

export const FEWEST_SETS = 2, MOST = 12;
const MOVES: [string, string][] = [['squat', 'Squats'], ['hinge', 'Hips'], ['lunge', 'Lunges'], ['push', 'Push'], ['pull', 'Pull'], ['core', 'Core']];
interface Item { id: string; sets: number }
interface Problem { label: string; place: number | null; title: string }
interface Look { workouts: { label: string; name: string; minutes: number; exercises: { exercise_id: string }[] }[]; problems: Problem[]; most_sets: number; longer_minutes?: number; can_add: Record<string, string[]> }
interface Edit { form: Form; label: string; lists: Record<string, Item[]>; names: Record<string, string>; was: string; isNew: boolean; look: Look | null; checking: boolean; failed: string; saved?: boolean }

export const editor = $state<{ now: Edit | null; kind: string }>({ now: null, kind: 'squat' }); // kind: the kind of exercise on show when adding
let turn = 0;

const copy = ({ lists, form }: Edit) => JSON.stringify([lists, form.minutes]); // to see if anything changed
export const lookOf = (label: string) => editor.now!.look?.workouts.find(w => w.label === label);
export const shape = (x: Item): Exercise => ({ ...known(x.id), ...lookOf(editor.now!.label)?.exercises.find(e => e.exercise_id === x.id), id: x.id, sets: x.sets });
const body = () => { const { form, lists } = $state.snapshot(editor.now!) as Edit; return { ...form, workouts: ['A', 'B'].map(label => ({ label, exercises: lists[label].map(x => ({ exercise_id: x.id, sets: x.sets })) })) }; };
export const nameNow = (label: string) => lookOf(label)?.name || editor.now!.names[label];
export const problems = () => { const e = editor.now!; return e.look?.problems.filter(p => p.place === null || p.label !== e.label) || []; };
export const problemsAt = (i: number) => editor.now!.look?.problems.filter(p => p.label === editor.now!.label && p.place === i) || [];
export const canSave = () => { const e = editor.now!; return !!e.look && !e.look.problems.length && !e.checking && !e.failed && (e.isNew || copy(e) !== e.was); };

export async function check() {
  const mine = ++turn, e = editor.now!;
  Object.assign(e, { checking: true, failed: '' });
  let look: Look | null = null, failed = '';
  try { look = await call('POST', '/v1/training/plan/check', body()); } catch (error) { failed = why(error); }
  if (!editor.now || mine !== turn) return; // changed again, or closed
  Object.assign(editor.now, { checking: false, failed, look: look || editor.now.look });
}
function sheet() {
  openSheet('edit', { title: 'Change exercises', close: 'Cancel', onClose() {
    const left = editor.now!;
    editor.now = null;
    turn++;
    if (!left.saved && copy(left) !== left.was) ask({ title: 'Leave without saving?', body: 'Your workouts stay as they were.', yes: 'Leave', no: 'Keep changing', onNo() { editor.now = left; sheet(); check(); } });
  } });
}
// `workouts` are the ones they do now, or a draft they haven't started.
function openEdit(form: Form, workouts: NewWorkout[], label: string, isNew: boolean) {
  const lists = Object.fromEntries(workouts.map(w => [w.label, w.exercises.map(x => ({ id: x.exercise_id, sets: x.sets }))]));
  editor.now = { form: { ...form }, label, lists, names: Object.fromEntries(workouts.map(w => [w.label, w.name])), was: '', isNew, look: null, checking: false, failed: '' };
  editor.now.was = copy(editor.now);
  sheet();
  check();
}
export const changeWorkouts = () => openEdit(planAnswers(), data.training.solo.workouts, workout().label, false);
export const changeDraft = () => openEdit(plan.form!, plan.draft!.workouts, 'A', true);
export const editMinutes = (minutes: number) => { editor.now!.form.minutes = minutes; check(); };
const list = () => editor.now!.lists[editor.now!.label];
export const watchEdit = (id: string) => watch(list().map(shape), id);
export function moveEdit(id: string, dir: number) {
  const now = list(), at = now.findIndex(x => x.id === id), one = $state.snapshot(now[at]);
  now.splice(at, 1);
  now.splice(at + dir, 0, one);
  check();
}
export const setsEdit = (id: string, dir: number) => { list().find(x => x.id === id)!.sets += dir; check(); };
export function removeEdit(id: string) {
  editor.now!.lists[editor.now!.label] = list().filter(x => x.id !== id);
  check();
  toast(`${known(id).name} is out`);
}
export async function saveEdit() {
  const mine = editor.now!;
  await saveWorkouts(body(), mine.isNew ? 'Your new workouts are ready' : 'Your workouts are saved', () => { mine.saved = true; closeSheet('edit'); });
}

/* ---- Adding one ---- */
export const usesWords = (ex: Exercise) => listWords(data.catalogue.equipment.filter((e: any) => ex.equipment.includes(e.id)).map((e: any) => e.phrase)) || 'no equipment';
export const mainMuscles = (ex: Exercise) => listWords((ex.muscles || []).filter((m: any) => m.sets === 1).map((m: any) => data.catalogue.muscles?.find((x: any) => x.id === m.id)?.name.toLowerCase()).filter(Boolean));
export function canAdd() {
  const all = (editor.now?.look?.can_add[editor.now.label] || []).map(known), kinds = MOVES.filter(([id]) => all.some(ex => ex.movement === id));
  const kind = kinds.some(k => k[0] === editor.kind) ? editor.kind : kinds[0]?.[0];
  return { kinds, kind, list: all.filter(ex => ex.movement === kind) };
}
export const openAdd = () => { if (editor.now!.look) openSheet('add', { title: 'Add an exercise', close: 'Cancel', pop: true }); }; // otherwise still waiting for the list
export function addExercise(id: string) {
  list().push({ id, sets: FEWEST_SETS });
  closeSheet('add');
  check();
  toast(`${known(id).name} is last. Move it up if you like`);
}
// One they never want to see again goes from here too.
onHidden(({ id, hidden, replaced }) => {
  const e = editor.now;
  if (!e || !hidden) return;
  const swap = (lists: Record<string, Item[]>) => Object.fromEntries(Object.entries(lists).map(([label, items]) => {
    const use = replaced.find(r => r.label === label && r.exercise_id === id)?.use;
    return [label, items.flatMap(x => x.id !== id ? [x] : use && !items.some(o => o.id === use) ? [{ ...x, id: use }] : [])];
  }));
  const [lists, minutes] = JSON.parse(e.was);
  e.was = JSON.stringify([swap(lists), minutes]);
  e.lists = swap($state.snapshot(e.lists));
  check();
});
