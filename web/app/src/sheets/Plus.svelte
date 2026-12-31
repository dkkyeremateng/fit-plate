<script lang="ts" module>
  import { openSheet } from '../core/ui.svelte';
  export const openPlus = () => openSheet('plus', { title: 'Log something', pop: true });
</script>

<script lang="ts">
  import { data, today } from '../core/store.svelte';
  import { openPast } from '../core/history.svelte';
  import { inWeek, myDays, toggleWalk, walkedOn, weighedToday } from '../core/progress.svelte';
  import { closeSheet } from '../core/ui.svelte';
  import GoRow from '../parts/GoRow.svelte';
  import Icon from '../parts/Icon.svelte';
  import WeighIn from '../parts/WeighIn.svelte';
  const days = $derived(myDays()), kg = $derived(weighedToday());
</script>

{#if days}
  <section class="slab"><h3>Weight</h3>{#if kg}<p class="muted">{kg.toFixed(1)} kg saved today. A new one takes its place.</p>{/if}<WeighIn done={() => closeSheet('plus')} /></section>
  <section class="slab"><h3>Moving</h3><div class="go-rows">
    <button type="button" role="switch" aria-checked={walkedOn(today())} onclick={() => toggleWalk(today())} class="go-row" style="--c:var(--lime)"><span class="go-pic"><Icon name="walk" /></span><span class="grow"><span class="b">A walk today</span><br /><span class="sm muted">{inWeek(days.walks)} of {days.goals.walks} this week</span></span><span class="switch"><i></i></span></button>
    {#if data.training.solo}<GoRow name="A workout from another day" about="Add what you did, set by set" icon="train" go={() => { closeSheet('plus'); openPast(); }} />{/if}
  </div></section>
{:else}<p>Go online once to get your progress. After that, you can log without a connection.</p>{/if}
