<script lang="ts">
  // What people asked to add for everyone, what everyone has because of it, and the last answers.
  import { lookFor } from '../core/food.svelte';
  import { checking } from '../core/review.svelte';
  import { sub } from '../core/store.svelte';
  import type { CheckFood, CheckMeal } from '../core/types';
  import { plural } from '../core/words';
  import Dish from '../parts/Dish.svelte';
  import FoodPic from '../parts/FoodPic.svelte';
  import { onDay } from './own.svelte';
  import { goRequest, goShared } from './review.svelte';
  const now = $derived(checking.now), DONE = { added: 'Added', refused: 'Not added', removed: 'Taken out' };
</script>

{#snippet row(meal: CheckMeal | null, food: CheckFood | null, words: string, go: () => void)}<button type="button" onclick={go} class="own-item">{#if meal}<Dish id={meal.typed.look || lookFor(meal.typed.foods, meal.typed.side)} later />{:else if food}<FoodPic id={food.typed.like || food.food.id} />{/if}
  <span class="grow"><span class="b">{meal ? meal.typed.name : food?.typed.name}</span><br /><span class="sm muted">{words}</span></span></button>{/snippet}

<p class="muted">People asked to add these for everyone. Check the name, the amounts, the steps and the food values. Nobody else sees them until you add them.</p>
{#if !now}<p role="status">{sub.online ? 'Getting what people sent.' : 'You need a connection to check these.'}</p>
{:else}
  <section class="own-part"><h3>Waiting for an answer</h3>
    {#if now.waiting.length}<div class="rule own-list">{#each now.waiting as x (x.id)}{@render row(x.meal, x.foods[0] || null, `From ${x.from}, ${onDay(x.asked_on)}${x.meal && x.foods.length ? `, with ${plural(x.foods.length, 'new food')}` : ''}`, () => goRequest(x))}{/each}</div>
    {:else}<p class="muted">Nothing now.</p>{/if}</section>
  {#if now.shared.length}<section class="own-part"><h3>Added for everyone</h3>
    <div class="rule own-list">{#each now.shared as x ((x.meal?.meal || x.food!.food).id)}{@render row(x.meal, x.food, x.changed_on ? `Changed ${onDay(x.changed_on)}` : `Added ${onDay(x.added_on)}${x.added_by ? ` by ${x.added_by}` : ''}`, () => goShared(x))}{/each}</div></section>{/if}
  {#if now.answered.length}<section class="own-part"><h3>Last answers</h3>
    <ul class="rule">{#each now.answered as x (x.id)}<li class="own-said"><span class="b">{x.name}</span><br /><span class="sm muted">{DONE[x.state]} {onDay(x.answered_on!)}{x.answered_by ? ` by ${x.answered_by}` : ''}. From {x.from}.{x.reason ? ` ${x.reason}` : ''}</span></li>{/each}</ul></section>{/if}
{/if}
