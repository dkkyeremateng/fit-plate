<script lang="ts">
  // What is in the kitchen already. The planned meals use it first, so the lists only ask for the rest.
  import { library, type Food } from '../core/food.svelte';
  import { amountWords, enough, homeOf, homeWords, isPack, measuresOf, setHome, shopping, STALLS } from '../core/market.svelte';
  import { data, sub } from '../core/store.svelte';
  import Find from '../parts/Find.svelte';
  import FoodPic from '../parts/FoodPic.svelte';
  import NumInput from '../parts/NumInput.svelte';
  import { plainName } from './keeping.svelte';
  // What keeps comes first: that is what a kitchen most often has.
  const FIRST = ['Starches', 'Dry Goods & Oils', 'Basics', 'Proteins', 'Greens & Veg'].map(id => STALLS.find(([category]) => category === id)!);
  let typed = $state(''), open = $state<{ id: string; n: number | null; unit: number } | null>(null), wrong = $state(''), box = $state<HTMLInputElement>();
  $effect(() => { box?.focus({ preventScroll: true }); });
  const list = $derived(shopping()), rows = $derived((list?.rows || []).filter(r => r.food)), both = $derived(data.market?.shared && data.partner ? ` ${data.partner.name} sees the same.` : '');
  // What the list is for, and what they have. Something they just counted stays in its place.
  const ids = $derived(new Set([...rows.map(r => r.id), ...(list?.atHome || []), ...(data.market?.home || []).map(h => h.food_id)]));
  const words = $derived(typed.toLowerCase().split(/\s+/).filter(Boolean)), foods = $derived((library()?.foods || []).filter(f => words.length ? words.every(w => f.name.toLowerCase().includes(w)) : ids.has(f.id)));
  const needs = (f: Food) => { const row = rows.find(r => r.id === f.id && !r.done); return row ? `To buy: ${amountWords(row)}` : rows.some(r => r.id === f.id) ? 'Ticked on your list' : ''; };
  function change(f: Food) {
    const units = measuresOf(f), left = homeOf(f.id)?.left;
    wrong = '';
    open = open?.id === f.id ? null : { id: f.id, n: left ? Math.round(left / units[0].size * 100) / 100 : null, unit: 0 };
  }
  function keep(event: SubmitEvent, f: Food) {
    event.preventDefault();
    const n = open!.n;
    if (n === null || !(n >= 0 && n <= 10000)) { wrong = 'Enter one number, for example 2 or 1.5.'; return; }
    setHome(f, { amount: Math.round(n * measuresOf(f)[open!.unit].size * 1000) / 1000 });
    open = null;
  }
</script>

<p class="muted">Say what you have before you shop, and your list only asks for the rest.{both} What you ticked for a food is part of what you count here.</p>
{#if !sub.online}<p class="note">You need a connection to change this.</p>{/if}
<div class="found"><Find label="Find a food" bind:value={typed} none={!!words.length && !foods.length} />
  {#each FIRST as [category, title] (category)}{const these = $derived(foods.filter(f => f.category === category))}{#if these.length}
    <section><h3 class="keep-h">{title}</h3><div class="rule">{#each these as f (f.id)}{const have = $derived(homeOf(f.id))}{const name = $derived(plainName(f))}{const units = $derived(measuresOf(f))}
      <div class="stock-row" data-food={f.id}><FoodPic id={f.id} /><span class="grow"><span class="b">{f.name}</span><br /><span class={['sm', have ? 'mine' : 'muted']}>{have ? isPack(f) ? 'You have it' : `You have ${homeWords(f, have.left)}` : needs(f)}</span></span>
        <span class="stock-do">{#if isPack(f)}<button type="button" onclick={() => setHome(f, { amount: have ? 0 : 1 })} class="chip" aria-label={have ? `We don't have ${name}` : `We have ${name}`}>{have ? 'Take off' : 'We have it'}</button>
          {:else}{#if !have && enough(f)}<button type="button" onclick={() => { open = null; setHome(f, { enough_for: list!.id }); }} class="chip" aria-label="We have enough: {name}">Enough</button>{/if}<button type="button" onclick={() => change(f)} aria-expanded={open?.id === f.id} class="chip" aria-label={have ? `Change how much you have: ${name}` : `We have some: ${name}`}>{have ? 'Change' : 'Some'}</button>{/if}</span>
        {#if open?.id === f.id}<form onsubmit={event => keep(event, f)} novalidate class="stock-form"><label class="field-l">How much?<NumInput bind:value={open.n} bind:el={box} class="input" /></label>
          {#if units.length > 1}<label class="field-l">Measured in<select bind:value={open.unit} class="input">{#each units as u, i (u.name)}<option value={i}>{u.name}</option>{/each}</select></label>{:else if units[0].name}<p class="stock-unit">{units[0].name}</p>{/if}
          {#if f.raw && data.market && !data.market.has_freezer}<p class="sm muted">This counts for 2 days. Raw fish and meat don't keep longer in the fridge.</p>{/if}
          <p role="alert" class="err">{wrong}</p>
          <button type="submit" class="btn">Save</button>{#if have}<button type="button" onclick={() => { open = null; setHome(f, { amount: 0 }); }} class="btn quiet">We have none</button>{/if}</form>{/if}</div>{/each}</div></section>{/if}{/each}</div>
<p class="sm muted">Your planned meals use this up day by day. Fresh food only counts for as long as it keeps.</p>
