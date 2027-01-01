<script lang="ts">
  import { addDays, data, today } from '../core/store.svelte';
  import { openWeights, trend, weighedToday, type Weight } from '../core/progress.svelte';
  import Chart from '../parts/Chart.svelte';
  import Choice from '../parts/Choice.svelte';
  import WeighIn from '../parts/WeighIn.svelte';
  let { list, mine }: { list: Weight[]; mine: boolean } = $props();
  const SHORT = 92; // days on the chart at first
  let span = $state(SHORT);
  const now = $derived(trend(list)), from = $derived(addDays(today(), -SHORT)), long = $derived(!!list.length && list[0].logged_on < from);
  const shown = $derived(long && span === SHORT ? now.days.filter(w => w.logged_on >= from) : now.days);
  const change = $derived(now.change === null ? '' : now.change === 0 ? 'Same as last week' : `${now.change > 0 ? 'Up' : 'Down'} ${Math.abs(now.change).toFixed(1)} kg on last week`);
</script>

<section class="slab weight">
  <div class="split top"><div><h2>Weight</h2><p class="sm muted">7-day average</p></div>{#if now.kg}<div class="w-now"><p class="fig tab">{now.kg.toFixed(1)} <small>kg</small></p><p class="sm">{change}</p></div>{/if}</div>
  {#if long}<Choice label="How far back" options={[[SHORT, '3 months'], [366, '1 year']]} value={span} pick={v => { span = v; }} />{/if}
  {#if shown.length}<Chart days={shown.map(w => ({ day: w.logged_on, value: w.weight_kg, average: w.average_kg }))} label="Weight" unit="kg" />
  {:else}<p class="muted">{list.length ? 'No weights in the last three months.' : mine ? 'Save your first weight to start the chart.' : 'No weights yet.'}</p>{/if}
  {#if mine && !weighedToday()}<WeighIn />{/if}
  {#if list.length || mine}<button type="button" onclick={() => openWeights(mine)} class="link start">{list.length ? 'All weights' : 'Another day'}</button>{/if}
</section>
