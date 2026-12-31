<script lang="ts">
  // What to cook on a day for more than that day, and what to take out of the freezer for the next one.
  import { cookedOn, potSize, thawFor } from '../core/cooking.svelte';
  import { mealOf } from '../core/food.svelte';
  import { dayName, shared } from '../core/meals.svelte';
  import { addDays, today } from '../core/store.svelte';
  import type { Pot } from '../core/types';
  import { openTab } from '../core/ui.svelte';
  import { wide } from '../core/wide.svelte';
  import { listWords } from '../core/words';
  import Dish from '../parts/Dish.svelte';
  import Icon from '../parts/Icon.svelte';
  import { openBlock, picked } from './picked.svelte';
  let { day }: { day: string } = $props();
  const pots = $derived(day >= today() ? cookedOn(day) : []), thaw = $derived(day >= today() ? thawFor(addDays(day, 1)) : []), here = $derived(day === today());
  function open(p: Pot) {
    if (wide.current) openTab('meals');
    picked.view = 'cook';
    openBlock({ kind: 'meal', day: p.uses[0].date, time: p.uses[0].time_id }, 'Cook', true);
  }
</script>

{#if pots.length || thaw.length}<section class="cook-card">
  {#if pots.length}<h3>{here ? 'Cook today' : `Cook on ${dayName(day).replace('Next ', '')}`}</h3>
    <ul class="rule">{#each pots as p (p.meal_id)}{const name = $derived(mealOf(p.meal_id)?.short_name || 'A meal')}<li><button type="button" onclick={() => open(p)} class="cook-row"><Dish id={p.meal_id} /><span class="grow"><b>{name}</b><span class="sm">{shared() ? `${potSize(p)} for both of you` : `Enough for ${potSize(p)}`}</span></span><Icon name="right" look="end" /></button></li>{/each}</ul>{/if}
  {#if thaw.length}<p class="thaw"><b>{here ? 'Tonight' : 'In the evening'}:</b> move {listWords(thaw.map(p => mealOf(p.meal_id)?.short_name || 'tomorrow\'s meal'))} from the freezer to the fridge, for {here ? 'tomorrow' : 'the next day'}.</p>{/if}
</section>{/if}
