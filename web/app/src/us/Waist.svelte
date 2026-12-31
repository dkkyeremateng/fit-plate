<script lang="ts">
  import { dayWords } from '../core/store.svelte';
  import { openWaist, waistChange, type Waist } from '../core/progress.svelte';
  import Chart from '../parts/Chart.svelte';
  let { list, mine }: { list: Waist[]; mine: boolean } = $props();
  const short = (day: string) => dayWords(day, { day: 'numeric', month: 'short' });
  const now = $derived(list.at(-1)), change = $derived(waistChange(list));
</script>

<section class="slab weight">
  <div class="split top"><div><h2>Waist</h2>{#if now}<p class="sm muted">Measured {short(now.logged_on)}</p>{/if}</div>{#if now}<div class="w-now"><p class="fig tab">{now.waist_cm.toFixed(1)} <small>cm</small></p>{#if change}<p class="sm">{change.cm ? `${change.cm > 0 ? 'Up' : 'Down'} ${Math.abs(change.cm).toFixed(1)} cm` : 'Same'} since {short(change.since)}</p>{/if}</div>{/if}</div>
  {#if list.length > 1}<Chart days={list.map(w => ({ day: w.logged_on, value: w.waist_cm, average: w.waist_cm }))} label="Waist" unit="cm" />
  {:else if !now}<p class="muted">{mine ? 'Another way to see change, if you want one. Once a month is enough. Only you see it, unless you share it.' : 'No measurements yet.'}</p>{/if}
  {#if mine}<button type="button" onclick={() => openWaist(true)} class="btn soft">{now ? 'Add a measurement' : 'Measure your waist'}</button>{:else if now}<button type="button" onclick={() => openWaist(false)} class="link start">All measurements</button>{/if}
</section>
