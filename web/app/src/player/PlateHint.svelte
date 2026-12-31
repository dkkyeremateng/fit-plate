<script lang="ts">
  // Which plates go on, when the dumbbells take plates.
  import { doing, platesFor } from '../core/session.svelte';
  import type { Exercise } from '../core/types';
  import { plateArt } from '../figures/art';
  let { ex, p, weight }: { ex: Exercise; p: string; weight: number } = $props();
  const end = $derived(platesFor(ex, p, weight));
</script>

{#if end}
  <div data-plates class="split" style="justify-content:flex-start">{@html plateArt(end)}<p class="sm"><b>{end.length ? `${end.join(' + ')} kg on each end` : 'No plates, just the bar'}</b><br /><span class="muted">{doing(ex, p).one_dumbbell ? 'One dumbbell' : 'Both dumbbells the same'}</span></p></div>
{/if}
