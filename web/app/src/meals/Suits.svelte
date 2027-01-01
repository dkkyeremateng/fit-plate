<script lang="ts">
  // The eating plans this meal suits. Worked out from what is in it, also for a meal of their own.
  import type { Meal } from '../core/food.svelte';
  import { howIn, plansToShow, suits } from './suits';
  let { meal }: { meal: Meal } = $props();
  const list = $derived(plansToShow().filter(p => suits(meal, p.id)));
</script>

{#if list.length}<div class="suits"><h3>Eating plans it suits</h3><ul>{#each list as p (p.id)}{const how = $derived(howIn(meal, p.id))}<li><b>{p.name}</b>{#if how}<span class="muted">, {how}</span>{/if}</li>{/each}</ul></div>{/if}
