// Whose progress is on show: the two of you, just you, or just your partner.
import { data } from '../core/store.svelte';
import { openTab } from '../core/ui.svelte';
export type Whose = 'us' | 'me' | 'partner';
export type Part = 'body' | 'training' | 'food'; // your own page on a phone, one part at a time
const at = $state<{ who: Whose }>({ who: 'us' });
export const part = $state<{ now: Part }>({ now: 'body' });
export const whose = (): Whose => data.partner ? at.who : 'me';
export const show = (who: Whose) => { at.who = who; };
export const openWhose = (who: Whose) => { at.who = who; openTab('progress'); };
