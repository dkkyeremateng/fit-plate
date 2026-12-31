<script lang="ts">
  import { library, type Food } from '../core/food.svelte';
  import { basicWords, change, changing, eachDay, oftenFor, oftenOf } from '../core/market.svelte';
  import { data } from '../core/store.svelte';
  import FoodPic from '../parts/FoodPic.svelte';
  const foods = $derived((library()?.foods || []).filter(f => f.usual_weeks)), both = $derived(data.market?.shared && data.partner ? ` ${data.partner.name} sees the same ones.` : '');
  const word = (every: number | null) => every === null ? 'meal' : String(every);
  // The box shows what is saved, also when a change didn't go through.
  async function set(f: Food, box: HTMLSelectElement) { if (!await change('PUT', `/basics/${f.id}`, { every_weeks: box.value === 'meal' ? null : +box.value })) box.value = word(oftenOf(f)); }
</script>

<p class="muted">Each of these joins your market list when a planned meal needs it and you are due for more. If you also use one outside your meals, like tea or seasoning cubes, say how often you buy it.{both}</p>
<div class="rule">{#each foods as f (f.id)}{const words = $derived(basicWords(f))}{const each = $derived(eachDay(f))}
  <div class="basic-row"><FoodPic id={f.id} /><span class="grow"><span class="b">{f.name}</span><br /><span class="sm muted">{f.unit?.[0]}</span></span>
    <select value={word(oftenOf(f))} onchange={event => set(f, event.currentTarget)} disabled={changing.busy} aria-label="How often you buy {f.name.toLowerCase()}" class="input">{#each oftenFor(f) as [weeks, choice] (weeks)}<option value={word(weeks)}>{choice}</option>{/each}</select>
    <p class="basic-say sm" role="status">{#if words}<span class="muted">{words}{each ? '.' : ''}</span>{/if}{#if each}{' '}<span class={each.over ? 'b' : 'muted'}>That is about {each.each} g a day {each.people > 1 ? 'for each of you' : 'if only you use it'}. The national guidelines say {each.most} g at most.</span>{/if}</p></div>{/each}</div>
<p class="sm muted">Can't find something? Add it by name at the end of your list.</p>
