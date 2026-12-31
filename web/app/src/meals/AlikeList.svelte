<script lang="ts">
  // What everyone has that may be the same thing. Tap one to look at it.
  import { amountOf, everyones, potUnit } from '../core/food.svelte';
  import { keepWords } from '../core/market.svelte';
  import type { Alike } from '../core/types';
  import Dish from '../parts/Dish.svelte';
  import FoodPic from '../parts/FoodPic.svelte';
  import type { FoodPage, MealPage } from './own.svelte';
  import { useOurs } from './review.svelte';
  let { p }: { p: MealPage | FoodPage } = $props();
  let open = $state('');
  const list = $derived(p.check!.alike), food = $derived(everyones()?.foods.find(f => f.id === open)), meal = $derived(everyones()?.meals.find(m => m.id === open));
  const nameOf = (id: string) => everyones()?.foods.find(f => f.id === id)?.name || id, unitOf = (id: string) => potUnit(everyones()?.foods.find(f => f.id === id));
  const flip = (x: Alike) => { open = open === x.id ? '' : x.id; };
</script>

{#if list.length}<section class="own-part note"><h3>Is it one of these?</h3>
  <div class="rule">{#each list as x (x.id)}<div><button type="button" onclick={() => flip(x)} aria-expanded={open === x.id} class="own-item">{#if p.kind === 'meal'}<Dish id={x.id} />{:else}<FoodPic id={x.id} />{/if}<span class="grow b">{x.name}</span></button>
    {#if open === x.id}<div class="own-same">
      {#if meal}<p>For two: {meal.ingredients.map(i => `${nameOf(i.food)} (${amountOf(i.food, i.amount, unitOf(i.food))})`).join(', ')}.</p><ol>{#each meal.steps as step, i (i)}<li>{step}</li>{/each}</ol>
      {:else if food}<p>{food.per ? `${Math.round(food.per.kcal)} kcal and ${Math.round(food.per.protein)} g of protein in 100 g. ` : ''}{keepWords(food.keep)}.</p>
        {#if p.check!.meal}<button type="button" onclick={() => useOurs(p as FoodPage, x.id)} class="btn quiet">Use this in the meal</button>{/if}{/if}</div>{/if}</div>{/each}</div></section>{/if}
