// What is open: a meal of a day, something extra they had, a meal from the library, the eating hours or a workout. A sheet on a phone, the panel at the side on a computer.
import { wide } from '../core/wide.svelte';
import { seeMealDay } from '../core/meals.svelte';
import { openSheet } from '../core/ui.svelte';

export type Picked = { kind: 'meal'; day: string; time: string } | { kind: 'extra'; day: string; id: string } | { kind: 'library'; id: string } | { kind: 'fast'; day: string } | { kind: 'workout'; day: string };
export const picked = $state<{ now: Picked | null; view: 'plate' | 'cook' }>({ now: null, view: 'plate' });
const TONE = { meal: 'tang', extra: 'tang', library: 'tang', fast: 'night', workout: 'sky' };
export const toneOf = (kind: Picked['kind']) => TONE[kind];
export const isPicked = (x: Picked) => { const now = picked.now; return !!now && JSON.stringify(now) === JSON.stringify(x); };
// `still`: on a phone the page under it stays on the day it shows.
export function openBlock(what: Picked, title: string, still = false) {
  picked.now = what;
  if ((what.kind === 'meal' || what.kind === 'extra') && (wide.current || !still)) seeMealDay(what.day);
  if (!wide.current) openSheet('block', { title, tone: TONE[what.kind], onClose() { picked.now = null; } });
}
