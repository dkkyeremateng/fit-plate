<script lang="ts">
  // What someone had instead of the planned meal: their picture, their figures, and the way back to the plan.
  import { mealOf } from '../core/food.svelte';
  import { dayName, logWords, numbers, pictureUrl, showsPhoto } from '../core/meals.svelte';
  import type { MealLog } from '../core/types';
  import { listWords, lower, upper } from '../core/words';
  import LogDraw from '../parts/LogDraw.svelte';
  import LogPic from '../parts/LogPic.svelte';
  import { editLog } from '../sheets/Log.svelte';
  import Macros from './Macros.svelte';
  let { log, plan = '', see }: { log: MealLog; plan?: string; see: (what: 'plan' | 'recipe') => void } = $props();
  const photo = $derived(showsPhoto(log) ? pictureUrl(log) : ''), listed = $derived(mealOf(log.meal_id)), some = $derived(!log.skipped && [log.protein_g, log.carbs_g, log.fat_g].some(n => (n ?? null) !== null));
  const missing = $derived(listed ? [] : ([['calories', log.kcal], ['protein', log.protein_g], ['carbs', log.carbs_g], ['fat', log.fat_g]] as [string, number | null | undefined][]).filter(([, n]) => (n ?? null) === null).map(x => x[0]));
</script>

<section class="meal-top">{#if photo}<img src={photo} alt="Your picture of {log.name}" class="log-photo" />{:else}<LogPic {log} look="huge" />{/if}
  <div class="mt-words"><p class="at">{dayName(log.date)}, {lower(log.time_name)}</p><h2>{log.name}</h2>{#if logWords(log)}<p>{logWords(log)}</p>{/if}</div>
  <button type="button" onclick={() => editLog(log)} class="btn">Edit log</button>
</section>
<section class="meal-in">
  {#if !log.skipped}<LogDraw {log} />{/if}
  {#if numbers() && some}<Macros plate={log} />{/if}
  {#if numbers() && missing.length}<p class="note info">{upper(listWords(missing))} {missing.length === 1 && missing[0] !== 'calories' && missing[0] !== 'carbs' ? "isn't" : "aren't"} filled in. If you know {missing.length === 1 && missing[0] !== 'calories' && missing[0] !== 'carbs' ? 'it' : 'them'}, tap "Edit log".</p>{/if}
  {#if listed}<button type="button" onclick={() => see('recipe')} class="btn quiet">See this meal and how to make it</button>{/if}
  {#if plan}<div class="stack" style="gap:10px"><p>You had this instead of <b>{plan}</b>.</p><button type="button" onclick={() => see('plan')} class="btn quiet">See the planned meal</button></div>{/if}
</section>
