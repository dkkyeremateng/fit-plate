<script lang="ts">
  // Why something can't be chosen, and the answer that would settle it.
  import { bring } from '../core/ui.svelte';
  import { changing } from '../core/meals.svelte';
  import { food, goStep, saveYear, type Blocked } from './food.svelte';
  import NumInput from '../parts/NumInput.svelte';
  let { by }: { by: Blocked } = $props();
  let year = $state<number | null>(null);
</script>

<div role="alert" class="note stack" style="gap:12px"><p>{by.words}</p>
  {#if by.ask === 'health'}<button type="button" onclick={() => { if (food.now!.step >= 0) goStep(0); else bring('#food-health', 'start'); }} class="btn quiet">Go to the health question</button>
  {:else if by.ask === 'year'}<form onsubmit={event => { event.preventDefault(); saveYear(year); }} novalidate class="input-row"><NumInput whole autocomplete="bday-year" aria-label="The year you were born" placeholder="1990" bind:value={year} class="input" /><button type="submit" disabled={changing.busy} class="btn">Save</button></form>{/if}</div>
