// A small well done between partners: one tap for a workout, and no message. And a workout you choose to send.
import { call, why } from './api';
import { data, save, saveCopies } from './store.svelte';
import { news } from './partner.svelte';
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
