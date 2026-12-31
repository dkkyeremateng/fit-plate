// The day on show on Today. It goes back to today by itself after midnight.
import { today } from '../core/store.svelte';
const at = $state<{ day: string; on: string }>({ day: '', on: '' });
export const viewed = () => at.on === today() ? at.day : today();
export const seeDay = (day: string) => { Object.assign(at, { day, on: today() }); };
