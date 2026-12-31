<script lang="ts">
  import { library, type Food } from '../core/food.svelte';
  import { basicOf, change, changing, eachDay, HOW_OFTEN, shortDay } from '../core/market.svelte';
  import { addDays, data, today } from '../core/store.svelte';
  import FoodPic from '../parts/FoodPic.svelte';
  const foods = $derived((library()?.foods || []).filter(f => f.usual_weeks)), both = $derived(data.market?.shared && data.partner ? ` ${data.partner.name} sees the same ones.` : '');
  function due(id: string) {
    const basic = basicOf(id)!;
    return basic.ticked ? 'Ticked on your list' : !basic.next_on || basic.next_on < addDays(today(), 7) ? "On this week's list" : `Next on ${shortDay(basic.next_on)}`;
  }
  // The box shows what is saved, also when a change didn't go through.
  async function set(f: Food, box: HTMLSelectElement) { if (!await change('PUT', `/basics/${f.id}`, { every_weeks: +box.value })) box.value = String(basicOf(f.id)?.every_weeks || 0); }
</script>

<p class="muted">Things for the whole house that no single meal works out. Say how often you buy each one, and it joins your list when it is due.{both}</p>
<div class="rule">{#each foods as f (f.id)}{const basic = $derived(basicOf(f.id))}{const each = $derived(eachDay(f))}
  <div class="basic-row"><FoodPic id={f.id} /><span class="grow"><span class="b">{f.name}</span><br /><span class="sm muted">{f.unit?.[0]}</span></span>
    <select value={String(basic?.every_weeks || 0)} onchange={event => set(f, event.currentTarget)} disabled={changing.busy} aria-label="How often you buy {f.name.toLowerCase()}" class="input">{#each HOW_OFTEN as [weeks, words] (weeks)}<option value={String(weeks)}>{words}</option>{/each}</select>
    <p class="basic-say sm" role="status">{#if basic}<span class="muted">{due(f.id)}{each ? '.' : ''}</span>{#if each}{' '}<span class={each.over ? 'b' : 'muted'}>That is about {each.each} g a day {each.people > 1 ? 'for each of you' : 'if only you use it'}. The national guidelines say {each.most} g at most.</span>{/if}{/if}</p></div>{/each}</div>
<p class="sm muted">Can't find something? Add it by name at the end of your list.</p>
