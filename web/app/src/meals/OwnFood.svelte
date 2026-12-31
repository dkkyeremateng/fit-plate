<script lang="ts">
  import { everyones, foodOf, library } from '../core/food.svelte';
  import { HOW_OFTEN, LASTS, PLACES, STALLS } from '../core/market.svelte';
  import { changing, numbers } from '../core/meals.svelte';
  import Choice from '../parts/Choice.svelte';
  import Number from '../parts/Number.svelte';
  import TickRow from '../parts/TickRow.svelte';
  import AlikeList from './AlikeList.svelte';
  import Everyone from './Everyone.svelte';
  import { addFood, goReason, keepFood } from './review.svelte';
  import { COUNTS, onDay, RAW, removeFood, saveFood, setCategory, setCount, setLike, setRaw, type FoodPage } from './own.svelte';
  let { p }: { p: FoodPage } = $props();
  const d = $derived(p.d), check = $derived(p.check), one = $derived(COUNTS.find(([id]) => id === d.count)?.[2]), basic = $derived(d.category === 'Basics');
  // Whoever doesn't see calories isn't asked to copy them either.
  const values = $derived([['like', 'Like another food'], ...(check || numbers() || d.values === 'packet' ? [['packet', 'On the packet']] : []), ['none', "I don't know"]] as [typeof d.values, string][]);
  const likes = $derived((everyones()?.foods || []).filter(f => !f.shared && (f.per || f.spoon)));
  const flip = (id: string) => { d.has = d.has.includes(id) ? d.has.filter(x => x !== id) : [...d.has, id]; };
  const HERE = ['name', 'like', 'grams'], rest = $derived(p.wrong && !HERE.includes(p.wrong.field) && !p.wrong.field.startsWith('packet.'));
</script>

{#snippet err(field: string)}{#if p.wrong?.field === field}<p role="alert" class="err">{p.wrong.words}</p>{/if}{/snippet}

<form onsubmit={event => { event.preventDefault(); if (check?.meal) keepFood(p); else if (check) addFood(p); else saveFood(p); }} novalidate class="own-form">
  {#if check}{#if check.request}<p class="muted">{check.request.from} asked {onDay(check.request.asked_on)}. Correct what needs it. They keep their own version.</p>{:else if check.meal}<p class="muted">Nobody else has this food yet. It is added together with {check.meal.d.name}.</p>{:else}<p class="muted">Everyone gets what you change here, and so do the meals with it.</p>{/if}<AlikeList {p} />{/if}
  <div class="own-part"><label class="field-l">What is it called?<input id="own-name" bind:value={d.name} data-field="name" maxlength="40" autocomplete="off" placeholder="Prekese syrup, for example" aria-invalid={p.wrong?.field === 'name'} class="input" /></label>{@render err('name')}</div>
  <label class="field-l">Where does it go on your list?<select value={d.category} onchange={event => setCategory(d, event.currentTarget.value)} class="input">{#each STALLS as [id, words] (id)}<option value={id}>{words}</option>{/each}</select></label>
  {#if d.category === 'Proteins'}<label class="field-l">Is it raw when you buy it?<select value={d.raw} onchange={event => setRaw(d, event.currentTarget.value)} class="input">{#each RAW as [id, words] (id)}<option value={id}>{words}</option>{/each}</select></label>{/if}
  <label class="field-l">How do you count it?<select value={d.count} onchange={event => setCount(d, event.currentTarget.value)} class="input">{#each COUNTS as [id, words] (id)}<option value={id}>{words}</option>{/each}</select></label>
  <section class="own-part"><h3>Food values</h3>
    <Choice label="Food values" options={values} value={d.values} pick={v => { d.values = v; p.wrong = null; }} look="page" />
    {#if d.values === 'like'}<label class="field-l">Which food is it most like?<select value={d.like} onchange={event => setLike(d, event.currentTarget.value)} data-field="like" class="input"><option value="">Choose one</option>
      {#each STALLS as [id, words] (id)}<optgroup label={words}>{#each likes.filter(f => f.category === id) as f (f.id)}<option value={f.id}>{f.name}</option>{/each}</optgroup>{/each}</select></label>{@render err('like')}
    {:else if d.values === 'packet'}<p class="sm muted">Copy the figures for 100 g.</p>
      <div class="own-four"><Number label="Calories (kcal)" bind:value={d.packet.kcal} field="packet.kcal" wrong={p.wrong} silent /><Number label="Protein (g)" bind:value={d.packet.protein} field="packet.protein" wrong={p.wrong} silent /><Number label="Fat (g)" bind:value={d.packet.fat} field="packet.fat" wrong={p.wrong} silent /><Number label="Carbs (g)" bind:value={d.packet.carbs} field="packet.carbs" wrong={p.wrong} silent /></div>
      {#if p.wrong?.field.startsWith('packet.')}<p role="alert" class="err">{p.wrong.words}</p>{/if}
    {:else if check}<p class="muted">It needs food values before everyone can have it.</p>
    {:else}<p class="muted">That's fine. Meals with it say that the food values aren't known, and the app doesn't put them in your weeks by itself.</p>{/if}
    {#if d.values !== 'none' && d.count !== 'g'}<Number label="About how many grams is one{one ? ` ${one}` : ''}?" bind:value={d.grams} field="grams" wrong={p.wrong} about="A guess is fine. An egg is about 50 g, and a full cup of rice about 190 g." />{/if}</section>
  <section class="own-part"><h3>Does it have any of these in it?</h3><p class="sm muted">Then the app keeps it away from anyone who avoids them.{d.values === 'like' && d.like ? ` We ticked what ${foodOf(d.like)?.name.toLowerCase()} has. Check that it is right for yours.` : ''}</p>
    <div class="foods">{#each [...library()!.avoid.map(a => [a.id, a.name]), ['meat', 'Any other meat']] as [id, words] (id)}<TickRow name={words} on={d.has.includes(id)} toggle={() => flip(id)} />{/each}</div></section>
  {#if basic && check}{''}
  {:else if basic}<label class="field-l">How often do you buy it?<select value={String(d.every)} onchange={event => { d.every = +event.currentTarget.value; }} class="input">{#each HOW_OFTEN as [weeks, words] (weeks)}<option value={String(weeks)}>{weeks ? words : 'Only when a meal needs it'}</option>{/each}</select></label>
  {:else if d.raw}<p class="note info">Raw fish and meat keep for 2 days in the fridge, or 4 weeks in the freezer. The app plans your shopping around that.</p>
  {:else}<section class="own-part"><h3>How long it lasts</h3>
    <Choice label="Where do you keep it" options={[['cupboard', PLACES.cupboard], ['fridge', PLACES.fridge]]} value={d.keep.place} pick={place => { d.keep.place = place as typeof d.keep.place; }} look="page" />
    <label class="field-l">How long does it last there?<select value={String(d.keep.days)} onchange={event => { d.keep.days = +event.currentTarget.value; }} class="input">{#each [3, 7, 14, 28] as days (days)}<option value={String(days)}>{LASTS[days]}</option>{/each}</select></label></section>{/if}
  {#if rest}<p role="alert" class="err">{p.wrong!.words}</p>{/if}
  {#if !p.isNew && !check}<Everyone {p} />{/if}
  <button type="submit" disabled={changing.busy} class="btn big">{check ? check.meal ? 'Done' : check.request ? 'Add it for everyone' : 'Save for everyone' : p.isNew ? 'Save this food' : 'Save changes'}</button>
  {#if check}{#if !check.meal}<button type="button" onclick={() => goReason(p)} disabled={changing.busy} class="btn {check.request ? 'quiet' : 'danger'}">{check.request ? "Don't add it" : 'Take it out for everyone'}</button>{/if}
  {:else if !p.isNew}<button type="button" onclick={() => removeFood(p)} disabled={changing.busy} class="btn danger">Delete this food</button>{/if}
</form>
