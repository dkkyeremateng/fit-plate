<script lang="ts">
  // Every set of the exercise in a row. Done ones can be opened again.
  import { setsLabel } from '../core/labels';
  import { doing, nextRow, setsOf, timed, together } from '../core/session.svelte';
  import type { Exercise, Row } from '../core/types';
  import { undoSet } from '../core/workout.svelte';
  import Icon from '../parts/Icon.svelte';
  let { ex, p }: { ex: Exercise; p: string } = $props();
  const own = $derived(doing(ex, p)), rows = $derived(setsOf(ex, p)), now = $derived(nextRow(ex, p));
  const short = (r: Row) => own.is_bodyweight ? `${r.reps}${timed(own) ? ' s' : ''}` : `${r.weight} × ${r.reps}`;
</script>

<div class="p-sets">
  {#each rows as row, i (i)}
    {#if row.done}<button type="button" onclick={() => undoSet(ex.id, i, p)} aria-label="Set {i + 1} done, {setsLabel(own, [row])}. Tap to change it" class="p-set done"><Icon name="check" heavy={3.2} /><span>{short(row)}</span></button>
    {:else}<div class={['p-set', { now: i === now }]}>{rows.length < 5 && !together() ? `Set ${i + 1}` : i + 1}</div>{/if}
  {/each}
</div>
