// The first time someone does a lift, nobody knows their weight yet. After the first set we ask how it was,
// and the sets that are left change straight away. Then once more after each change, until it is about right.
import { doing, nextRow, setsOf, targetOf, timed, weightsOf, workout } from './session.svelte';
import { plural } from './words';
import type { Exercise, HowHeavy, Row, Tried } from './types';

const LIGHTER = 0.8, HEAVIER = 1.2, BIG_STEP = 1.4; // how far to go, and what is too far to go at once
const answered = (ex: Exercise, p: string): Tried | undefined => workout().tried?.[ex.id]?.[p];

// True while the question is open: from the set they answer about until the next one is done.
export function asks(ex: Exercise, p: string): boolean {
  const i = nextRow(ex, p), was = answered(ex, p);
  if (i < 1 || doing(ex, p).is_bodyweight || !targetOf(ex, p).target.weight_is_a_guess) return false;
  return was ? was.at === i - 1 || was.at === i - 2 && was.how !== 'right' : i === 1;
}
export const answerOf = (ex: Exercise, p: string) => { const was = answered(ex, p); return was?.at === nextRow(ex, p) - 1 ? was : null; };

// The nearest weight they really have on the way there. big: there is one, but it is too far off.
function weightAfter(ex: Exercise, p: string, weight: number, how: HowHeavy): { weight: number; big: boolean } | null {
  const step = doing(ex, p).equipment.includes('kettlebell') ? 4 : 0.5, aim = weight * (how === 'light' ? HEAVIER : LIGHTER), own = weightsOf(ex, p);
  const all = own.length ? own : Array.from({ length: 600 / step }, (_, n) => (n + 1) * step).filter(w => w <= 300);
  const there = all.filter(w => how === 'light' ? w > weight : w < weight);
  if (!there.length) return null;
  const near = there.reduce((a, b) => Math.abs(b - aim) < Math.abs(a - aim) ? b : a);
  return { weight: near, big: how === 'light' && near > weight * BIG_STEP };
}
// The weight can't change, so the reps do.
function repsAfter(ex: Exercise, p: string, reps: number, how: HowHeavy): number {
  const own = doing(ex, p), step = timed(own) ? 5 : 1;
  if (how === 'heavy') return Math.max(step, Math.floor(reps * 0.75 / step) * step);
  return reps < own.rep_max ? own.rep_max : Math.max(reps, Math.min(reps + 2 * step, own.rep_max + 5 * step));
}
const restore = (rows: Row[], { at, was }: Tried) => was.forEach((r, n) => { const row = rows[at + 1 + n]; if (row && !row.done) Object.assign(row, r); });

// Tapping the same answer again takes it back.
export function answer(ex: Exercise, p: string, how: HowHeavy) {
  const d = workout();
  (d.tried ||= {})[ex.id] ||= {};
  const all = d.tried[ex.id], rows = setsOf(ex, p), i = nextRow(ex, p), before = answerOf(ex, p);
  if (i < 1) return;
  if (before) { restore(rows, before); delete all[p]; }
  if (before?.how === how) return;
  const left = rows.slice(i), did = rows[i - 1].weight, own = doing(ex, p);
  const was = left.map(({ weight, reps, goal, own }) => ({ weight, reps, goal, own: !!own }));
  let note = 'Good. The weight stays the same.';
  if (how !== 'right') {
    const next = weightAfter(ex, p, did, how);
    if (next && !next.big) {
      left.forEach(r => { r.weight = next.weight; });
      note = `${next.weight} kg from the next set.`;
    } else {
      const reps = repsAfter(ex, p, left[0].reps, how), why = next ? 'The next weight up is a big step' : `That's your ${how === 'light' ? 'heaviest' : 'lightest'}`;
      // Fewer reps is also what they aim for, so doing them doesn't count as falling short.
      left.forEach(r => Object.assign(r, { weight: did, reps, own: true }, how === 'heavy' && { goal: Math.min(r.goal, reps) }));
      note = `${why}, so do ${plural(reps, timed(own) ? 'second' : 'rep')} instead.`;
    }
  } else left.forEach(r => { r.weight = did; });
  all[p] = { at: i - 1, how, was, note };
}
// The set they answered about isn't done after all.
export function forget(ex: Exercise, p: string, i: number) {
  const was = answered(ex, p);
  if (!was || i > was.at) return;
  restore(setsOf(ex, p), was);
  delete workout().tried![ex.id][p];
}
