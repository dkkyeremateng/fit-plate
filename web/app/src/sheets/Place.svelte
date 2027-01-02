<script lang="ts" module>
  // Puts one meal in the week, from its own page: which day, and in place of what.
  import { mealOf } from '../core/food.svelte';
  import { closeSheet, openSheet } from '../core/ui.svelte';
  const at = $state({ id: '', day: '' });
  export function openPlace(id: string) {
    Object.assign(at, { id, day: weeksLeft()[0] || '' });
    openSheet('place', { title: 'Put it in my week', pop: true });
  }
</script>

<script lang="ts">
  import { changing, dayName, logged, myTimes, pickMeal, planned, shared, weeksLeft } from '../core/meals.svelte';
  import { lowerDay } from '../core/cooking.svelte';
  import { data } from '../core/store.svelte';
  import { onlyOnce } from '../core/ui.svelte';
  import { lower } from '../core/words';
  import Dish from '../parts/Dish.svelte';
  const meal = $derived(mealOf(at.id)), days = $derived([...new Set(weeksLeft())]), times = $derived(myTimes().filter(t => !logged(at.day, t.id) && !planned(at.day, t.id)?.out));
  async function use(time: string, name: string) {
    if (!await pickMeal(at.day, time, at.id, false, `${meal!.short_name} is ${lowerDay(at.day)}'s ${lower(name)} now`)) return;
    closeSheet('place');
    onlyOnce();
  }
</script>

{#if meal}<p><b>{meal.short_name}</b> takes the place of the meal you tap{shared() ? `, for you and ${data.partner?.name}` : ''}.</p>
  {#if days.length}<label class="field-l">Which day<select bind:value={at.day} class="input">{#each days as day (day)}<option value={day}>{dayName(day)}</option>{/each}</select></label>
    {#if times.length}<div class="rule">{#each times as t (t.id)}{const now = $derived(mealOf(planned(at.day, t.id)?.meal_id))}
      <button type="button" onclick={() => use(t.id, t.name)} disabled={changing.busy || now?.id === at.id} class="own-item">{#if now}<Dish id={now.id} />{:else}<Dish />{/if}<span class="grow"><span class="b">{t.name}</span><br /><span class="sm muted">{now?.id === at.id ? 'It is here already' : now ? `Now ${now.short_name}` : 'Nothing planned'}</span></span></button>{/each}</div>
    {:else}<p class="muted">Every meal of this day is logged, or you are eating out.</p>{/if}
  {:else}<p class="muted">There is no week planned yet.</p>{/if}{/if}
