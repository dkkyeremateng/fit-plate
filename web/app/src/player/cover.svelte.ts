// While everybody rests, the rest fills the screen. People can look under it to change the next set.
import { oneAtATime, hasLeft, lifterFor, lifters } from '../core/session.svelte';
import { rest } from '../core/timers.svelte';
import type { Exercise } from '../core/types';

const under = $state({ nth: 0 }); // the rest somebody looked under
export const lookUnder = (yes: boolean) => { under.nth = yes ? rest.nth : 0; };
// Who can lift now. With one pair of dumbbells, that is one person at a time.
export const liftingNow = (ex: Exercise) => (oneAtATime(ex) ? [lifterFor(ex)] : lifters()).filter(p => hasLeft(ex, p));
export const restCovers = (ex: Exercise) => rest.on && under.nth !== rest.nth && liftingNow(ex).every(p => rest.who.has(p));
export const restShare = () => Math.max(0, rest.left / rest.total);
