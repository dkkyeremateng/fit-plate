<script lang="ts">
  // One meal: what goes on your plate, and how to cook it. With a day and a time it is the planned one, without them it is from the library.
  import { amountOf, foodOf, mealOf, potUnit, sideOf, withUnit } from '../core/food.svelte';
  import { canSwap, dayName, fullName, kitchenTimes, leftWords, logged, mealHours, misfitWords, myTimes, numbers, pictureUrl, planned, plateFor, unknownIn } from '../core/meals.svelte';
  import { data, today } from '../core/store.svelte';
  import type { Dished } from '../core/types';
  import { lower } from '../core/words';
  import Choice from '../parts/Choice.svelte';
  import Dish from '../parts/Dish.svelte';
  import FoodPic from '../parts/FoodPic.svelte';
  import Icon from '../parts/Icon.svelte';
  import { openLog } from '../sheets/Log.svelte';
  import { openPicker } from '../sheets/Picker.svelte';
  import Macros from './Macros.svelte';
  import Mover from './Mover.svelte';
  import { copyMeal, openOwn } from './own.svelte';
  import { picked } from './picked.svelte';
  import Pie from './Pie.svelte';
  let { day = '', time = '', id = '' }: { day?: string; time?: string; id?: string } = $props();
  const plan = $derived(day ? planned(day, time) : undefined), meal = $derived(mealOf(day ? plan?.meal_id : id)), slot = $derived(kitchenTimes().find(t => t.id === time)), mine = $derived(day ? plan?.plate : meal && plateFor(meal));
  const log = $derived(day ? logged(day, time) : undefined), photo = $derived(log && pictureUrl(log)), name = $derived(data.partner?.name || ''), canLog = $derived(!!slot?.me && day <= today());
  const plates = $derived([...(mine ? [{ who: 'You', plate: mine as Dished }] : []), ...(plan?.partner_plate ? [{ who: name, plate: plan.partner_plate }] : [])]), ours = $derived(plates.length > 1), first = $derived(plates[0]);
  const sides = $derived([...new Set(plates.map(p => p.plate.side))].map(sideOf).filter(x => !!x)), pot = $derived(plates.reduce((sum, p) => sum + p.plate.scale, 0) / 2), sameSide = $derived(sides.length < 2);
  const amount = (p: Dished) => { const side = sideOf(p.side); return side ? withUnit(p.amount, side.unit) : `${withUnit(p.amount, ['serving', 'servings'])}`; };
  const foodName = (id: string) => foodOf(id)?.name || id, much = (id: string, n: number) => amountOf(id, n, potUnit(foodOf(id))), unknown = $derived(unknownIn(meal)), known = $derived(numbers() && !unknown);
  const problem = $derived(day ? plan?.misfit : data.meals?.sizes[id]?.misfit), oily = $derived(!ours && !!meal?.ingredients.some(i => /_oil$|shea_butter/.test(i.food)));
</script>

{#snippet portion(who: string, plate: Dished)}<div class="portion"><p class="sm">{ours ? who : who === 'You' ? 'Your portion' : who}{sameSide ? '' : `, ${sideOf(plate.side)?.short || 'no starch'}`}</p><p class="fig">{amount(plate)}</p></div>{/snippet}
{#snippet row(food: string, words: string, much: string)}<li class="food-row"><FoodPic id={food} /><span class="grow b">{words}</span><span class="muted">{much}</span></li>{/snippet}

{#if day && !slot}<p>This meal is no longer in your day.</p>
{:else if !meal || !first}
  <div class="empty"><Dish id={null} /><p>Nothing in the app fits this meal yet. Choose one yourself, or change your eating plan or foods to avoid.</p>{#if day && canSwap(day)}<button type="button" onclick={() => openPicker(day, time)} class="btn">Choose a meal</button>{/if}</div>
{:else}
  <section class="meal-top">{#if photo}<img src={photo} alt="Your picture of {log!.name}" class="log-photo" />{:else}<Dish id={meal.id} look="huge" />{/if}
    <div class="mt-words">{#if day}<p class="at">{dayName(day)}, {lower(slot!.name)}{mine ? '' : ` for ${name}`}</p>{/if}<h2>{fullName(meal, first.plate.side)}</h2>
      <p>{#if known && mine}<b class="fig">{mine.kcal}</b> kcal on your plate, {' '}{/if}{leftWords(meal.minutes)} to make</p></div>
    {#if day && (canLog || canSwap(day))}<div class={{ pair: canLog && canSwap(day) }}>{#if canLog}<button type="button" onclick={() => openLog(day, time)} class="btn">{log ? 'Edit log' : 'Log it'}</button>{/if}{#if canSwap(day)}<button type="button" onclick={() => openPicker(day, time)} class="btn glass"><Icon name="swap" />Swap meal</button>{/if}</div>{/if}
  </section>
  {#if problem && (mine || !day)}<p class="note">{misfitWords(problem)}</p>{/if}
  <section class="meal-in">
    {#if known && mine}<Macros plate={mine} />{:else if numbers() && unknown}<p class="note">We don't know the food values of {unknown}, so this meal shows no calories or protein. If you know them, tap "Change this meal" and then the food.</p>{/if}
    <Choice label="View" options={[['plate', 'Plate'], ['cook', 'Cook']]} value={picked.view} pick={v => { picked.view = v; }} />
    {#if picked.view === 'plate'}
      {#if meal.veg}
        <dl class="parts">
          <div class="part"><Pie from={2} share={2} colour="var(--leaf)" /><div><dt class="b">Half veg{ours ? ', both of you' : ''}</dt><dd>{meal.veg}</dd></div></div>
          <div class="part"><Pie from={0} share={1} colour="var(--deep)" /><div><dt class="b">A quarter protein{ours ? ', both of you' : ''}</dt><dd>{meal.protein}</dd></div></div>
          <div class="part"><Pie from={1} share={1} colour="var(--tang)" /><div><dt class="b">A quarter {sides[0]?.id === 'avocado' ? 'avocado' : 'starch'}{sameSide && sides[0] ? `: ${lower(sides[0].name)}` : ', your own portions'}</dt><dd><div class={{ pair: ours }}>{#each plates as p (p.who)}{@render portion(p.who, p.plate)}{/each}</div></dd></div></div>
        </dl>
      {:else}
        {#if ours}<div class="pair">{#each plates as p (p.who)}{@render portion(p.who, p.plate)}{/each}</div>{/if}
        <div><h3>{mine ? 'On your plate' : `On ${name}'s plate`}</h3><ul class="rule">{#each meal.ingredients as i (i.food)}{@render row(i.food, foodName(i.food), much(i.food, i.amount / 2 * first.plate.scale))}{/each}
          {#if sideOf(first.plate.side)}{@render row(sideOf(first.plate.side)!.takes[0].food, sideOf(first.plate.side)!.name, amount(first.plate))}{/if}</ul></div>
      {/if}
    {:else}
      {#if meal.oil}<div class="note"><p class="b">Oil watch</p><p>{meal.oil}.{oily ? ' That is for a pot of two, so use half.' : ''}</p></div>{/if}
      <div><h3>{ours ? 'For both of you' : 'For one serving'}</h3>
        <ul class="rule">{#each meal.ingredients as i (i.food)}{@render row(i.food, foodName(i.food), much(i.food, i.amount * pot))}{/each}
          {#each sides as side (side.id)}{@render row(side.takes[0].food, side.name, withUnit(plates.filter(p => p.plate.side === side.id).reduce((sum, p) => sum + p.plate.amount, 0), side.unit))}{/each}</ul></div>
      <div class="recipe-steps"><h3>How to make it</h3>{#if meal.steps.length}<ol>{#each meal.steps as step, i (i)}<li><p>{step}</p></li>{/each}</ol>{:else}<p class="muted">No steps yet. You can add them under "Change this meal".</p>{/if}
        {#each sides as side (side.id)}<p class="side-how"><b>{side.name}:</b> {side.how}</p>{/each}</div>
    {/if}
    {#if meal.tip}<p class="note info"><b>Tip:</b> {meal.tip}</p>{/if}
    {#if meal.shared}<p class="sm muted">Someone who uses the app added this meal. It was checked before everyone got it.</p>{/if}
    {#if meal.own}<button type="button" onclick={() => openOwn('meal', meal.id)} class="btn quiet">Change this meal</button>{:else}<button type="button" onclick={() => copyMeal(meal)} class="btn quiet">Copy it and make it yours</button>{/if}
  </section>
  {#if day && myTimes().some(t => t.id === time)}<Mover id={time} name={slot!.name} words="You have this at" at={mealHours()[time]} />{/if}
{/if}
