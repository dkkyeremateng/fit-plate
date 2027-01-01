<script lang="ts">
  // What suits today, when that is not training as planned. The workout stays right below it.
  // Once you have stretched it is one short line with a tick.
  import { restToday, type Advice } from '../core/advice.svelte';
  import { gentleDone } from '../core/gentle.svelte';
  import { openTab } from '../core/ui.svelte';
  import Icon from '../parts/Icon.svelte';
  let { advice }: { advice: Advice } = $props();
  const resting = $derived(advice.wait === 'resting'), stretched = $derived(advice.wait && gentleDone('stretch'));
</script>

{#if stretched}
  <section class="now-block lilac stretched">
    <button type="button" onclick={() => openTab('recovery')} class="stretched-top"><span class="tock big"><Icon name="check" heavy={3.2} /></span><span class="grow"><b>You stretched today</b><br /><span class="sm">{resting ? advice.brief : advice.text}</span></span><Icon name="right" look="end" /></button>
    {#if resting}<button type="button" onclick={restToday} class="link start">Make it a rest day</button>{/if}
  </section>
{:else}
  <section class="now-block lilac">
    <button type="button" onclick={() => openTab('recovery')} class="now-top"><span class="now-words"><span class="at"><Icon name="recovery" />For today</span><b class="now-t">{advice.title}</b><span>{advice.text}</span></span><Icon name="right" look="end" /></button>
    <div class={['now-do', { 'two-do': resting }]}>
      <button type="button" onclick={advice.go.act} class="btn big">{advice.go.words}</button>
      {#if resting}<button type="button" onclick={restToday} class="btn glass">Make it a rest day</button>{/if}
    </div>
  </section>
{/if}
