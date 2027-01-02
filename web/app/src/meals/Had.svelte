<script lang="ts">
  // What someone had instead of the planned meal: their picture, their figures, its plate and recipe when the app has them, and the way to the plan.
  import { looker, lookOn, lookUnasked } from '../core/estimates.svelte';
  import { library, mealOf } from '../core/food.svelte';
  import { dayName, logWords, myTimes, numbers, pictureUrl, showsPhoto, timeWords } from '../core/meals.svelte';
  import type { MealLog } from '../core/types';
  import { listWords, lower, upper } from '../core/words';
  import LogDraw from '../parts/LogDraw.svelte';
  import LogPic from '../parts/LogPic.svelte';
  import { editLog } from '../sheets/Log.svelte';
  import Detail from './Detail.svelte';
  import Macros from './Macros.svelte';
  import { canFill, fillFrom, keepFrom, recipeFrom, recipeOf } from './own.svelte';
  let { log, plan = '', see }: { log: MealLog; plan?: string; see: () => void } = $props();
  const photo = $derived(showsPhoto(log) ? pictureUrl(log) : ''), listed = $derived(mealOf(log.meal_id)), typed = $derived(recipeOf(log)), some = $derived(!log.skipped && [log.protein_g, log.carbs_g, log.fat_g].some(n => (n ?? null) !== null));
  const fills = $derived(!!typed && canFill(log, typed)), missing = $derived(listed || fills ? [] : ([['calories', log.kcal], ['protein', log.protein_g], ['carbs', log.carbs_g], ['fat', log.fat_g]] as [string, number | null | undefined][]).filter(([, n]) => (n ?? null) === null).map(x => x[0]));
  let failed = $state(''); // a picture that can't be fetched now, without a connection
  // A recipe from their picture, for a meal the app doesn't know by that name.
  const unknown = $derived(!log.skipped && !listed && !library()!.meals.some(m => m.short_name.toLowerCase() === log.name.toLowerCase())), cook = $derived(unknown && !log.label && !!pictureUrl(log) && !!looker() && (lookOn() || lookUnasked()));
</script>

<section class="meal-top">{#if photo && photo !== failed}<img src={photo} alt="Your picture of {log.name}" onerror={() => { failed = photo; }} class="log-photo" />{:else}<LogPic {log} look="huge" />{/if}
  <div class="mt-words"><p class="at">{dayName(log.date)}, {lower(log.time_name)}{timeWords(log)}</p><h2>{log.name}</h2>{#if logWords(log)}<p>{logWords(log)}</p>{/if}</div>
  <button type="button" onclick={() => editLog(log)} class="btn">Edit log</button>
</section>
<section class="meal-in">
  {#if !log.skipped}<LogDraw {log} />{/if}
  {#if numbers() && some}<Macros plate={log} />{/if}
  {#if numbers() && log.estimated}<p class="sm muted">These figures are an estimate from your picture.</p>{/if}
  {#if numbers() && missing.length}<p class="note info">{upper(listWords(missing))} {missing.length === 1 && missing[0] !== 'calories' && missing[0] !== 'carbs' ? "isn't" : "aren't"} filled in. If you know {missing.length === 1 && missing[0] !== 'calories' && missing[0] !== 'carbs' ? 'it' : 'them'}, tap "Edit log".</p>{/if}
  {#if fills}<div class="note info stack" style="gap:10px"><p>Your recipe for this is below. Its figures aren't in your day yet.</p><button type="button" onclick={() => fillFrom(log, typed!)} class="btn">Use the recipe's figures</button></div>{/if}
  {#if cook}<div class="stack" style="gap:8px"><button type="button" onclick={() => recipeFrom(log, pictureUrl(log))} class="btn quiet">Write the recipe</button><p class="sm muted">From your picture, to check and keep as a meal of your own.</p><button type="button" onclick={() => keepFrom(log, pictureUrl(log))} class="link own-more">It was bought ready, keep it for next time</button></div>
  {:else if unknown && log.label}<div class="stack" style="gap:8px"><button type="button" onclick={() => keepFrom(log, pictureUrl(log))} class="btn quiet">Keep it for next time</button><p class="sm muted">Then you choose it by its name, and its figures are there.</p></div>{/if}
</section>
{#if listed || typed}<Detail id={(listed || typed)!.id} under size={myTimes().find(t => t.id === log.time_id)?.size} />{/if}
{#if plan}<section class="meal-in"><div class="stack" style="gap:10px"><p>You had this instead of <b>{plan}</b>.</p><button type="button" onclick={see} class="btn quiet">See the planned meal</button></div></section>{/if}
