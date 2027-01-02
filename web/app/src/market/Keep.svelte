<script lang="ts">
  import { foodOf, library, type Food } from '../core/food.svelte';
  import { change, changing, chosenKeep, daysFor, keepWords, LASTS, PLACES, placesFor, setKeep, setPlace, STALLS, usualKeep } from '../core/market.svelte';
  import { data } from '../core/store.svelte';
  import { lower } from '../core/words';
  import Choice from '../parts/Choice.svelte';
  import Find from '../parts/Find.svelte';
  import FoodPic from '../parts/FoodPic.svelte';
  import { openOwn } from '../meals/own.svelte';
  import { keeping, seeFood } from './keeping.svelte';
  let typed = $state('');
  const food = $derived(keeping.id ? foodOf(keeping.id) : undefined), both = $derived(data.market?.shared && data.partner ? ` ${data.partner.name} sees the same times.` : '');
  const list = $derived((library()?.foods || []).filter(f => typed.toLowerCase().split(/\s+/).every(w => f.name.toLowerCase().includes(w))));
  function buys(f: Food, days: number, place: string) {
    if (days >= 28) return 'You buy it once for two weeks or a month, if you shop that way.';
    if (days >= 14) return 'You buy it once if you shop every 2 weeks, and every week if you shop once a month.';
    if (f.raw && place === 'fridge') return 'The list splits it by the day to buy it.';
    return `You buy it every week.${days < 7 ? ' The list says to use it first.' : ''}`;
  }
</script>

{#if food}
  {const now = $derived(chosenKeep(food))}
  <div class="keep-top"><FoodPic id={food.id} /><p class="muted">{now.own ? `Your choice. We suggest: ${lower(keepWords(usualKeep(food)))}.` : food.raw ? 'This is our suggestion.' : 'This is our suggestion. Change it if yours lasts longer or shorter.'}{both}</p></div>
  <div class="keep-q"><h3>Where do you keep it?</h3><Choice label="Where do you keep it" options={placesFor(food).map(p => [p, PLACES[p]])} value={now.place} pick={place => setPlace(food, place)} look="page" />
    {#if !data.market?.has_freezer}<p class="sm muted">To choose the freezer, turn on "We have a freezer" in your food settings first.</p>{/if}</div>
  <div class="keep-q"><h3>How long does it last there?</h3><Choice label="How long does it last there" options={daysFor(food, now.place).map(d => [d, LASTS[d]])} value={now.days} pick={days => setKeep(food, { place: now.place, days })} look="page" />
    {#if food.raw && now.place === 'fridge'}<p class="sm muted">2 days is the most for raw fish and meat in the fridge. They can make you ill before they smell or look bad.</p>{/if}</div>
  <p class="keep-say" role="status">{buys(food, now.days, now.place)}{now.waits ? ' You already have some, so this starts at your next shop.' : ''}</p>
  {#if now.own}<button type="button" onclick={() => change('DELETE', `/keeps/${food.id}`)} disabled={changing.busy} class="btn quiet">Go back to our suggestion</button>{/if}
  {#if food.own}<button type="button" onclick={() => openOwn(food.ready ? 'meal' : 'food', food.id)} class="btn quiet">{food.ready ? 'Change what you typed' : 'Change this food'}</button>{/if}
  <button type="button" onclick={() => seeFood(null)} class="btn quiet">{keeping.fromAll ? 'Back to all foods' : 'See all foods'}</button>
{:else}
  <p class="muted">These times are a guide. Change any that are different in your kitchen, and your lists follow.{both}</p>
  <div><button type="button" onclick={() => openOwn('food')} class="chip">Add a food of your own</button></div>
  <div class="found"><Find label="Find a food" bind:value={typed} none={!list.length} />
    {#each STALLS as [category, title] (category)}{const these = $derived(list.filter(f => f.category === category))}{#if these.length}
      <section><h3 class="keep-h">{title}</h3><div class="rule">{#each these as f (f.id)}{const now = $derived(chosenKeep(f))}<button type="button" data-food={f.id} onclick={() => seeFood(f.id)} class="keep-row"><FoodPic id={f.id} /><span class="grow"><span class="b">{f.name}</span><br /><span class="sm {now.own ? 'mine' : 'muted'}">{keepWords(now)}{now.own ? ' (your choice)' : ''}</span></span></button>{/each}</div></section>{/if}{/each}</div>
{/if}
