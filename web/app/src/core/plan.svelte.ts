// Your plan: offers of new workouts, the questions they are made from, and a look at them before anything changes.
// The API makes the workouts and says when to offer them.
import { call, why } from './api';
import { data, saveCopies, signedInAs } from './store.svelte';
import { changeMe, sync } from './sync.svelte';
import { ask, closeSheet, nameSheet, openSheet, openTab, toast, ui } from './ui.svelte';
import { listWords, plural } from './words';
import { watch } from './watch.svelte';
import { onGear, offerWith } from './gear.svelte';
import { known, newPlan, underWay } from './session.svelte';
import { onHidden } from './notes.svelte';
import type { Exercise } from './types';

export const GOALS: [string, string][] = [['get_stronger', 'Get stronger'], ['lose_weight', 'Lose weight'], ['stay_fit', 'Stay fit']];
export const LEVELS: [string, string][] = [['new', 'New'], ['some', 'Some'], ['regular', 'Regular']];
export const LEAVE_OUT: [string, string][] = [['lunge', 'Lunges'], ['overhead', 'Overhead moves'], ['floor', 'Getting on the floor']];
export const CARE = "Stop if anything hurts. Check with a clinician first if you're pregnant, gave birth recently, have a health condition, or are coming back after a long break.";

export interface Form { goal: string; minutes: number; workouts_a_week: number; leave_out: string[]; experience: string; bodyweight_only: boolean }
export interface NewWorkout { label: string; name: string; minutes: number; exercises: { exercise_id: string; sets: number; is_new?: boolean }[] }
interface Made { turn: number; new_exercises: number; workouts: NewWorkout[] }
// form: the answers. draft: new workouts waiting for a yes. setupFor: whose first workouts these are.
export const plan = $state<{ form: Form | null; draft: Made | null; setupFor: string | null; busy: boolean }>({ form: null, draft: null, setupFor: null, busy: false });

const gearWords = (ids: string[]) => listWords(data.catalogue.equipment.filter((e: any) => ids.includes(e.id)).map((e: any) => e.phrase || e.short_name.toLowerCase())) || 'no equipment';
export const levelName = (id: string) => LEVELS.find(l => l[0] === id)![1];
export const goalName = (id: string) => GOALS.find(g => g[0] === id)?.[1];

export function offerWords({ kind, equipment, exercises }: any) {
  if (kind === 'equipment_removed') return `${plural(exercises.length, 'exercise')} in your workouts ${exercises.length === 1 ? 'needs' : 'need'} ${gearWords(equipment)}, which you no longer have.`;
  return `You added ${gearWords(equipment)}. Do you want workouts that use ${equipment.length === 1 && equipment[0] !== 'dumbbells' ? 'it' : 'them'}?`;
}
// Straight after changing equipment. "Not now" leaves the offer on the page.
offerWith(() => {
  const offer = data.plan?.offer;
  if (offer && offer.kind !== 'six_weeks') ask({ title: 'Make new workouts?', body: offerWords(offer), yes: 'Make new ones', no: 'Not now', onYes: () => { closeSheet('account'); openPlan(true); } });
});

export const inDraft = (label: string): Exercise[] => plan.draft!.workouts.find(w => w.label === label)!.exercises.map(x => ({ ...known(x.exercise_id), ...x }));
export const watchNew = (label: string, id: string) => watch(inDraft(label), id);
const named = () => { nameSheet('plan', plan.draft ? 'Your new workouts' : 'Your plan'); };
onGear(() => { if (plan.form) { plan.draft = null; named(); } });
onHidden(({ hidden }) => { if (plan.draft && hidden) makePlan('usual'); });

// The answers behind the workouts they do now.
export function planAnswers(): Form {
  const { goal, minutes, workouts_a_week, leave_out, bodyweight_only } = data.plan;
  return { goal, minutes, workouts_a_week, leave_out: [...leave_out], experience: data.me!.experience, bodyweight_only: !!bodyweight_only };
}
export function openPlan(now = false) {
  Object.assign(plan, { setupFor: null, form: planAnswers(), draft: null });
  openSheet('plan', { title: 'Your plan', close: 'Done', onClose() { plan.form = plan.draft = null; } });
  if (now) makePlan('usual');
}
export function freshPlan() {
  const next = data.plan.offer.next_experience;
  openPlan();
  if (next) plan.form!.experience = next;
  makePlan('fresh');
}
export const leaveOut = (id: string) => { const f = plan.form!; f.leave_out = f.leave_out.includes(id) ? f.leave_out.filter(x => x !== id) : [...f.leave_out, id]; };
// About the person and not only the next workouts, so it is saved at once. A new account saves it with its first workouts.
export function pickLevel(experience: string) {
  plan.form!.experience = experience;
  if (!plan.setupFor) changeMe({ experience });
}
export const editPlan = () => { plan.draft = null; named(); };

// One request at a time. The sheet may have been closed before the answer comes.
async function request(work: () => Promise<void>) {
  if (plan.busy) return;
  plan.busy = true;
  try { await work(); } catch (error) { toast(why(error)); }
  plan.busy = false;
}
export const makePlan = (kind: 'usual' | 'fresh' | 'another') => request(async () => {
  const asked = plan.form, was = plan.draft?.turn ?? 0;
  const made = await call('POST', '/v1/training/plan/drafts', { ...asked, kind, turn: kind === 'another' ? was : 0 });
  if (plan.form !== asked) return;
  if (kind === 'another' && made.turn === was) return toast('No other workouts fit these answers');
  plan.draft = made;
  named();
});
async function changed(words: string) {
  newPlan();
  data.stale = true;
  saveCopies();
  await sync();
  closeSheet('plan');
  toast(underWay() ? `${words}. They start after this one` : words);
}
// `body` has the answers and both workouts. `done` runs once they are saved.
export const saveWorkouts = (body: any, words: string, done?: () => void) => request(async () => {
  const { experience } = body;
  data.plan = await call('PUT', '/v1/training/plan', body);
  Object.assign(data.me!, { experience, set_up: true });
  if (data.mePatch?.experience) data.mePatch.experience = experience; // chosen earlier and not sent yet
  done?.();
  const first = !!plan.setupFor;
  if (first) Object.assign(plan, { form: null, draft: null, setupFor: null });
  await changed(words);
  if (ui.tab !== 'workout') openTab(first ? 'today' : 'workout');
});
const saveDraft = (words: string) => saveWorkouts({ ...plan.form, workouts: plan.draft!.workouts.map(w => ({ label: w.label, exercises: w.exercises.map(x => ({ exercise_id: x.exercise_id, sets: x.sets })) })) }, words);
export const usePlan = () => saveDraft('Your new workouts are ready');
export const dropPlan = () => ask({
  title: 'Go back to the standard workouts?', body: 'Your history and weights stay. You can make a plan again at any time.', yes: 'Go back', no: 'Keep my plan',
  onYes: () => request(async () => {
    await call('DELETE', '/v1/training/plan');
    await changed('The standard workouts are back');
  })
});
export const usualPlan = () => request(async () => {
  await call('POST', '/v1/training/plan/usual');
  signedInAs(await call('GET', '/v1/me')); // the experience from before is back too
  await changed('Your usual workouts are back');
});
export const keepPlan = (offer: string) => request(async () => {
  await call('POST', '/v1/training/plan/keep', { offer });
  data.plan.offer = null;
  saveCopies();
});

/* ---- The first workouts ---- The same questions, as part of the first steps of a new account. */
export function startSetupPlan() {
  if (plan.setupFor !== data.me!.id) Object.assign(plan, { form: planAnswers(), draft: null, setupFor: data.me!.id });
}
export const looking = () => !!plan.setupFor && !!plan.draft;
export const useSetupPlan = () => saveDraft("You're all set");
