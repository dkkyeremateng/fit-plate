// Opening one block of the day.
import { openBlock } from '../meals/picked.svelte';
import { seeDay, type Item } from './day.svelte';
export function openItem(x: Item, day: string) {
  seeDay(day);
  if (x.kind === 'extra') openBlock({ kind: 'extra', day, id: x.id }, x.log.time_name);
  else if (x.kind === 'meal') openBlock({ kind: 'meal', day, time: x.id }, x.name);
  else openBlock({ kind: 'workout', day }, 'Workout');
}
export function openFast(day: string) {
  seeDay(day);
  openBlock({ kind: 'fast', day }, 'Eating hours');
}
