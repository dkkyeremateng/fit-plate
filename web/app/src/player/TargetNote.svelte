<script lang="ts">
  // What changed in the target since last time, before the first set.
  import { amount } from '../core/labels';
  import { isMe, setsOf, targetOf } from '../core/session.svelte';
  import type { Exercise } from '../core/types';
  import { answerEasier, undoIncrease } from '../core/workout.svelte';
  let { ex, p }: { ex: Exercise; p: string } = $props();
  const target = $derived(isMe(p) && !setsOf(ex, p).some(r => r.done) ? targetOf(ex, p).target : null);
  const from = $derived(target?.increase?.from as { weight_kg: number | null; reps: number }[] | undefined);
  const least = (list: (number | null)[]) => Math.min(...list.map(n => n ?? 0));
</script>

{#if target?.easier_offer}
  <div class="note stack" style="gap:12px">
    <p class="b">{target.easier_offer.after_one_workout ? 'Last time was hard and you fell short of the target.' : 'You fell short of the target two workouts running.'} Try {amount(ex, target.easier_offer.to)} for now?</p>
    <div class="pair"><button type="button" onclick={() => answerEasier(ex.id, false)} class="btn light">Keep {ex.is_bodyweight ? amount(ex, { reps: target.target_reps }) : `${target.sets[0].weight_kg} kg`}</button><button type="button" onclick={() => answerEasier(ex.id, true)} class="btn">Use {amount(ex, target.easier_offer.to)}</button></div>
  </div>
{:else if target?.increase && from}
  <div class="note good split slim"><p>Up from {amount(ex, { weight_kg: least(from.map(x => x.weight_kg)), reps: least(from.map(x => x.reps)) }, from.some(x => x.weight_kg !== target.increase!.to.weight_kg))}</p>
    <button type="button" onclick={() => undoIncrease(ex.id)} aria-label="Undo the increase for {ex.name}" class="link">Undo</button></div>
{/if}
