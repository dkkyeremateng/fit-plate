// Opening one block of the day.
import { openBlock } from '../meals/picked.svelte';
import { editLog } from '../sheets/Log.svelte';
import { seeDay, type Item } from './day.svelte';
export function openItem(x: Item, day: string) {
  if (x.kind === 'extra') return editLog(x.log);
  seeDay(day);
  if (x.kind === 'meal') openBlock({ kind: 'meal', day, time: x.id }, x.name); else openBlock({ kind: 'workout', day }, 'Workout');
}
export function openFast(day: string) {
  seeDay(day);
  openBlock({ kind: 'fast', day }, 'Eating hours');
}
