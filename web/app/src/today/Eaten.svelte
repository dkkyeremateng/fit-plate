<script lang="ts">
  // What today's meals come to so far, in one line. Nothing for who doesn't want figures, or shouldn't get them.
  import { logsOn, numbers, ready, seeMealDay, target, total } from '../core/meals.svelte';
  import { today } from '../core/store.svelte';
  import { openTab } from '../core/ui.svelte';
  import Icon from '../parts/Icon.svelte';
  const had = $derived(ready() ? logsOn(today()) : []), kcal = $derived(total(had, 'kcal')), protein = $derived(total(had, 'protein_g'));
</script>

{#if ready() && numbers() && (kcal || protein)}<button type="button" onclick={() => { seeMealDay(today()); openTab('meals'); }} class="eaten"><Icon name="meals" /><span class="grow"><b class="tab">{kcal}</b>{target() ? ` of ${target()}` : ''} kcal, <b class="tab">{protein} g</b> protein</span><Icon name="right" look="end" /></button>{/if}
