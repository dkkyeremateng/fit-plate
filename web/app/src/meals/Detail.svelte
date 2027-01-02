<script lang="ts">
  // One meal: what goes on your plate, and how to cook it. With a day and a time it is the planned one, with `extra` something else they had that day, and with only an id it is from the library.
  // `under`: the plate and the recipe alone, below what Had says about it. `size`: of the plate they had.
  import { count, fromWords, lastFrom, lowerDay, onThe, potOf, potSize, sideInPot } from '../core/cooking.svelte';
  import { amountOf, foodOf, mealOf, potUnit, sideOf, withUnit, type Size } from '../core/food.svelte';
  import { canSwap, dayName, extrasOn, fullName, kitchenTimes, logged, logTitle, makeWords, mealHours, misfitWords, myTimes, numbers, pictureUrl, planned, planNames, showsPhoto, plateFor, timeWords, unknownIn } from '../core/meals.svelte';
  import { carbLimit, outWords, partnerHas } from '../core/out.svelte';
  import { data, today } from '../core/store.svelte';
  import { closeSheet } from '../core/ui.svelte';
  import type { Dished } from '../core/types';
  import { lower, plural, upper } from '../core/words';
  import Choice from '../parts/Choice.svelte';
  import Dish from '../parts/Dish.svelte';
  import FoodPic from '../parts/FoodPic.svelte';
  import Icon from '../parts/Icon.svelte';
  import LogDraw from '../parts/LogDraw.svelte';
  import LogPic from '../parts/LogPic.svelte';
  import OutPic from '../parts/OutPic.svelte';
  import { openLog, openLogOf } from '../sheets/Log.svelte';
  import { openOut } from '../sheets/Out.svelte';
  import { openPicker } from '../sheets/Picker.svelte';
  import { openPlace } from '../sheets/Place.svelte';
  import Had from './Had.svelte';
  import Macros from './Macros.svelte';
  import Mover from './Mover.svelte';
  import OnPlate from './OnPlate.svelte';
  import { canDescribe, changeFoods, describe, insteadOf, openOwn } from './own.svelte';
  import { picked } from './picked.svelte';
  import Pie from './Pie.svelte';
  import Suits from './Suits.svelte';
  import Taste from './Taste.svelte';
  let { day = '', time = '', extra = '', id = '', under = false, size }: { day?: string; time?: string; extra?: string; id?: string; under?: boolean; size?: Size } = $props();
  const plan = $derived(day ? planned(day, time) : undefined), meal = $derived(mealOf(day ? plan?.meal_id : id)), slot = $derived(kitchenTimes().find(t => t.id === time)), mine = $derived(day ? plan?.plate : meal && plateFor(meal, size));
  // Something else was logged, so that is what shows. The planned meal is still there for whoever cooks it.
  let see = $state<'had' | 'plan'>('had');
  const log = $derived(extra ? extrasOn(day).find(l => l.id === extra) : day ? logged(day, time) : undefined), other = $derived(!!log && (log.skipped ? !meal : !log.meal_id || log.meal_id !== plan?.meal_id)), out = $derived(!!day && !!plan?.out && !log && !!slot?.me), photo = $derived(log && !other && showsPhoto(log) && pictureUrl(log)), name = $derived(data.partner?.name || ''), canLog = $derived(!!slot?.me && day <= today());
  const plates = $derived([...(mine ? [{ who: 'You', plate: mine as Dished }] : []), ...(plan?.partner_plate ? [{ who: name, plate: plan.partner_plate }] : [])]), ours = $derived(plates.length > 1), first = $derived(plates[0]);
  const sides = $derived([...new Set(plates.map(p => p.plate.side))].map(sideOf).filter(x => !!x)), pot = $derived(plates.reduce((sum, p) => sum + p.plate.scale, 0) / 2), sameSide = $derived(sides.length < 2), inPlace = $derived(sides.filter(s => s.id === 'avocado'));
  // Cooked once for more meals: the amounts are for the whole pot, and its own side may cook with it.
  const batch = $derived(day ? potOf(day, time) : undefined), from = $derived(day ? fromWords(day, time) : ''), cooked = $derived(!!batch && batch.cook_on < today());
  const withPot = $derived(meal?.side_ahead ? sides.filter(s => s.id === meal.side) : []), fresh = $derived(batch ? sides.filter(s => !withPot.includes(s)) : []);
  const servings = $derived(batch ? batch.scale / 2 : pot), theirs = $derived(insteadOf(meal?.id || '')), hasFood = (...ids: string[]) => !!meal?.ingredients.some(i => ids.includes(i.food));
  const frozen = $derived(batch ? count(batch, 'freezer') : 0), chilled = $derived(batch && lastFrom(batch, 'fridge'));
  const amount = (p: Dished) => { const side = sideOf(p.side); return side ? withUnit(p.amount, side.unit) : `${withUnit(p.amount, ['serving', 'servings'])}`; };
  const sideNow = (id: string) => plates.filter(p => p.plate.side === id).reduce((sum, p) => sum + p.plate.amount, 0);
  // What the steps use without counting it. A side can have a pinch of its own.
  const basics = $derived.by(() => {
    const list = (meal?.basics || []).map(b => ({ ...b }));
    for (const side of batch && from ? withPot : sides) for (const b of side.basics || []) {
      const same = list.find(x => x.food === b.food);
      if (!same) list.push({ ...b }); else if (!same.much.includes(b.much)) same.much += `, and ${b.much} for the ${side.short}`;
    }
    return list;
  });
  // They are easy to miss in the middle of a sentence. The odd parts are the ones to show in bold.
  const marked = (step: string) => {
    const names = basics.map(b => lower(foodName(b.food)).replace(/^iodised | bags$|,.*| \(.*/g, ''));
    return names.length ? step.split(new RegExp(`((?:a pinch of |a little )?\\b(?:${names.join('|')})\\b)`, 'i')) : [step];
  };
  const foodName = (id: string) => foodOf(id)?.name || id, much = (id: string, n: number) => amountOf(id, n, potUnit(foodOf(id))), unknown = $derived(unknownIn(meal)), known = $derived(numbers() && !unknown);
  // From its own page: this one goes first, because the log opens under it.
  function logIt() { const it = meal!; closeSheet('own'); openLogOf(it); }
  let failed = $state(''); // a picture that can't be fetched now, without a connection
  const problem = $derived(day ? plan?.misfit : data.meals?.sizes[id]?.misfit), oily = $derived(!batch && !ours && !!meal?.ingredients.some(i => /_oil$|shea_butter/.test(i.food)));
</script>

{#snippet says(words: string)}{#each marked(words) as part, i (i)}{#if i % 2}<b>{part}</b>{:else}{part}{/if}{/each}{/snippet}
{#snippet portion(who: string, plate: Dished, much = amount(plate))}<div class="portion"><p class="sm">{ours ? who : who === 'You' ? 'Your portion' : who}{sameSide ? '' : `, ${sideOf(plate.side)?.short || 'no starch'}`}</p><p class="fig">{much}</p></div>{/snippet}
{#snippet row(food: string, words: string, much: string)}<li class="food-row"><FoodPic id={food} /><span class="grow b">{words}</span><span class="muted">{much}</span></li>{/snippet}

{#snippet foods()}<button type="button" onclick={() => changeFoods(meal!, day && canSwap(day) ? { day, time } : undefined)} class="btn quiet">Change the ingredients</button>{/snippet}

{#if day && (extra ? !log : !slot)}<p>This meal is no longer in your day.</p>
{:else if log && other && !(see === 'plan' && meal && first)}<Had {log} plan={meal && first ? fullName(meal, first.plate.side) : ''} see={() => { see = 'plan'; }} />
{:else if out && see !== 'plan'}
  <section class="meal-top"><OutPic look="huge" />
    <div class="mt-words"><p class="at">{dayName(day)}, {lower(slot!.name)}</p><h2>Eating out</h2>{#if outWords(day, time)}<p>{upper(outWords(day, time))}</p>{/if}</div>
    <div class={{ pair: canLog && canSwap(day) }}>{#if canLog}<button type="button" onclick={() => openLog(day, time)} class="btn">Log it</button>{/if}{#if canSwap(day)}<button type="button" onclick={() => openOut(day, time)} class="btn glass"><Icon name="swap" />Change</button>{/if}</div></section>
  <section class="meal-in"><ul class="says"><li>Nothing is planned or bought for you here.</li>{#if numbers()}<li>Log what you had, with a name or a picture. Your own figures then take the place of the average.</li>{/if}{#if carbLimit()}<li>Grilled fish or chicken with salad or kontomire fits {planNames()} best, without the rice, banku or chips.</li>{/if}</ul>
    {#if partnerHas(day, time) && meal && first}<div class="stack" style="gap:10px"><p>{name} has <b>{fullName(meal, first.plate.side)}</b> at home.</p><button type="button" onclick={() => { see = 'plan'; }} class="btn quiet">See that meal</button></div>{/if}</section>
{:else if !meal || !first}
  <div class="empty"><Dish id="plain" /><p>Nothing in the app fits this meal yet. Choose one yourself, or change your eating plan or foods to avoid.</p>{#if day && canSwap(day)}<button type="button" onclick={() => openPicker(day, time)} class="btn">Choose a meal</button>{/if}</div>
{:else}
  {#if !under}<section class="meal-top">{#if photo && photo !== failed}<img src={photo} alt="Your picture of {log!.name}" onerror={() => { failed = photo; }} class="log-photo" />{:else if log?.photo && !other && !log.skipped}<LogPic {log} look="huge" />{:else}<Dish id={meal.id} look="huge" />{/if}
    <div class="mt-words">{#if day}<p class="at">{dayName(day)}, {lower(slot!.name)}{mine ? '' : ` for ${name}`}{other ? '' : timeWords(log)}</p>{/if}<h2>{fullName(meal, first.plate.side)}</h2>
      <p>{#if known && mine}<b class="fig">{mine.kcal}</b> kcal{meal.ready ? '' : ' on your plate'},{' '}{/if}{#if from}{from}{:else}{#if known && mine}{makeWords(meal, ' to make')}{:else}{upper(makeWords(meal, ' to make'))}{/if}{/if}</p></div>
    {#if out}<div><button type="button" onclick={() => { see = 'had'; }} class="btn glass">Back to your meal out</button></div>{:else if day && (canLog || canSwap(day))}<div class={{ pair: canLog && canSwap(day) }}>{#if canLog}<button type="button" onclick={() => openLog(day, time)} class="btn">{log ? 'Edit log' : 'Log it'}</button>{/if}{#if canSwap(day)}<button type="button" onclick={() => openPicker(day, time)} class="btn glass"><Icon name="swap" />Swap meal</button>{/if}</div>
    {:else if !day}<div class="pair"><button type="button" onclick={logIt} class="btn">Log it</button><button type="button" onclick={() => openPlace(meal.id)} class="btn glass">Put it in my week</button></div>{/if}
  </section>{/if}
  {#if log?.skipped}<p class="note info">You skipped this meal, so nothing from it is counted.</p>{/if}
  {#if log && other}<p class="note info">You had {logTitle(log)} instead.</p><button type="button" onclick={() => { see = 'had'; }} class="btn quiet">See what you had</button>{/if}
  {#if problem && !under && (mine || !day)}<p class="note">{misfitWords(problem)}</p>{/if}
  <section class="meal-in">
    {#if log && !other && !log.skipped}<LogDraw {log} />{/if}
    {#if under}{:else if known && mine}<Macros plate={mine} />{:else if numbers() && unknown}<p class="note">We don't know the food values of {unknown}, so this meal shows no calories or protein. If you know them, tap "Change this meal"{meal.ready ? '' : ' and then the food'}.</p>{/if}
    {#if meal.ready}<p>{day ? `One for ${ours ? 'each of you' : mine ? 'you' : name}. ` : ''}There is nothing to cook.</p>{:else}
    <Choice label="View" options={[['plate', 'Plate'], ['cook', 'Cook']]} value={picked.view} pick={v => { picked.view = v; }} />
    {#if theirs}<p class="note info">{day ? 'After this, the' : 'The'} app plans <b>{theirs.short_name}</b> instead of this one.</p>{/if}
    {#if picked.view === 'plate'}
      {#if meal.veg}
        <dl class="parts">
          <div class="part"><Pie from={2} share={2} colour="var(--leaf)" /><div><dt class="b">Half veg{ours ? ', both of you' : ''}</dt><dd>{meal.veg}</dd></div></div>
          <div class="part"><Pie from={0} share={1} colour="var(--deep)" /><div><dt class="b">A quarter protein{ours ? ', both of you' : ''}</dt><dd>{meal.protein}</dd></div></div>
          <div class="part"><Pie from={1} share={1} colour="var(--tang)" /><div><dt class="b">A quarter {inPlace.length === 0 ? 'starch' : inPlace.length === sides.length ? 'avocado' : 'starch or avocado'}{!sameSide || !sides[0] ? ', your own portions' : inPlace.length ? '' : `: ${lower(sides[0].name)}`}</dt><dd><div class={{ pair: ours }}>{#each plates as p (p.who)}{@render portion(p.who, p.plate)}{/each}</div></dd></div></div>
        </dl>
      {:else}
        <OnPlate {meal} {plates} {sides} {portion} title={ours ? 'On your plates' : mine ? 'On your plate' : `On ${name}'s plate`} />
        {#if meal.own && !meal.plate?.length}<button type="button" onclick={() => describe(meal.id)} class="btn quiet">{canDescribe(meal.id) ? 'Describe it from the picture' : 'Say what is on the plate'}</button>{/if}
      {/if}
      {@render foods()}
    {:else}
      {#if batch && from}<div class="warm"><h3>Warm it up</h3>
        <p>{cooked ? 'You cooked' : 'You cook'} this {onThe(batch.cook_on)}.{from.includes('freezer') ? ' Move it from the freezer to the fridge the evening before. If you forgot, warm it from frozen in a pot with a little water.' : ''} Take out only what you eat now, and warm it until it steams all through. Do that once.</p>
        {#each fresh as side (side.id)}<p class="side-how"><b>{side.name}, fresh:</b> {withUnit(sideNow(side.id), side.unit)}. {@render says(side.how)}</p>{/each}</div>{/if}
      {#if meal.oil}<div class="note"><p class="b">Oil watch</p><p>{meal.oil}.{oily ? ' That is for a pot of two, so use half.' : batch ? ' That is for a pot of two. The list below has the right amount for this one.' : ''}</p></div>{/if}
      <div><h3>{batch ? `The whole pot: ${potSize(batch)}${ours ? ' for both of you' : ''}` : ours ? 'For both of you' : 'For one serving'}</h3>
        <ul class="rule">{#each meal.ingredients as i (i.food)}{@render row(i.food, foodName(i.food), much(i.food, i.amount * servings))}{/each}
          {#if batch}{#each withPot as side (side.id)}{@render row(side.takes[0].food, side.name, withUnit(Math.round(sideInPot(batch, side.id) * 4) / 4, side.unit))}{/each}{/if}
          {#each batch ? [] : sides as side (side.id)}{@render row(side.takes[0].food, side.name, withUnit(sideNow(side.id), side.unit))}{/each}</ul></div>
      {#if basics.length}<div class="uses"><h3>From your kitchen basics</h3><ul class="rule">{#each basics as b (b.food)}{@render row(b.food, foodName(b.food), b.much)}{/each}</ul></div>{/if}
      {@render foods()}
      {#if batch && !from && fresh.length}<div><h3>Fresh for this meal</h3><ul class="rule">{#each fresh as side (side.id)}{@render row(side.takes[0].food, side.name, withUnit(sideNow(side.id), side.unit))}{/each}</ul></div>{/if}
      <div class="recipe-steps"><h3>How to make it</h3>{#if meal.steps.length}<ol>{#each meal.steps as step, i (i)}<li><p>{@render says(step)}</p></li>{/each}</ol>{:else}<p class="muted">No steps yet. You can add them under "Change this meal".</p>{/if}
        {#each batch && from ? withPot : sides as side (side.id)}<p class="side-how"><b>{side.name}:</b> {@render says(side.how)}</p>{/each}</div>
      {#if batch}<div class="store"><h3>Keep the rest</h3><ul class="says">
        <li>A bigger pot takes longer to cook. {hasFood('eggs') && !withPot.length ? 'Boil the eggs on the day you eat them.' : ''}</li>
        <li>Share the rest into small boxes with a lid. Let them cool, and put them away within {withPot.some(s => s.takes.some(t => t.food === 'rice')) ? '1 hour, because of the rice' : '2 hours'}.</li>
        {#if chilled}<li>In the fridge: what you eat by {lowerDay(chilled)}.</li>{/if}
        {#if frozen}<li>In the freezer: {plural(frozen, 'meal')}, each in its own box.</li>{/if}
        {#if hasFood('lettuce', 'cucumber', 'avocado')}<li>Cut the salad when you eat. It doesn't keep.</li>{/if}</ul></div>{/if}
    {/if}
    {/if}
    {#if !under}<Suits {meal} />{/if}
    {#if meal.tip}<p class="note info"><b>Tip:</b> {meal.tip}</p>{/if}
    {#if meal.shared}<p class="sm muted">Someone who uses the app added this meal. It was checked before everyone got it.</p>{/if}
    {#if data.meals?.tastes && !meal.only_chosen}<Taste {meal} />{/if}
    {#if meal.own}<button type="button" onclick={() => openOwn('meal', meal.id)} class="btn quiet">Change this meal</button>{/if}
  </section>
  {#if day && myTimes().some(t => t.id === time)}<Mover id={time} name={slot!.name} words="You have this at" at={mealHours()[time]} />{/if}
{/if}
