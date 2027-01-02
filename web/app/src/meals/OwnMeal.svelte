<script lang="ts">
  import { tick, untrack } from 'svelte';
  import { everyones, foodOf, library, lookFor, mealOf, ownThings, potUnit, sideOf, type Size } from '../core/food.svelte';
  import { changing, dayName, numbers, shared } from '../core/meals.svelte';
  import { drawer, drawOn, drawUnasked } from '../core/drawings.svelte';
  import { lookOn, lookUnasked } from '../core/estimates.svelte';
  import { data } from '../core/store.svelte';
  import { useMeals } from '../core/sync.svelte';
  import { listWords, lower, plural } from '../core/words';
  import Choice from '../parts/Choice.svelte';
  import Dish from '../parts/Dish.svelte';
  import DrawAsk from '../parts/DrawAsk.svelte';
  import LookAsk from '../parts/LookAsk.svelte';
  import DrawChoice from '../parts/DrawChoice.svelte';
  import Fold from '../parts/Fold.svelte';
  import FoodPic from '../parts/FoodPic.svelte';
  import Icon from '../parts/Icon.svelte';
  import Number from '../parts/Number.svelte';
  import Radio from '../parts/Radio.svelte';
  import TickRow from '../parts/TickRow.svelte';
  import AlikeList from './AlikeList.svelte';
  import Everyone from './Everyone.svelte';
  import { addMeal, goNewFood, goReason, newIn } from './review.svelte';
  import { addPicture, callIt, cookFrom, PARTS, seePlate, dropFood, dropPicture, forWhom, goFood, joinsBasics, nameFrom, newFood, onDay, removeMeal, saveMeal, shareOf, takeFood, unknownFoods, type MealDraft, type MealPage } from './own.svelte';
  import NameIdeas from '../parts/NameIdeas.svelte';
  import NumInput from '../parts/NumInput.svelte';
  let { p }: { p: MealPage } = $props();
  const AHEAD: [number, string][] = [[0, 'No'], [2, 'For the next day'], [3, 'For 3 days']];
  const WHEN: [Size, string][] = [['breakfast', 'Breakfast'], ['main', 'Lunch or dinner'], ['snack', 'Snack']];
  let typed = $state(''), plate = $state(untrack(() => p.fold === 'plate'));
  const d = $derived(p.d), check = $derived(p.check), side = $derived(sideOf(d.side)), look = $derived(d.look || lookFor(d.foods as { food: string; amount: number }[], d.side)), basics = $derived(joinsBasics(d)), unknown = $derived(unknownFoods(d)), share = $derived(shareOf(d));
  const old = $derived(d.from === p.id ? undefined : mealOf(d.from)), first = $derived(shareOf(JSON.parse(p.was) as MealDraft)); // what it started from, and what a share had then
  const said = $derived(PARTS.some(([id]) => d.plate[id].words.trim()));
  $effect(() => { if (p.wrong?.field === 'plate') plate = true; });
  const kinds = (x: MealDraft) => x.foods.map(f => f.food).sort().join(), remind = $derived(!!d.steps && kinds(d) !== kinds(JSON.parse(p.was))); // other foods in it now
  const ours = $derived((everyones()?.meals || []).filter(m => !m.shared));
  const words = $derived(typed.toLowerCase().split(/\s+/).filter(Boolean)), name = $derived(typed.trim().replace(/\s+/g, ' '));
  const hits = $derived(words.length ? (check ? everyones() : library())!.foods.filter(f => !f.ready && words.every(w => f.name.toLowerCase().includes(w)) && !d.foods.some(x => x.food === f.id)).slice(0, 6) : []);
  const kept = $derived(check ? undefined : ownThings().meals.find(x => x.meal.id === p.id));
  const unitOf = (id: string) => potUnit(foodOf(id))?.[1] || '';
  async function more() { p.brief = false; await tick(); const el = document.querySelector<HTMLElement>('#own [data-field="steps"]'); el?.focus({ preventScroll: true }); el?.scrollIntoView({ block: 'center' }); }
  const add = (food: string) => { typed = ''; takeFood(p, food); };
  // Only the fields of this page show what is wrong next to them. The rest is said above the button.
  const HERE = ['plate', 'name', 'serves', 'foods', 'steps', 'minutes', 'picture'], rest = $derived(p.wrong && !HERE.includes(p.wrong.field) && !/^(a\d|x)/.test(p.wrong.field));
</script>

{#snippet err(field: string)}{#if p.wrong?.field === field}<p role="alert" class="err">{p.wrong.words}</p>{/if}{/snippet}
{#snippet nameField()}
  <div class="own-part"><label class="field-l">What do you call it?<input bind:value={d.name} data-field="name" maxlength="50" autocomplete="off" placeholder="Auntie's okro stew, for example" aria-invalid={p.wrong?.field === 'name'} class="input" /></label>{@render err('name')}</div>
{/snippet}
{#snippet pot()}
    {#if d.foods.length}<ul class="rule">{#each d.foods as row, i (row.food)}{const food = $derived(foodOf(row.food))}{const what = $derived(food?.name || 'A food that is gone')}
      <li class="own-row"><FoodPic id={row.food} /><span class="own-what">{#if check && newIn(p, row.food)}<button type="button" onclick={() => goNewFood(p, row.food)} data-field="x{row.food}" aria-label="Check {lower(what)}" class="link">{what}</button><br /><span class="sm muted">New food. Tap to check it</span>{:else if food?.own && !check}<button type="button" onclick={() => goFood(row.food)} aria-label="Change {lower(what)}" class="link">{what}</button>{:else}<span class="b">{what}</span>{/if}{#if food?.unknown}<br /><span class="sm muted">Food values not known</span>{/if}</span>
        <span class="own-much"><NumInput bind:value={row.amount} data-field="a{i}" aria-label="How much {lower(what)}{unitOf(row.food) ? `, in ${unitOf(row.food)}` : ''}" aria-invalid={p.wrong?.field === `a${i}`} class="input" /><span class="sm muted">{unitOf(row.food)}</span></span>
        <button type="button" onclick={() => dropFood(p, i)} aria-label="Take out {lower(what)}" class="own-x"><Icon name="cross" /></button>{@render err(`a${i}`)}{@render err(`x${row.food}`)}</li>{/each}</ul>{/if}
    {#if basics && !check}<p class="sm muted">{basics} will go on your market list when you plan this meal.</p>{/if}
    <label class="field-l">Add a food<input type="search" bind:value={typed} onkeydown={event => { if (event.key === 'Enter') { event.preventDefault(); if (hits[0]) add(hits[0].id); } }} data-field="foods" autocomplete="off" placeholder="Type its name" class="input" /></label>
    {#if words.length}<div class="own-found">
      {#if hits.length}<div class="rule">{#each hits as f (f.id)}<button type="button" onclick={() => add(f.id)} class="own-item"><FoodPic id={f.id} /><span class="grow b">{f.name}</span></button>{/each}</div>{/if}
      {#if name.length > 1 && !check}<button type="button" onclick={() => newFood(name)} class="chip">{hits.length ? "It isn't here, add" : 'Add'} "{name.slice(0, 40)}" as a new food</button>{:else if !hits.length}<p class="muted">Nothing like that.</p>{/if}</div>{/if}
    {@render err('foods')}
{/snippet}
{#snippet sideField()}
    <label class="field-l">On the side<select bind:value={d.side} class="input"><option value="">Nothing, it is a full meal</option>{#each library()!.sides.filter(s => !s.in_pot) as s (s.id)}<option value={s.id}>{s.name}</option>{/each}</select></label>
    <p class="sm muted">{side ? `The app works out how much ${side.short} each person needs. Don't add it to the pot too.` : 'Choose one if everybody takes their own amount, like banku or rice.'}</p>
{/snippet}
{#snippet values()}
  <div role="status">
    {#if unknown}<p class="note">We don't know the food values of {unknown}. {check ? 'Everything in it needs them before everyone can have it.' : "You can still save this meal and choose it, but the app won't put it in your weeks by itself."}{d.instead && old ? ` Until then it plans ${old.short_name} after the days you change now.` : ''}</p>
    {:else if !check && !numbers()}{''}
    {:else if share}<p class="note info">One share of the pot has about <b>{share.kcal} kcal and {share.protein} g of protein</b>{side ? `, before the ${side.short}` : ''}.{p.brief && first && (first.kcal !== share.kcal || first.protein !== share.protein) ? ` It was ${first.kcal} kcal and ${first.protein} g.` : ''}{share.kcal > 1400 ? ' That is a lot for one person. Check the amounts and how many people it feeds.' : ''}</p>
    {:else}<p class="note info">Add the foods and how much of each, and the app works out the food values.</p>{/if}</div>
{/snippet}
{#snippet place()}
  <section class="own-part"><h3>Which one should the app plan?</h3>
    <div role="radiogroup" aria-label="Which one should the app plan" class="rule">
      <Radio name="This one from now on" about="It takes the place of {old!.short_name} in the coming days{shared() ? `, for you and ${data.partner?.name}` : ''}. Delete it to go back." on={d.instead} pick={() => { d.instead = true; }} />
      <Radio name="Keep both" about={`The app can plan either one.${p.slot ? ` ${dayName(p.slot.day)} gets this one.` : ''}`} on={!d.instead} pick={() => { d.instead = false; }} /></div></section>
{/snippet}

{#if p.photo}{const step = $derived(p.photo)}
<form onsubmit={event => { event.preventDefault(); cookFrom(p); }} novalidate class="own-form">
  {#if !d.url}<p class="muted">Add a picture of the meal, and you get a name for it to check. Then you get the ingredients and the steps.</p>{/if}
  <section class="own-part">
    {#if d.url}<img src={d.url} alt="Your dish" class="log-photo low" />{/if}
    <label class="btn {d.url ? 'quiet' : 'big'} file"><input type="file" accept="image/*" onchange={event => addPicture(p, event.currentTarget)} disabled={step.busy || step.naming.busy} data-field="picture" />{d.url ? 'Change the photo' : 'Add a picture'}</label>
    {@render err('picture')}
    <p class="sm muted">When you save the meal, {forWhom()} can see this photo with it. Nobody else can.</p></section>
  {#if step.asking && lookUnasked()}<LookAsk yes={() => { step.asking = false; if (d.name.trim()) cookFrom(p); else nameFrom(p); }} no={() => { p.photo = undefined; }} />
  {:else if d.url}
    <NameIdeas naming={step.naming} name={d.name} pick={x => callIt(p, x)} words="The recipe is written for the name you choose, so check it first." />
    {@render nameField()}
    {#if step.busy}<p role="status" class="note info">Writing the recipe. This takes about 10 seconds.</p>
    {:else if d.name.trim() && (lookOn() || lookUnasked())}<button type="submit" class="btn big">Write the recipe</button><p class="sm muted">You check and change it before anything is saved.</p>{/if}{/if}
  {#if !step.busy}<button type="button" onclick={() => { p.photo = undefined; p.wrong = null; }} class="link own-more">Fill it in myself</button>{/if}
</form>
{:else}
<form onsubmit={event => { event.preventDefault(); if (check) addMeal(p); else saveMeal(p); }} novalidate class="own-form">
  {#if p.brief}
    {#if old && p.isNew}<p class="muted">You start from {old.short_name}. The amounts are for a pot that feeds {plural(d.serves || 0, 'person', 'people')}.</p>{/if}
    <section class="own-part"><h3>What goes in the pot</h3>
      {@render pot()}</section>
    <section class="own-part">
      {@render sideField()}</section>
    {@render values()}
    <div class={['own-part', { note: remind }]}>{#if remind}<p>The steps{PARTS.some(([id]) => d.plate[id].words) ? ' and the words for the plate' : ''} don't change by themselves. Check that they still fit.</p>{/if}<button type="button" onclick={more} class="link own-more">Change the steps and more</button></div>
    {@render nameField()}
    {#if old}{@render place()}{/if}
  {:else}
  {#if p.notes}<div class="note stack" style="gap:8px"><p><b>Check this recipe before you cook it.</b> It was written from your picture by a computer, and no cook has looked at it. It uses less oil than usual{numbers() ? ', so its figures can differ from the plate you had' : ''}.</p>
    {#if p.notes.missing.length}<p>Not in our foods: {listWords(p.notes.missing)}. Add it below as a food of your own, or leave it out.</p>{/if}
    {#if p.notes.unsure.length}<div><p>It wasn't sure about this:</p><ul class="est-asks">{#each p.notes.unsure as line, i (i)}<li>{line}</li>{/each}</ul></div>{/if}</div>{/if}
  {#if check}{#if check.request}<p class="muted">{check.request.from} asked {onDay(check.request.asked_on)}. Correct what needs it. They keep their own version.</p>{:else}<p class="muted">Everyone gets what you change here. The person who sent it keeps their own version.</p>{/if}<AlikeList {p} />{/if}
  <section class="own-part">
    <div class="own-pic">{#if d.url}<span class="dish photo own-look"><img src={d.url} alt="Your dish" /></span>{:else}<Dish id={look} look="own-look" />{/if}
      <div class="own-part grow">{#if !check}<label class="btn quiet file"><input type="file" accept="image/*" onchange={event => addPicture(p, event.currentTarget)} data-field="picture" />{d.url ? 'Change the photo' : 'Use a photo'}</label>{/if}
        {#if d.url}<button type="button" onclick={() => dropPicture(p)} class="btn quiet">Remove the photo</button>{/if}</div></div>
    {@render err('picture')}
    {#if d.picture && drawUnasked()}<DrawAsk />{:else if d.picture && drawOn()}<p class="note info">After you save, your meal gets a drawing. You keep your photo.</p>{:else if kept && d.picture === undefined}<DrawChoice of={kept} path="/v1/kitchen/meals/{p.id}" took={useMeals} />{/if}
    {#if d.url}<p class="sm muted">Only {forWhom()} can see your photo.{drawOn() ? ` ${drawer()!.name} gets it if it draws the meal.` : ''}</p>{/if}</section>
  {@render nameField()}
  <div class="own-part"><p class="b">When do you have it?</p><Choice label="When do you have it" options={WHEN} value={d.suits} pick={v => { d.suits = v; }} look="page" /></div>
  <section class="own-part"><h3>What goes in the pot</h3>
    <Number label="How many people does it feed?" bind:value={d.serves} field="serves" wrong={p.wrong} whole />
    {@render pot()}</section>
  <section class="own-part"><h3>What you eat it with</h3>
    {@render sideField()}</section>
  <section class="own-part"><h3>How you make it</h3>
    <label class="field-l">Steps<textarea bind:value={d.steps} data-field="steps" rows="6" maxlength="3000" placeholder="Put each step on its own line" aria-invalid={p.wrong?.field === 'steps'} class="input"></textarea></label>{@render err('steps')}
    <Number label="Minutes to make" bind:value={d.minutes} field="minutes" wrong={p.wrong} whole /></section>
  <div class="rows">
    {#if d.suits === 'main'}<Fold title="Can you cook it ahead?" now={AHEAD.find(([n]) => n === d.ahead)?.[1]}><Choice label="Can you cook it ahead" options={AHEAD} value={d.ahead} pick={v => { d.ahead = v; }} look="page" />
      <p class="sm muted">{d.ahead === 3 ? 'Soups, stews and beans keep for 3 days in the fridge, or in the freezer.' : d.ahead ? 'For anything with rice cooked in it. Eat it the next day.' : 'Choose this for grilled fish, fried eggs and anything else that is only good fresh.'}</p></Fold>{/if}
    <div data-part="plate" tabindex="-1" class="own-part"><Fold title="What is on the plate" now={said ? PARTS.map(([id]) => d.plate[id].words.trim()).filter(Boolean).map((x, i) => i ? lower(x) : x).join(', ') : 'How it looks when you eat it'} bind:open={plate}>
    <p class="sm muted">Say how the food looks when you eat it. Leave out a part that isn't there.</p>
    {#if p.seeing === 'ask' && lookUnasked()}<LookAsk yes={() => { p.seeing = ''; seePlate(p); }} no={() => { p.seeing = ''; }} />
    {:else if p.seeing === 'busy'}<p role="status" class="note info">Looking at the picture. This takes about 5 seconds.</p>
    {:else if d.url && !check && !said && (lookOn() || lookUnasked())}<button type="button" onclick={() => seePlate(p)} class="btn quiet">Describe it from the picture</button>{/if}
    {#each PARTS as [id, name, like] (id)}<div class="own-said-part"><label class="field-l">{name}<textarea bind:value={d.plate[id].words} disabled={p.seeing === 'busy'} rows="2" maxlength="120" placeholder={like} class="input"></textarea></label>
      {#if d.plate[id].words.trim()}<label class="field-l">How much of the plate<select bind:value={d.plate[id].quarters} disabled={p.seeing === 'busy'} aria-label="How much of the plate is {lower(name)}" class="input"><option value={0}>Don't say</option><option value={1}>A quarter</option><option value={2}>Half</option><option value={3}>Three quarters</option><option value={4}>All of it</option></select></label>{/if}</div>{/each}
    {@render err('plate')}</Fold></div>
    {#if !d.url}<Fold title="Its drawing" now={d.look ? 'The one you chose' : look === 'plain' ? 'The app picks the closest one by what is in the pot' : 'We picked the closest one'}><div class="own-looks" role="group" aria-label="Drawings">{#each ours as m (m.id)}<button type="button" onclick={() => { d.look = m.id; }} aria-pressed={m.id === look} aria-label={m.short_name}><Dish id={m.id} later /></button>{/each}</div></Fold>{/if}</div>
  {@render values()}
  {#if old && !check}{@render place()}{/if}
  {#if !(d.instead && d.planned && old)}<TickRow name="Let the app put it in {check ? "everyone's" : shared() ? 'our' : 'my'} weeks" about={d.planned ? '' : 'It only comes up when someone chooses it'} on={d.planned} toggle={() => { d.planned = !d.planned; }} />{/if}
  {/if}
  {#if !p.isNew && !check}<Everyone {p} />{/if}
  <div class="save-bar">{#if rest}<p role="alert" class="err">{p.wrong!.words}</p>{/if}
    <button type="submit" disabled={changing.busy || p.seeing === 'busy'} class="btn big">{check ? check.request ? 'Add it for everyone' : 'Save for everyone' : p.isNew ? 'Save this meal' : 'Save changes'}</button></div>
  {#if check}<button type="button" onclick={() => goReason(p)} disabled={changing.busy} class="btn {check.request ? 'quiet' : 'danger'}">{check.request ? "Don't add it" : 'Take it out for everyone'}</button>
  {:else if !p.isNew}<button type="button" onclick={() => removeMeal(p)} disabled={changing.busy} class="btn danger">Delete this meal</button>{/if}
</form>
{/if}
