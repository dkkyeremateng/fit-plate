<script lang="ts">
  // Your partner's planned meals, when they share them and you each have your own kitchen.
  import { mealOf } from '../core/food.svelte';
  import { change, changing, dayName, myTimes, planned, theWeek, weeksAhead, weekShown } from '../core/meals.svelte';
  import { data, today } from '../core/store.svelte';
  import { toast } from '../core/ui.svelte';
  import Dish from '../parts/Dish.svelte';
  import OutPic from '../parts/OutPic.svelte';
  const name = $derived(data.partner.name), days = $derived((data.theirMeals?.days || []).filter(d => weekShown().includes(d.date) && d.date >= today() && d.meals.length));
  const mineOf = (time: string) => myTimes().find(t => t.name === time);
  const copied = (day: string, time: string, meal: string | null) => { const mine = mineOf(time); return !!mine && !!meal && planned(day, mine.id)?.meal_id === meal; };
  const canCopy = (day: string, x: { time_name: string; meal_id: string | null }) => !!mineOf(x.time_name) && !!mealOf(x.meal_id) && !copied(day, x.time_name, x.meal_id);
  async function copy(day: string, list: { time_name: string; meal_id: string | null }[]) {
    for (const x of list) if (!await change('PUT', `/v1/meals/plan/${day}/${mineOf(x.time_name)!.id}`, { meal_id: x.meal_id })) return;
    toast('Copied to your meals');
  }
</script>

<div class="their-week">
  <p class="note info">These are the meals {name} planned{weeksAhead() ? ` for ${theWeek()}` : ''}. Copied meals use your own portions.</p>
  {#each days as d (d.date)}{const left = $derived(d.meals.filter(x => canCopy(d.date, x)))}
    <section class="their-day"><div class="split base"><h2>{dayName(d.date)}</h2>{#if left.length > 1}<button type="button" onclick={() => copy(d.date, left)} disabled={changing.busy} class="link">Copy this day</button>{/if}</div>
      <ul style:--n={Math.min(3, d.meals.length)}>{#each d.meals as x (x.time_name)}{const meal = $derived(mealOf(x.meal_id))}{const words = $derived(meal?.short_name || x.name)}{#if words}<li>{#if x.meal_id === null}<OutPic />{:else}<Dish id={meal?.id || 'plain'} later />{/if}<p class="sm muted">{x.time_name}</p><p class="b">{words}</p>
        {#if x.meal_id === null}{:else if copied(d.date, x.time_name, x.meal_id)}<p class="sm muted">Same as yours</p>{:else if !meal}<p class="sm muted">Their own meal</p>{:else if !mineOf(x.time_name)}<p class="sm muted">You don't have this meal time</p>{:else}<button type="button" onclick={() => copy(d.date, [x])} disabled={changing.busy} aria-label="Copy {words} to your {dayName(d.date)}" class="chip">Copy</button>{/if}</li>{/if}{/each}</ul></section>
  {:else}<div class="empty"><Dish id="plain" /><p>{name} has nothing planned here yet.</p></div>{/each}
</div>
