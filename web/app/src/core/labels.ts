// How exercises, sets and amounts are written everywhere.
import { timed } from './session.svelte';
import type { Exercise } from './types';

interface Load { weight: number; reps: number }
const unitWords = (ex: Exercise) => timed(ex) ? 'seconds' : `reps${ex.per_side ? ` each ${ex.per_side}` : ''}`;
export const specLabel = (ex: Exercise) => `${ex.sets} × ${ex.rep_min === ex.rep_max ? ex.rep_min : `${ex.rep_min}–${ex.rep_max}`} ${unitWords(ex)}`;
// [{ weight, reps }] -> "10 kg × 12, 12, 11"
export function setsLabel(ex: Exercise, sets: Load[]) {
  const s = timed(ex) ? ' s' : '';
  if (ex.is_bodyweight) return sets.map(x => x.reps + s).join(', ');
  if (sets.every(x => x.weight === sets[0].weight)) return `${sets[0].weight} kg × ${sets.map(x => x.reps).join(', ')}`;
  return sets.map(x => `${x.weight} kg × ${x.reps}`).join(', ');
}
// One set on its own, where a bare number would say nothing.
export const setLabel = (ex: Exercise, set: Load) => `${setsLabel(ex, [set])}${ex.is_bodyweight && !timed(ex) ? ' reps' : ''}`;
export const fromAPI = (sets: { weight_kg: number | null; reps: number }[]): Load[] => sets.map(s => ({ weight: s.weight_kg ?? 0, reps: s.reps }));
export const amount = (ex: Exercise, x: { weight_kg?: number | null; reps?: number }, byWeight = !ex.is_bodyweight) => byWeight ? `${x.weight_kg} kg` : timed(ex) ? `${x.reps} seconds` : `${x.reps} reps`;
