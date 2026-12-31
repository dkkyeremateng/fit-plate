<script lang="ts">
  // Asking to add something of your own for everyone, and what came of it.
  import { foodOf, mealOf } from '../core/food.svelte';
  import { changing, shared } from '../core/meals.svelte';
  import { data } from '../core/store.svelte';
  import { listWords } from '../core/words';
  import { askEveryone, forWhom, goesAlong, onDay, requestOf, takeBack, type FoodPage, type MealPage } from './own.svelte';
  let { p }: { p: MealPage | FoodPage } = $props();
  const r = $derived(requestOf(p.id)), meal = $derived(p.kind === 'meal' ? mealOf(p.id) : undefined), along = $derived(p.kind === 'meal' ? goesAlong(p.id) : []);
  const missing = $derived(listWords([...(meal && meal.steps.length < 2 ? ['two steps or more'] : []), ...(meal?.unknown ? ['the food values of everything in it'] : foodOf(p.id)?.unknown ? ['its food values'] : [])]));
</script>

<section class="own-part own-all"><h3>{r?.state === 'added' ? 'Everyone has it' : 'Add it for everyone?'}</h3>
  {#if r?.state === 'waiting'}<p>{r.mine ? 'You' : data.partner?.name || 'Your partner'} asked {onDay(r.asked_on)}. It is waiting to be checked. Until then only {forWhom()} can see it.</p>
    <button type="button" onclick={() => takeBack(p)} disabled={changing.busy} class="btn quiet">Take back the request</button>
  {:else if r?.state === 'added'}<p class="muted">It was added {onDay(r.answered_on!)}. What you change here stays {shared() ? 'in your kitchen' : 'yours'}.</p>
  {:else}
    {#if r}<p class="note">{r.state === 'refused' ? "It wasn't added" : 'It was taken out again'} {onDay(r.answered_on!)}: {r.reason}</p>{/if}
    <p class="muted">Other people could {p.kind === 'meal' ? 'cook' : 'use'} this too. Someone checks the name, {p.kind === 'meal' ? 'the amounts and the food values' : 'what is in it and the food values'} before anybody else sees it, and sees who sent it.{along.length ? ` ${listWords(along)} ${along.length > 1 ? 'go' : 'goes'} with it.` : ''}{p.kind === 'meal' && p.d.url ? ' Your photo stays with you.' : ''}</p>
    {#if missing}<p>To ask, first add {missing}.</p>
    {:else}<button type="button" onclick={() => askEveryone(p)} disabled={changing.busy} class="btn quiet">{r ? 'Ask again' : 'Ask to add it for everyone'}</button>{/if}{/if}</section>
