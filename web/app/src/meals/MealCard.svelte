<script lang="ts">
  import type { Meal, Size } from '../core/food.svelte';
  import { fullName, kcalWords, leftWords, plateFor, problemsOf, problemWord } from '../core/meals.svelte';
  import { upper } from '../core/words';
  import Dish from '../parts/Dish.svelte';
  import Icon from '../parts/Icon.svelte';
  import { tasteWord } from './tastes.svelte';
  let { meal, size, on = false, small = false, said = false, go }: { meal: Meal; size?: Size; on?: boolean; small?: boolean; said?: boolean; go: () => void } = $props();
  const plate = $derived(plateFor(meal, size)), problems = $derived(small ? [problemWord(meal.id)].filter(Boolean) : problemsOf(meal.id)), taste = $derived(said ? '' : tasteWord(meal.id)) // said: the heading over it says so;
</script>

<button type="button" onclick={go} aria-pressed={on} class="meal-card"><Dish id={meal.id} later />
  <span class="grow"><span class="b">{fullName(meal, plate?.side)}</span><br /><span class="sm muted">{upper([kcalWords(plate, meal, true), leftWords(meal.minutes)].filter(Boolean).join(', '))}</span>{#each problems as words (words)}<br /><span class="sm warn">{words}</span>{/each}{#if taste}<br /><span class="sm b">{taste}</span>{/if}</span>{#if on}<span class="tock"><Icon name="check" heavy={3.2} /></span>{/if}</button>
