// A small well done between partners: one tap for a workout, and no message. A workout you choose to send, and a meal you had together.
import { call, why } from './api';
import { allLogs, numbers, saveLog } from './meals.svelte';
import { data, save, saveCopies } from './store.svelte';
import { news } from './partner.svelte';
import type { Correction, MealLog } from './types';
import { toast } from './ui.svelte';

const later = (what: () => Promise<any>, then: () => void) => what().then(answer => { if (answer) data.notes = answer; then(); saveCopies(); }, error => toast(why(error)));

export const cheered = (id: string) => !!data.notes?.cheered.includes(id);
export const cheeredYou = (id: string) => !!data.notes?.cheers.some(c => c.workout_id === id);
export const shared = (id: string) => !!data.notes?.shared.includes(id);
export const newCheer = () => data.partner && data.notes?.cheers.find(c => !c.seen) || null;
export const newShare = () => data.partner && data.notes?.workouts[0] || null;

const seenIt = (id: string) => { if (news()?.id === id) { data.choices.seenTheirs = id; save(); } };
export const cheer = (id: string) => later(() => call('PUT', `/v1/partner/workouts/${id}/cheer`), () => { seenIt(id); toast(`${data.partner.name} will see your cheer`); });
export const shareWorkout = (id: string) => later(() => call('PUT', `/v1/workouts/${id}/share`), () => toast(`${data.partner.name} will see this workout`));
// Everything they sent has been looked at.
export const sawNotes = () => { const id = newShare()?.workout_id; return later(() => call('POST', '/v1/partner/notes/seen'), () => { if (id) seenIt(id); }); };

// Meals they say you had together. One you logged by yourself needs no answer, also before the API knows.
export const offers = () => data.partner ? (data.notes?.meals || []).filter(o => !allLogs().some(l => l.offer === o.id || !l.skipped && l.date === o.date && (o.time_id && l.time_id === o.time_id ? l.with || l.meal_id && l.meal_id === o.meal_id : !(o.time_id && l.time_id) && l.with && l.meal_id && l.meal_id === o.meal_id))) : [];
export const notNow = (id: string) => later(() => call('DELETE', `/v1/partner/notes/meals/${id}`), () => {});
export const askAgain = (id: string) => later(() => call('PUT', `/v1/partner/notes/meals/${id}`), () => {});
// Your partner put a plate you shared right, after your part of it went into your day.
export const corrections = () => data.partner && numbers() ? (data.notes?.corrections || []).filter(c => logOf(c) && !logOf(c)!.skipped && !allLogs().some(l => l.offer === c.id)) : [];
export const logOf = (c: Correction) => allLogs().find(l => l.id === c.log_id);
export function takeFigures(c: Correction) {
  saveLog({ ...$state.snapshot(logOf(c)!) as MealLog, ...c.figures, offer: c.id });
  toast('Your day has the new figures');
}
