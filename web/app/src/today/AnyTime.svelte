<script lang="ts">
  // Things without a time: a walk, and today's weight.
  import { today } from '../core/store.svelte';
  import { inWeek, myDays, openWeights, toggleWalk, walkedOn, weighedToday } from '../core/progress.svelte';
  import Icon from '../parts/Icon.svelte';
  import { openPlus } from '../sheets/Plus.svelte';
  const days = $derived(myDays()), walked = $derived(walkedOn(today())), kg = $derived(weighedToday());
</script>

{#if days}
  <section class="any"><h2>Any time today</h2>
    <div class="any-two">
      <button type="button" role="switch" aria-checked={walked} onclick={() => toggleWalk(today())} class={['any-one', { done: walked }]}><Icon name="walk" /><b>{walked ? 'Walked today' : 'Go for a walk'}</b><span class="sm">{inWeek(days.walks)} of {days.goals.walks} this week</span><span class="tock">{#if walked}<Icon name="check" heavy={3.2} />{/if}</span></button>
      <button type="button" onclick={() => kg ? openWeights(true) : openPlus()} class={['any-one', { done: !!kg }]}><Icon name="scale" /><b>{kg ? `${kg.toFixed(1)} kg` : 'Weigh in'}</b><span class="sm">{kg ? 'Saved today' : 'Three days a week is plenty'}</span><span class="tock">{#if kg}<Icon name="check" heavy={3.2} />{/if}</span></button>
    </div>
  </section>
{/if}
