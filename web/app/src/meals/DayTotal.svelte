<script lang="ts">
  // What was logged on a day, next to what the plan adds up to.
  import { mealOf } from '../core/food.svelte';
  import { logged, loggedWords, logsOn, numbers, plannedOn, platesOn, settings, target, total } from '../core/meals.svelte';
  import { lessOn, outKcal, outOn, weekDay, weekIsSmaller } from '../core/out.svelte';
  import { data, today } from '../core/store.svelte';
  import { listWords, lower, plural } from '../core/words';
  import { openPage } from './food.svelte';
  let { day }: { day: string } = $props();
  const plates = $derived(platesOn(day)), eaten = $derived(logsOn(day)), out = $derived(outOn(day)), away = $derived(outKcal(day)), less = $derived(lessOn(day)), planKcal = $derived(total(plates, 'kcal')), kcal = $derived(total(eaten, 'kcal')), planProtein = $derived(total(plates, 'protein_g')), protein = $derived(total(eaten, 'protein_g')), outProtein = $derived(out.reduce((sum, t) => sum + (logged(day, t.id)?.protein_g || 0), 0)), dayProtein = $derived(planProtein + outProtein);
  const goal = $derived(target()), blank = $derived(eaten.filter(l => l.kcal === null).length), unknown = $derived(eaten.filter(l => l.protein_g === null || l.carbs_g === null || (l.fat_g ?? null) === null).length), gap = $derived(goal && !out.length ? goal - planKcal - less : 0), average = $derived(weekDay(day));
  const hadCarbs = $derived(total(eaten, 'carbs_g')), hadFat = $derived(total(eaten, 'fat_g')), carbs = $derived(total(plates, 'carbs_g')), limit = $derived(data.meals?.carb_limit_g), share = (n: number, of: number) => `${Math.min(100, n / Math.max(1, of) * 100)}%`;
  const count = $derived(eaten.length ? `${loggedWords(day)}.` : `${plural(plates.length, 'meal')} planned${out.length ? `, ${out.length} out` : ''}.`), title = $derived(day === today() ? 'Your day' : 'This day');
  const part = $derived(listWords([...new Set(plannedOn(day).filter(m => m.plate).map(m => mealOf(m.meal_id)).filter(m => m?.unknown).map(m => m!.short_name))]));
</script>

<section class="day-total">
  {#if !numbers()}<h2>{title}</h2><p>{count}</p>
    <p class="sm muted">{settings().health_condition ? "Calories and protein are left out because of your health answer. Follow your clinician's advice." : 'Calories are hidden, as you asked.'}</p>
    {#if weekIsSmaller(day)}<p class="sm muted">Some portions this week are a little smaller, to make room for meals out.</p>{/if}
  {:else}
    {#if goal}<div class="split base"><h2>{title}</h2><p><b class="fig">{kcal}</b> of {goal} kcal logged</p></div>
      <div class="meter tang" role="img" aria-label="{kcal} of {goal} kcal logged, {planKcal + away} planned"><u style:width={share(planKcal + away, goal)}></u><i style:width={share(kcal, goal)}></i></div>
    {:else}<h2>{title}</h2><p>{count}</p>{/if}
    <div class="day-protein"><p class="split base"><b>Protein</b><span><b class="fig">{protein}</b> of {dayProtein} g logged</span></p>
      <div class="meter" role="img" aria-label="{protein} of {dayProtein} g of protein logged"><i style:width={share(protein, dayProtein)}></i></div>
      {#if hadCarbs || hadFat}<p class="split base"><b>Carbs and fat</b><span>{[hadCarbs && `${hadCarbs} g of carbs`, hadFat && `${hadFat} g of fat`].filter(Boolean).join(', ')} logged</span></p>{/if}
      {#if unknown}<p class="sm muted">Some of these figures aren't known for {plural(unknown, 'meal')}, so you had more than this.</p>{/if}</div>
    {#if goal}<p>The planned meals come to <b>{planKcal} kcal</b>{limit ? `, with ${carbs} g of carbs` : ''}.{#if out.length}{' '}With {out.length > 1 ? `${out.length} meals` : lower(out[0].name)} out at {logged(day, out[0].id)?.kcal && out.length === 1 ? '' : 'about '}{away} kcal, the day comes to <b>{planKcal + away} kcal</b>.{/if}</p>
      {#if less}<p class="sm muted">Those meals are about {less} kcal smaller than usual, to make room for meals out.</p>{/if}
      {#if average}<p class="sm muted">Over the whole week, with your meals out, you come to about {average} kcal a day. Your target is {goal}.</p>{/if}
      {#if blank}<p class="sm muted">{plural(blank, 'meal')} without calories {blank === 1 ? "isn't" : "aren't"} counted.</p>{/if}
      {#if gap >= 150}<p class="sm muted">That leaves about {Math.round(gap / 50) * 50} kcal. Have a bit more at each meal, or add a snack under Meals in a day.</p>
      {:else if gap <= -150}<p class="sm muted">That is about {Math.round(-gap / 50) * 50} kcal over your target. You can swap in a lighter meal.</p>{/if}
    {:else}<p>These are standard portions, about <b>{planKcal} kcal</b> in all{out.length ? `, and about ${away} kcal for what you eat out` : ''}. Work out your calories to get portions that fit you.</p>{/if}
    {#if part}<p class="sm muted">Some food values of {part} aren't known, so these figures are too low.</p>{/if}
    {#if out.some(t => !logged(day, t.id))}<p class="sm muted">The protein{limit ? ' and carbs' : ''} of what you eat out {limit ? "aren't" : "isn't"} in this until you log {limit ? 'them' : 'it'}.</p>{/if}
    {#if limit && carbs > limit}<p class="note">That is over {limit} g of carbs. Swap a meal or have fewer in a day.</p>{/if}
    {#if !goal}<button type="button" onclick={() => openPage('calories')} class="btn soft">Work out your calories</button>{/if}
  {/if}
</section>
