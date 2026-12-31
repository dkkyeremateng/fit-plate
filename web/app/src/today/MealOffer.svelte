<script lang="ts">
  // Your partner logged a meal you had together. Nothing goes into your day until you say so.
  import { notNow, offers } from '../core/cheers.svelte';
  import { mealOf } from '../core/food.svelte';
  import { ready } from '../core/meals.svelte';
  import { data, niceDay } from '../core/store.svelte';
  import { lower } from '../core/words';
  import Dish from '../parts/Dish.svelte';
  import { openOffer } from '../sheets/Log.svelte';
  const list = $derived(ready() ? offers() : []), x = $derived(list[0]), name = $derived(data.partner?.name || '');
  const when = $derived.by(() => { const day = x ? niceDay(x.date) : ''; return /^(Today|Yesterday)$/.test(day) ? lower(day) : `on ${day}`; });
  let busy = $state(false), failed = $state(''); // a picture that can't be fetched now
  const url = $derived(x?.photo ? `/v1/partner/notes/meals/${x.id}/photo?v=${x.photo}` : '');
  async function no() { busy = true; await notNow(x.id); busy = false; }
</script>

{#if x}<section class="from-them them-shout them-meal" aria-label="A meal with {name}">
  {#if url && url !== failed}<span class="dish photo"><img src={url} alt="" onerror={() => { failed = url; }} /></span>{:else}<Dish id={mealOf(x.meal_id) ? x.meal_id : null} />{/if}
  <div class="grow"><b>{name} says you had this together</b><br />{mealOf(x.meal_id)?.short_name || x.name}, {x.time_id ? `${lower(x.time_name)} ` : ''}{when}</div>
  <div class="them-do"><button type="button" onclick={() => openOffer(x)} class="chip on-berry">Add to my day</button><button type="button" onclick={no} disabled={busy} class="chip glass">Not now</button></div>
</section>{/if}
