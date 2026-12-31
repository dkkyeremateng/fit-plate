<script lang="ts">
  // What was logged on a day, next to what the plan adds up to.
  import { mealOf } from '../core/food.svelte';
  import { loggedCount, logsOn, myTimes, numbers, plannedOn, platesOn, settings, target, total } from '../core/meals.svelte';
  import { data, today } from '../core/store.svelte';
  import { listWords, plural } from '../core/words';
  import { openFood } from './food.svelte';
  let { day }: { day: string } = $props();
  const plates = $derived(platesOn(day)), eaten = $derived(logsOn(day)), planKcal = $derived(total(plates, 'kcal')), kcal = $derived(total(eaten, 'kcal')), planProtein = $derived(total(plates, 'protein_g')), protein = $derived(total(eaten, 'protein_g'));
  const goal = $derived(target()), blank = $derived(eaten.filter(l => l.kcal === null).length), unknown = $derived(eaten.filter(l => l.protein_g === null || l.carbs_g === null || (l.fat_g ?? null) === null).length), gap = $derived(goal ? goal - planKcal : 0);
  const hadCarbs = $derived(total(eaten, 'carbs_g')), hadFat = $derived(total(eaten, 'fat_g')), carbs = $derived(total(plates, 'carbs_g')), limit = $derived(data.meals?.carb_limit_g), share = (n: number, of: number) => `${Math.min(100, n / Math.max(1, of) * 100)}%`;
  const count = $derived(eaten.length ? `${loggedCount(day)} of ${plural(myTimes().length, 'meal')} logged.` : `${plural(plates.length, 'meal')} planned.`), title = $derived(day === today() ? 'Your day' : 'This day');
  const part = $derived(listWords([...new Set(plannedOn(day).filter(m => m.plate).map(m => mealOf(m.meal_id)).filter(m => m?.unknown).map(m => m!.short_name))]));
</script>

<section class="day-total">
  {#if !numbers()}<h2>{title}</h2><p>{count}</p>
    <p class="sm muted">{settings().health_condition ? "Calories and protein are left out because of your health answer. Follow your clinician's advice." : 'Calories are hidden, as you asked.'}</p>
  {:else}
    {#if goal}<div class="split base"><h2>{title}</h2><p><b class="fig">{kcal}</b> of {goal} kcal logged</p></div>
      <div class="meter tang" role="img" aria-label="{kcal} of {goal} kcal logged, {planKcal} planned"><u style:width={share(planKcal, goal)}></u><i style:width={share(kcal, goal)}></i></div>
    {:else}<h2>{title}</h2><p>{count}</p>{/if}
    <div class="day-protein"><p class="split base"><b>Protein</b><span><b class="fig">{protein}</b> of {planProtein} g logged</span></p>
      <div class="meter" role="img" aria-label="{protein} of {planProtein} g of protein logged"><i style:width={share(protein, planProtein)}></i></div>
      {#if hadCarbs || hadFat}<p class="split base"><b>Carbs and fat</b><span>{[hadCarbs && `${hadCarbs} g of carbs`, hadFat && `${hadFat} g of fat`].filter(Boolean).join(', ')} logged</span></p>{/if}
      {#if unknown}<p class="sm muted">Some of these figures aren't known for {plural(unknown, 'meal')}, so you had more than this.</p>{/if}</div>
    {#if goal}<p>The planned meals come to <b>{planKcal} kcal</b>{limit ? `, with ${carbs} g of carbs` : ''}.</p>
      {#if blank}<p class="sm muted">{plural(blank, 'meal')} without calories {blank === 1 ? "isn't" : "aren't"} counted.</p>{/if}
      {#if gap >= 150}<p class="sm muted">That leaves about {Math.round(gap / 50) * 50} kcal. Have a bit more at each meal, or add a snack under Meals in a day.</p>
      {:else if gap <= -150}<p class="sm muted">That is about {Math.round(-gap / 50) * 50} kcal over your target. You can swap in a lighter meal.</p>{/if}
    {:else}<p>These are standard portions, about <b>{planKcal} kcal</b> in all. Work out your calories to get portions that fit you.</p>{/if}
    {#if part}<p class="sm muted">Some food values of {part} aren't known, so these figures are too low.</p>{/if}
    {#if limit && carbs > limit}<p class="note">That is over {limit} g of carbs. Swap a meal or have fewer in a day.</p>{/if}
    {#if !goal}<button type="button" onclick={() => openFood('calories')} class="btn soft">Work out your calories</button>{/if}
  {/if}
</section>
