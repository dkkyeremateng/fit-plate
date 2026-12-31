<script lang="ts">
  import type { Meal, Size } from '../core/food.svelte';
  import { fullName, kcalWords, leftWords, plateFor, problemsOf, problemWord } from '../core/meals.svelte';
  import { upper } from '../core/words';
  import Dish from '../parts/Dish.svelte';
  import Icon from '../parts/Icon.svelte';
  let { meal, size, on = false, small = false, go }: { meal: Meal; size?: Size; on?: boolean; small?: boolean; go: () => void } = $props();
  const plate = $derived(plateFor(meal, size)), problems = $derived(small ? [problemWord(meal.id)].filter(Boolean) : problemsOf(meal.id));
</script>

<button type="button" onclick={go} aria-pressed={on} class="meal-card"><Dish id={meal.id} later />
  <span class="grow"><span class="b">{fullName(meal, plate?.side)}</span><br /><span class="sm muted">{upper([kcalWords(plate, meal, true), leftWords(meal.minutes)].filter(Boolean).join(', '))}</span>{#each problems as words (words)}<br /><span class="sm warn">{words}</span>{/each}</span>{#if on}<span class="tock"><Icon name="check" heavy={3.2} /></span>{/if}</button>
