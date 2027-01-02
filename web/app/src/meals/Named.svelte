<script lang="ts">
  // What was it? One box: the meals with that name show under it with their pictures, and without one the words are the name.
  import { tick } from 'svelte';
  import { library, mealOf, type Size } from '../core/food.svelte';
  import { plateFor, fullName, kcalWords } from '../core/meals.svelte';
  import { upper } from '../core/words';
  import Dish from '../parts/Dish.svelte';
  import { named } from './find';
  import MealCard from './MealCard.svelte';
  // id: the meal that was chosen. size: of the portion at that time. typing: they are looking for one. typed: they changed the words.
  let { id = $bindable(), name = $bindable(), size, typing = $bindable(false), typed, chosen }: { id: string; name: string; size?: Size; typing?: boolean; typed: () => void; chosen: () => void } = $props();
  let box = $state<HTMLInputElement>(), all = $state(false);
  const meal = $derived(mealOf(id)), plate = $derived(meal && plateFor(meal, size));
  const hits = $derived(typing && name.trim().length > 1 ? named(library()!.meals, name).slice(0, 4) : all ? named(library()!.meals, '') : []);
  function choose(meal: string) { id = meal; name = ''; typing = all = false; chosen(); }
  async function back() { id = ''; await tick(); box?.focus(); }
</script>

{#if meal}<div class="own-item"><Dish id={meal.id} /><span class="grow"><span class="b">{fullName(meal, plate?.side)}</span>{#if kcalWords(plate, meal, true)}<br /><span class="sm muted">{upper(kcalWords(plate, meal, true))}</span>{/if}</span><button type="button" onclick={back} aria-label="Choose something else than {meal.short_name}" class="chip">Change</button></div>
{:else}<div class="stack" style="gap:4px"><label class="field-l">What was it?<input bind:this={box} bind:value={name} oninput={() => { typing = true; typed(); }} data-field="name" maxlength="60" autocomplete="off" placeholder="Jollof and chicken, for example" class="input" /></label>
  {#if hits.length}<div role="group" aria-label={all && !typing ? 'All meals' : 'Meals with that name'} class="pick-list">{#each hits as m (m.id)}<MealCard meal={m} {size} small said go={() => choose(m.id)} />{/each}</div>{/if}
  {#if !name.trim()}<button type="button" onclick={() => { typing = false; all = !all; }} aria-expanded={all} class="link own-more">{all ? 'Close the list' : 'Choose from all meals'}</button>{/if}</div>{/if}
