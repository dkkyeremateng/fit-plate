// Your equipment: what you own, and the weights you can load.
import { call, why } from './api';
import { data, saveCopies } from './store.svelte';
import { sync } from './sync.svelte';
import { closeSheet, isOpen, openSheet, sheetCount, toast } from './ui.svelte';

export type Kind = 'any' | 'fixed' | 'plates';
interface Answers { items: string[]; kind: Kind; fixed: string; bells: string; bar: string; ends: string; plates: { kg: string; n: string }[]; error: string }
const text = (n: unknown) => `${n ?? ''}`;
// What is being changed. Boxes keep what was typed, so nothing jumps while someone types.
export const gear = $state<Answers>({ items: [], kind: 'any', fixed: '', bells: '', bar: '', ends: '4', plates: [], error: '' });

const listeners: (() => void)[] = [];
export const onGear = (fn: () => void) => { listeners.push(fn); };
let offer = () => {};
export const offerWith = (fn: () => void) => { offer = fn; };

export function startGear() {
  const g = data.gear;
  Object.assign(gear, {
    items: [...g.items], kind: g.plates ? 'plates' : g.dumbbell_weights_kg.length ? 'fixed' : 'any', fixed: g.plates ? '' : g.dumbbell_weights_kg.join(', '), bells: g.kettlebell_weights_kg.join(', '),
    bar: text(g.plates?.bar_kg), ends: text(g.plates?.max_per_end ?? 4), plates: g.plates?.plates.map((p: any) => ({ kg: text(p.plate_kg), n: text(p.quantity) })) || [{ kg: '', n: '' }], error: ''
  });
}
export function openGear() {
  startGear();
  openSheet('gear', { title: 'Your equipment', close: 'Cancel', pop: true });
}
export const ownGear = () => data.catalogue.equipment.filter((e: any) => data.gear.items.includes(e.id));
export const toggleItem = (id: string) => { gear.items = gear.items.includes(id) ? gear.items.filter(x => x !== id) : [...gear.items, id]; };
export const dropPlate = (i: number) => { gear.plates.splice(i, 1); if (!gear.plates.length) gear.plates.push({ kg: '', n: '' }); };

// "5, 7.5 and 10" -> [5, 7.5, 10]. null when something isn't a number.
function numbers(words: string) {
  const list = words.split(/[\s,;]+|and/).filter(Boolean).map(Number);
  return list.every(n => n > 0) ? list : null;
}
// Checks and saves it. False when something is wrong, which then shows under the answers.
export async function sendGear() {
  const wrong = (words: string) => { gear.error = words; return false; };
  gear.error = '';
  const body: any = { items: $state.snapshot(gear.items) }, fixed = numbers(gear.fixed), bells = numbers(gear.bells);
  if (gear.items.includes('dumbbells') && gear.kind === 'fixed') {
    if (!fixed?.length) return wrong('List the dumbbell weights you have, such as 5, 7.5, 10.');
    body.dumbbell_weights_kg = fixed;
  }
  if (gear.items.includes('dumbbells') && gear.kind === 'plates') {
    const plates = gear.plates.filter(p => p.kg || p.n || Number.isNaN(p.kg) || Number.isNaN(p.n));
    if (!(+(gear.bar || -1) >= 0) || !(+gear.ends > 0) || !plates.length || plates.some(p => !(+p.kg > 0) || !(+p.n > 0) || +p.n % 1)) return wrong('Fill in the bar, and the size and number of each plate.');
    body.plates = { bar_kg: +gear.bar, max_per_end: Math.round(+gear.ends), plates: plates.map(p => ({ plate_kg: +p.kg, quantity: +p.n })) };
  }
  if (gear.items.includes('kettlebell')) {
    if (!bells) return wrong('List the kettlebell weights you have, such as 8, 12, 16.');
    body.kettlebell_weights_kg = bells;
  }
  try {
    data.gear = await call('PUT', '/v1/me/equipment', body);
  } catch (error) { return wrong(why(error)); }
  data.stale = true;
  saveCopies();
  return true;
}
export async function saveGear() {
  if (!await sendGear()) return;
  closeSheet('gear');
  listeners.forEach(fn => fn());
  toast(data.draft ? 'Equipment saved. It counts from your next workout' : 'Equipment saved');
  await sync();
  if (!sheetCount() || !isOpen('plan')) offer();
}
