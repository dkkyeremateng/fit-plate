<script lang="ts" module>
  import { canChangePot } from '../core/cooking.svelte';
  import { dayName, kitchenTimes, pickMeal, planned, shared } from '../core/meals.svelte';
  import { lower } from '../core/words';
  import { closeSheet, openSheet } from '../core/ui.svelte';
  const at = $state({ day: '', time: '', pot: false }); // pot: change every meal that comes out of it
  export function openPicker(day: string, time: string) {
    Object.assign(at, { day, time, pot: !!canChangePot(day, time) });
    openSheet('picker', { title: `${dayName(day)}, ${lower(kitchenTimes().find(t => t.id === time)?.name || 'meal')}` });
  }
</script>

<script lang="ts">
  import { changing, logged, myTimes } from '../core/meals.svelte';
  import { data } from '../core/store.svelte';
  import { openOut } from './Out.svelte';
  import { bestFirst, found } from '../meals/find';
  import MealCard from '../meals/MealCard.svelte';
  import { openOwn } from '../meals/own.svelte';
  import Choice from '../parts/Choice.svelte';
  import Find from '../parts/Find.svelte';
  import Icon from '../parts/Icon.svelte';
  let typed = $state('');
  const pot = $derived(canChangePot(at.day, at.time));
  const size = $derived(kitchenTimes().find(t => t.id === at.time)?.size || 'main'), now = $derived(planned(at.day, at.time)?.meal_id);
  const list = $derived(found(bestFirst(), typed)), right = $derived(list.filter(m => m.suits.includes(size))), rest = $derived(list.filter(m => !m.suits.includes(size)));
  async function use(meal: string | null) { if (await pickMeal(at.day, at.time, meal, !!pot && at.pot)) closeSheet('picker'); }
</script>

{#if pot}<Choice label="What to change" options={[[true, `All ${pot.uses.length} from this pot`], [false, 'Only this meal']]} value={at.pot} pick={v => { at.pot = v; }} look="page" />{/if}
<button type="button" onclick={() => use(null)} disabled={changing.busy} class="btn">Pick one for me</button>
{#if myTimes().some(t => t.id === at.time) && !logged(at.day, at.time)?.planned}<button type="button" onclick={() => { const { day, time } = at; closeSheet('picker'); openOut(day, time); }} class="btn quiet"><Icon name="out" />I'm eating out</button>{/if}
{#if shared()}<p class="sm muted">This changes the meal for you and {data.partner?.name}.</p>{/if}
<button type="button" onclick={() => openOwn('meal', null, use)} disabled={changing.busy} class="btn quiet">Add your own meal</button>
<Find label="Find a meal or a food" bind:value={typed} none={!list.length} />
<div class="pick-list">{#each right as meal (meal.id)}<MealCard {meal} {size} on={meal.id === now} go={() => use(meal.id)} />{/each}</div>
{#if rest.length}<div class="stack"><h3>Other meals</h3><div class="pick-list">{#each rest as meal (meal.id)}<MealCard {meal} on={meal.id === now} go={() => use(meal.id)} />{/each}</div></div>{/if}
