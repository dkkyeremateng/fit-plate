<script lang="ts" module>
  import { openSheet } from '../core/ui.svelte';
  export const openPlus = () => openSheet('plus', { title: 'Log something', pop: true });
</script>

<script lang="ts">
  import { data, today } from '../core/store.svelte';
  import { openPast } from '../core/history.svelte';
  import { doneToday } from '../core/session.svelte';
  import { inWeek, myDays, toggleWalk, walkedOn, weighedToday } from '../core/progress.svelte';
  import { closeSheet } from '../core/ui.svelte';
  import { logged, myTimes, planned, ready } from '../core/meals.svelte';
  import { mealOf } from '../core/food.svelte';
  import { isOut } from '../core/out.svelte';
  import { openTab, bring } from '../core/ui.svelte';
  import Dish from '../parts/Dish.svelte';
  import LogPic from '../parts/LogPic.svelte';
  import OutPic from '../parts/OutPic.svelte';
  import Tock from '../parts/Tock.svelte';
  import { part, show } from '../us/whose.svelte';
  import { openLog } from './Log.svelte';
  import GoRow from '../parts/GoRow.svelte';
  import Icon from '../parts/Icon.svelte';
  import WeighIn from '../parts/WeighIn.svelte';
  const days = $derived(myDays()), kg = $derived(weighedToday()), day = $derived(today());
  const CHECK = { ready: 'Ready for you', waiting: 'Done for now', data: 'Needs a few more weights', care: 'With your clinician', none: 'Work out your calories first', low: 'Something to read' };
  // What is already in for today isn't asked for again. A walk ticked just now stays until this closes, so it can be taken back.
  const walked = walkedOn(today()), walk = $derived(!walked), past = $derived(!!data.training.solo && !doneToday());
  function log(time: string | null) { closeSheet('plus'); openLog(day, time); }
  function checkIn() { closeSheet('plus'); show('me'); part.now = 'food'; openTab('progress'); bring('#check-in', 'start'); }
</script>

{#if ready()}<section class="slab"><h3>A meal from today</h3>
  <div class="plus-meals">{#each myTimes() as t (t.id)}{const had = $derived(logged(day, t.id))}{const meal = $derived(mealOf(planned(day, t.id)?.meal_id))}
    <button type="button" onclick={() => log(t.id)} class={['plus-meal', { done: had }]}>{#if had}<LogPic log={had} /><Tock log={had} />{:else if isOut(day, t.id)}<OutPic />{:else}<Dish id={meal?.id} />{/if}<span class="b">{t.name}</span><span class="sm">{had ? had.skipped ? 'Skipped' : 'Logged' : isOut(day, t.id) ? 'Eating out' : meal?.short_name || 'Nothing planned'}</span></button>{/each}</div>
  <GoRow name="Something else you had" about="Name it, and add a picture if you like" icon="camera" colour="var(--tang)" go={() => log(null)} /></section>{/if}
{#if days}
  {#if !kg}<section class="slab"><h3>Weight</h3><WeighIn done={() => closeSheet('plus')} /></section>{/if}
  {#if walk || past || ready()}<section class="slab"><h3>{walk || past ? 'Moving' : 'This week'}</h3><div class="go-rows">
    {#if walk}<button type="button" role="switch" aria-checked={walkedOn(today())} onclick={() => toggleWalk(today())} class="go-row" style="--c:var(--lime)"><span class="go-pic"><Icon name="walk" /></span><span class="grow"><span class="b">A walk today</span><br /><span class="sm muted">{inWeek(days.walks)} of {days.goals.walks} this week</span></span><span class="switch"><i></i></span></button>{/if}
    {#if past}<GoRow name="A workout from another day" about="Add what you did, set by set" icon="train" go={() => { closeSheet('plus'); openPast(); }} />{/if}
    {#if ready()}<GoRow name="Weekly check-in" about={CHECK[data.meals!.check_in.state]} icon="trend" colour="var(--lime-soft)" go={checkIn} />{/if}
  </div></section>{/if}
{:else}<p>Go online once to get your progress. After that, you can log without a connection.</p>{/if}
