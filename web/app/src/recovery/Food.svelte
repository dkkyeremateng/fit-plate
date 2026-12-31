<script lang="ts">
  import { goMeals, numbers, platesOn, ready, total } from '../core/meals.svelte';
  import { today } from '../core/store.svelte';
  import Icon from '../parts/Icon.svelte';
  const protein = $derived(ready() && numbers() ? total(platesOn(today()), 'protein_g') : 0);
</script>

{#if ready()}<button type="button" onclick={goMeals} class="rec-food"><span class="go-pic"><Icon name="meals" /></span><span class="grow"><b>{protein ? `${protein} g of protein in today's meals` : "See today's meals"}</b><br /><span class="sm">Your muscles use protein to repair</span></span><Icon name="right" look="end" /></button>{/if}
