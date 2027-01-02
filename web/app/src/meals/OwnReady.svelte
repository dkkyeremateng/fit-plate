<script lang="ts">
  // Something they buy ready, like a bottle of malt or a meat pie: its name, when they have it and what the label says. No pot and no steps.
  import { library, type Size } from '../core/food.svelte';
  import { LABEL as FROM, lookOn, lookUnasked } from '../core/estimates.svelte';
  import { changing, numbers, shared } from '../core/meals.svelte';
  import Choice from '../parts/Choice.svelte';
  import Icon from '../parts/Icon.svelte';
  import LookAsk from '../parts/LookAsk.svelte';
  import NameIdeas from '../parts/NameIdeas.svelte';
  import Number from '../parts/Number.svelte';
  import TickRow from '../parts/TickRow.svelte';
  import { addPicture, callReady, dropPicture, forWhom, inOne, nameFrom, readLabel, removeMeal, saveMeal, type MealPage } from './own.svelte';
  let { p }: { p: MealPage } = $props();
  const d = $derived(p.d), r = $derived(p.d.ready!), one = $derived(inOne(r)), step = $derived(p.photo);
  const WHEN: [Size, string][] = [['breakfast', 'Breakfast'], ['main', 'Lunch or dinner'], ['snack', 'Snack']];
  // Whoever doesn't see calories isn't asked to copy them either.
  const values = $derived([...(numbers() || r.values !== 'none' ? [['hundred', 'For 100 g or 100 ml'], ['one', 'For all of it']] : []), ['none', "I don't know"]] as [typeof r.values, string][]);
  const flip = (id: string) => { r.has = r.has.includes(id) ? r.has.filter(x => x !== id) : [...r.has, id]; };
  // Labels give kJ too, which is about four times as much.
  const kj = $derived.by(() => { const { kcal, protein, fat, carbs } = r.label, made = (protein || 0) * 4 + (fat || 0) * 9 + (carbs || 0) * 4; return r.values !== 'none' && made > 20 && (kcal || 0) > made * 3.8 && (kcal || 0) < made * 4.6; });
  const reads = $derived(!!d.url && numbers() && (lookOn() || lookUnasked()) && !step?.asking);
  const LABEL = 'ready.values.', HERE = ['name', 'picture', 'label', 'ready.size'], rest = $derived(p.wrong && !HERE.includes(p.wrong.field) && !p.wrong.field.startsWith(LABEL));
</script>

{#snippet err(field: string)}{#if p.wrong?.field === field}<p role="alert" class="err">{p.wrong.words}</p>{/if}{/snippet}

<form onsubmit={event => { event.preventDefault(); saveMeal(p); }} oninput={event => { p.wrong = null; if ((event.target as HTMLElement).dataset.field?.startsWith(LABEL)) r.from = ''; }} novalidate class="own-form">
  <section class="own-part">
    {#if d.url}<img src={d.url} alt="What you buy" class="log-photo low" />{/if}
    <div class={{ pair: !!d.url }}><label class="btn {d.url ? 'quiet' : 'soft'} file"><input type="file" accept="image/*" onchange={event => addPicture(p, event.currentTarget)} disabled={!!step?.naming.busy} data-field="picture" />{d.url ? 'Change the photo' : 'Add a picture'}</label>{#if d.url}<button type="button" onclick={() => dropPicture(p)} class="btn quiet">Remove the photo</button>{/if}</div>
    {@render err('picture')}
    <p class="sm muted">Optional. Only {forWhom()} can see it.</p></section>
  {#if step?.asking && lookUnasked()}<LookAsk yes={() => { step.asking = false; nameFrom(p); }} no={() => { p.photo = undefined; }} />
  {:else if step && d.url && lookOn()}<NameIdeas naming={step.naming} name={d.name} pick={x => callReady(p, x)} words={step.naming.names.length > 1 ? '' : 'Check that it is right.'} />{/if}
  <div class="own-part"><label class="field-l">What is it called?<input bind:value={d.name} data-field="name" maxlength="50" autocomplete="off" placeholder="Bottle of malt, for example" aria-invalid={p.wrong?.field === 'name'} class="input" /></label>{@render err('name')}</div>
  <div class="own-part"><p class="b">When do you have it?</p><Choice label="When do you have it" options={WHEN} value={d.suits} pick={v => { d.suits = v; }} look="page" /></div>
  <section class="own-part" data-part="label"><h3>What the label says</h3>
    {#if reads}{#if p.seeing === 'ask' && lookUnasked()}<LookAsk yes={() => { p.seeing = ''; readLabel(p); }} no={() => { p.seeing = ''; }} />
      {:else if p.seeing === 'busy'}<p role="status" class="note info">Looking at your picture. This takes about 10 seconds.</p>
      {:else}<button type="button" onclick={() => readLabel(p)} disabled={!!step?.naming.busy} class="btn soft"><Icon name="camera" />Fill it in from the picture</button>{/if}
      {@render err('label')}{/if}
    {#if r.from}<p class="note info">{r.from === 'guess' ? "An estimate from your picture, because it shows no label we know." : `${FROM[r.from]}.`}</p>{/if}
    <Choice label="What the label says" options={values} value={r.values} pick={v => { r.values = v; r.from = ''; p.wrong = null; }} look="page" />
    {#if r.values === 'none'}<p class="muted">That's fine. You can still log it and plan it, without calories.</p>
    {:else}<p class="sm muted">{r.values === 'one' ? 'Copy the figures for the whole bottle, packet or portion.' : 'Copy the figures for 100 g, or for 100 ml of a drink.'}</p>
      <div class="own-four"><Number label="Calories (kcal)" bind:value={r.label.kcal} field="ready.values.kcal" wrong={p.wrong} silent /><Number label="Protein (g)" bind:value={r.label.protein} field="ready.values.protein" wrong={p.wrong} silent /><Number label="Fat (g)" bind:value={r.label.fat} field="ready.values.fat" wrong={p.wrong} silent /><Number label="Carbs (g)" bind:value={r.label.carbs} field="ready.values.carbs" wrong={p.wrong} silent /></div>
      {#if p.wrong?.field.startsWith(LABEL)}<p role="alert" class="err">{p.wrong.words}</p>{/if}
      {#if r.values === 'hundred'}<Number label="How much is in one, in g or ml?" bind:value={r.size} field="ready.size" wrong={p.wrong} about="A small glass bottle is often 300 or 330 ml." />{/if}
      <div role="status">{#if kj}<p class="note">That looks like the figure in kJ. Labels give both, and kcal is the smaller one.</p>{:else if one}<p class="note info">One has about <b>{one.kcal} kcal</b>, {one.protein} g of protein, {one.carbs} g of carbs and {one.fat} g of fat.</p>{/if}</div>{/if}</section>
  <section class="own-part"><h3>Does it have any of these in it?</h3><p class="sm muted">Then the app warns anyone who avoids them.</p>
    <div class="foods">{#each [...library()!.avoid.map(a => [a.id, a.name]), ['meat', 'Any other meat']] as [id, words] (id)}<TickRow name={words} on={r.has.includes(id)} toggle={() => flip(id)} />{/each}</div></section>
  <section class="own-part"><h3>How long does it keep?</h3>
    <Choice label="How long does it keep" options={[['weeks', 'For weeks'], ['days', 'A few days, in the fridge']]} value={r.lasts} pick={v => { r.lasts = v as typeof r.lasts; }} look="page" />
    <p class="sm muted">When it is in your week, it goes on your market list.</p></section>
  {#if r.values !== 'none'}<TickRow name="Let the app put it in {shared() ? 'our' : 'my'} weeks" about={d.planned ? '' : 'It only comes up when someone chooses it'} on={d.planned} toggle={() => { d.planned = !d.planned; }} />{/if}
  <div class="save-bar">{#if rest}<p role="alert" class="err">{p.wrong!.words}</p>{/if}
    <button type="submit" disabled={changing.busy || p.seeing === 'busy'} class="btn big">{p.isNew ? 'Save it' : 'Save changes'}</button></div>
  {#if !p.isNew}<button type="button" onclick={() => removeMeal(p)} disabled={changing.busy} class="btn danger">Delete it</button>{/if}
</form>
