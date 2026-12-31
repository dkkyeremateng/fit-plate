<script lang="ts" module>
  import { dayName, kitchenTimes, pickMeal, planned, shared } from '../core/meals.svelte';
  import { lower } from '../core/words';
  import { closeSheet, openSheet } from '../core/ui.svelte';
  const at = $state({ day: '', time: '' });
  export function openPicker(day: string, time: string) {
    Object.assign(at, { day, time });
    openSheet('picker', { title: `${dayName(day)}, ${lower(kitchenTimes().find(t => t.id === time)?.name || 'meal')}` });
  }
</script>

<script lang="ts">
  import { changing } from '../core/meals.svelte';
  import { data } from '../core/store.svelte';
  import { bestFirst, found } from '../meals/find';
  import MealCard from '../meals/MealCard.svelte';
  import { openOwn } from '../meals/own.svelte';
  import Find from '../parts/Find.svelte';
  let typed = $state('');
  const size = $derived(kitchenTimes().find(t => t.id === at.time)?.size || 'main'), now = $derived(planned(at.day, at.time)?.meal_id);
  const list = $derived(found(bestFirst(), typed)), right = $derived(list.filter(m => m.suits.includes(size))), rest = $derived(list.filter(m => !m.suits.includes(size)));
  async function use(meal: string | null) { if (await pickMeal(at.day, at.time, meal)) closeSheet('picker'); }
</script>

<button type="button" onclick={() => use(null)} disabled={changing.busy} class="btn">Pick one for me</button>
{#if shared()}<p class="sm muted">This changes the meal for you and {data.partner?.name}.</p>{/if}
<button type="button" onclick={() => openOwn('meal', null, use)} disabled={changing.busy} class="btn quiet">Add your own meal</button>
<Find label="Find a meal or a food" bind:value={typed} none={!list.length} />
<div class="pick-list">{#each right as meal (meal.id)}<MealCard {meal} {size} on={meal.id === now} go={() => use(meal.id)} />{/each}</div>
{#if rest.length}<div class="stack"><h3>Other meals</h3><div class="pick-list">{#each rest as meal (meal.id)}<MealCard {meal} on={meal.id === now} go={() => use(meal.id)} />{/each}</div></div>{/if}
