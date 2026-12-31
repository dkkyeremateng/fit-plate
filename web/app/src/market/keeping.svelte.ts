// The two pop-ups of the market: how long food lasts, and the kitchen basics.
import { foodOf, type Food } from '../core/food.svelte';
import { nameSheet, openSheet } from '../core/ui.svelte';
import { tick } from 'svelte';

export const keeping = $state<{ id: string | null; fromAll: boolean }>({ id: null, fromAll: false });
export const plainName = (food?: Food) => food?.name.replace(/ \(.*\)$/, '') || '';
const titleOf = (id: string | null) => id ? plainName(foodOf(id)) : 'How long food lasts';
export function openKeep(id: string | null = null) {
  Object.assign(keeping, { id, fromAll: false });
  openSheet('keep', { title: titleOf(id), pop: true });
}
// From the list of all foods to one of them, and back to where you were.
export function seeFood(id: string | null) {
  const from = keeping.id;
  Object.assign(keeping, { id, fromAll: !!id });
  nameSheet('keep', titleOf(id));
  tick().then(() => {
    const row = id ? null : document.querySelector<HTMLElement>(`#keep [data-food="${from}"]`);
    row?.scrollIntoView({ block: 'center' });
    row?.focus({ preventScroll: true });
    if (!row) { document.getElementById('keep')?.scrollTo(0, 0); document.querySelector<HTMLElement>('#keep .sheet-head .link')?.focus({ preventScroll: true }); }
  });
}
export const openStock = () => openSheet('stock', { title: 'What you have at home', pop: true });
export const openBasics = () => openSheet('basics', { title: 'Kitchen basics', pop: true });
