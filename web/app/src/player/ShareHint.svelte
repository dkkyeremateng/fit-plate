<script lang="ts">
  // How two people share one pair of dumbbells for this exercise.
  import { hasLeft, lifterFor, nameOf, other, setsOf, sharing } from '../core/session.svelte';
  import type { Exercise } from '../core/types';
  let { ex }: { ex: Exercise } = $props();
  const words = $derived.by(() => {
    const style = sharing(ex);
    if (!style || style === 'turns') return '';
    if (style === 'each') return `${ex.equipment.includes('dumbbells') ? 'Take one dumbbell each. ' : ''}${ex.equipment.includes('chair') ? 'With one chair, take turns set by set.' : 'Lift at the same time.'}`;
    const first = lifterFor(ex), next = other(first);
    return hasLeft(ex, next) ? `${nameOf(first)} does all ${setsOf(ex, first).length} sets, then you change the plates for ${nameOf(next)}.` : `${nameOf(next)} has finished. Now it's ${nameOf(first)}'s turn.`;
  });
</script>

{#if words}<p data-share class="note info b">{words}</p>{/if}
