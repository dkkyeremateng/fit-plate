// The first steps of a new account: equipment, a few questions, and a look at the workouts they make.
// It ends when the first workouts are saved. Someone who leaves halfway starts here again, with the equipment they saved.
import { data } from './store.svelte';
import { sync } from './sync.svelte';
import { openSheet, toTop } from './ui.svelte';
import { sendGear, startGear } from './gear.svelte';
import { editPlan, looking, startSetupPlan, useSetupPlan } from './plan.svelte';
import { installed, iphone } from './reminders.svelte';

export const inSetup = () => data.me?.set_up === false;
export const TITLES = ['Your equipment', 'Your training', 'Your workouts'];
const at = $state<{ past: string | null; asked: string | null; busy: boolean }>({ past: null, asked: null, busy: false }); // past: whose equipment is saved
export const setupAt = () => !inSetup() || at.past !== data.me!.id ? 0 : looking() ? 2 : 1;
export const setupReady = () => data.gear && data.catalogue && data.plan;
export const beginGear = () => { if (at.asked !== data.me!.id) { at.asked = data.me!.id; startGear(); } };

async function once(work: () => Promise<void>) {
  if (at.busy) return;
  at.busy = true;
  await work();
  at.busy = false;
}
const moved = () => { toTop(); setTimeout(() => document.getElementById('page-title')?.focus({ preventScroll: true })); };
export const setupGear = () => once(async () => {
  if (!await sendGear()) return;
  startSetupPlan();
  at.past = data.me!.id;
  moved();
  sync();
});
export function setupBack() {
  if (looking()) editPlan(); else at.past = null;
  moved();
}
export const finishSetup = () => once(async () => {
  await useSetupPlan();
  if (!inSetup() && !installed && (iphone || /Android/.test(navigator.userAgent))) openSheet('install', { title: 'Put FitPlate on your phone', close: 'Done' });
});
