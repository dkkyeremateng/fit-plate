<script lang="ts">
  // Your partner logged a meal you had together, or put the plate you shared right. Nothing changes in your day until you say so.
  import { askAgain, corrections, logOf, notNow, offers, takeFigures } from '../core/cheers.svelte';
  import { mealOf } from '../core/food.svelte';
  import { ready } from '../core/meals.svelte';
  import { data, niceDay } from '../core/store.svelte';
  import type { Holds, MealOffer } from '../core/types';
  import { listWords, lower } from '../core/words';
  import Dish from '../parts/Dish.svelte';
  import { openOffer } from '../sheets/Log.svelte';
  const list = $derived(ready() ? offers() : []), x = $derived(list[0]), name = $derived(data.partner?.name || '');
  const whenOf = (date: string) => { const day = niceDay(date); return /^(Today|Yesterday)$/.test(day) ? lower(day) : `on ${day}`; }, when = $derived(x ? whenOf(x.date) : '');
  const fix = $derived(ready() ? corrections()[0] : undefined), said = $derived(fix && logOf(fix));
  const figures = (h: Holds) => listWords(([[h.kcal, 'kcal'], [h.protein_g, 'g protein'], [h.carbs_g, 'g carbs'], [h.fat_g, 'g fat']] as [number | null | undefined, string][]).filter(([n]) => n !== null && n !== undefined).map(([n, unit]) => `${n} ${unit}`)) || 'no figures';
  let left = $state<MealOffer | null>(null); // the one they just said no to, so a wrong tap can be taken back
  let busy = $state(false), failed = $state(''); // a picture that can't be fetched now
  const url = $derived(x?.photo ? `/v1/partner/notes/meals/${x.id}/photo?v=${x.photo}` : '');
  async function no(id: string, offer: MealOffer | null) { busy = true; await notNow(id); busy = false; if (!offers().some(o => o.id === id)) left = offer; }
  async function undo() { busy = true; await askAgain(left!.id); busy = false; if (offers().some(o => o.id === left?.id)) left = null; }
</script>

{#if x}<section class="from-them them-shout them-meal" aria-label="A meal with {name}">
  {#if url && url !== failed}<span class="dish photo"><img src={url} alt="" onerror={() => { failed = url; }} /></span>{:else}<Dish id={mealOf(x.meal_id) ? x.meal_id : 'plain'} />{/if}
  <div class="grow"><b>{name} says you had this together</b><br />{mealOf(x.meal_id)?.short_name || x.name}, {x.time_id ? `${lower(x.time_name)} ` : ''}{when}</div>
  <div class="them-do"><button type="button" onclick={() => openOffer(x)} class="chip on-berry">Add to my day</button><button type="button" onclick={() => no(x.id, x)} disabled={busy} class="chip glass">Not now</button></div>
</section>{/if}
{#if left && data.partner}<section class="from-them them-shout them-left" aria-label="Left out"><p class="grow">{mealOf(left.meal_id)?.short_name || left.name} stays out of your day.</p><button type="button" onclick={undo} disabled={busy} class="chip glass">Undo</button></section>{/if}
{#if fix && said}<section class="from-them them-shout them-meal" aria-label="New figures from {name}">
  <div class="grow"><b>{name} changed the plate you shared</b><br />{fix.name}, {whenOf(fix.date)}. Your part is now {figures(fix.figures)}. You have {figures(said as Holds)}.</div>
  <div class="them-do"><button type="button" onclick={() => takeFigures(fix)} class="chip on-berry">Use the new figures</button><button type="button" onclick={() => no(fix.id, null)} disabled={busy} class="chip glass">Keep mine</button></div>
</section>{/if}
