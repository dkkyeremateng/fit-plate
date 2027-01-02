<script lang="ts">
  // Your own meals and foods. A list, and on top of it the page of one meal or one food.
  import { mealOf, ownThings } from '../core/food.svelte';
  import { STALLS } from '../core/market.svelte';
  import { kcalWords, makeWords, plateFor, shared } from '../core/meals.svelte';
  import { data } from '../core/store.svelte';
  import { upper } from '../core/words';
  import Dish from '../parts/Dish.svelte';
  import FoodPic from '../parts/FoodPic.svelte';
  import Detail from './Detail.svelte';
  import { forWhom, goFood, goMeal, goSee, page, REQUEST } from './own.svelte';
  import OwnFood from './OwnFood.svelte';
  import OwnMeal from './OwnMeal.svelte';
  import OwnPick from './OwnPick.svelte';
  import OwnReady from './OwnReady.svelte';
  import OwnStart from './OwnStart.svelte';
  import Reason from './Reason.svelte';
  import ReviewList from './ReviewList.svelte';
  const p = $derived(page()), { meals, foods } = $derived(ownThings());
</script>

{#if p?.kind === 'meal'}{#key p.id}{#if p.d.ready}<OwnReady {p} />{:else}<OwnMeal {p} />{/if}{/key}
{:else if p?.kind === 'food'}{#key p.id}<OwnFood {p} />{/key}
{:else if p?.kind === 'reason'}<Reason {p} />
{:else if p?.kind === 'review'}<ReviewList />
{:else if p?.kind === 'start'}<OwnStart />
{:else if p?.kind === 'pick'}<OwnPick />
{:else if p?.kind === 'see'}{#key p.id}<div class="own-see"><Detail id={p.id} /></div>{/key}
{:else if p}
  <p class="muted">Add what you cook or buy ready that the app doesn't have. Only {forWhom()} can see it, unless you ask to add it for everyone.{data.partner && data.sharing?.meals && !shared() ? ` ${data.partner.name} can see the name of a meal when it is in your week.` : ''}</p>
  <section class="own-part"><h3>Meals</h3>
    {#if meals.length}<div class="rule">{#each meals as { meal, typed, request } (meal.id)}<button type="button" onclick={() => request && request.state !== 'waiting' && request.state !== 'added' ? goMeal(meal.id) : goSee(meal.id)} class="own-item"><Dish id={meal.id} later /><span class="grow"><span class="b">{meal.name}</span><br /><span class="sm muted">{upper([kcalWords(plateFor(meal), meal, true), makeWords(meal)].filter(Boolean).join(', '))}</span>{#if typed.instead && mealOf(typed.from)}<br /><span class="sm muted">In place of {mealOf(typed.from)!.short_name}</span>{/if}{#if request}<br /><span class="sm b">{REQUEST[request.state]}</span>{/if}</span></button>{/each}</div>
    {:else}<p class="muted">None yet. Start from a picture, from one of our meals, or type it in.</p>{/if}
    <button type="button" onclick={() => goMeal(null)} class="btn">Add a meal</button></section>
  <section class="own-part"><h3>Foods</h3>
    {#if foods.length}<div class="rule">{#each foods as { food, request } (food.id)}<button type="button" onclick={() => goFood(food.id)} class="own-item"><FoodPic id={food.id} /><span class="grow"><span class="b">{food.name}</span><br /><span class="sm muted">{STALLS.find(([key]) => key === food.category)?.[1]}{food.unknown ? ', food values not known' : ''}</span>{#if request}<br /><span class="sm b">{REQUEST[request.state]}</span>{/if}</span></button>{/each}</div>
    {:else}<p class="muted">None yet. Add one when it isn't in our list.</p>{/if}
    <button type="button" onclick={() => goFood(null)} class="btn quiet">Add a food</button></section>
{/if}
