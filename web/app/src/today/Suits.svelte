<script lang="ts">
  // What suits today, when that is not training as planned. The workout stays right below it.
  import { restToday, type Advice } from '../core/advice.svelte';
  import { openTab } from '../core/ui.svelte';
  import Icon from '../parts/Icon.svelte';
  let { advice }: { advice: Advice } = $props();
  const resting = $derived(advice.wait === 'resting');
</script>

<section class="now-block lilac">
  <button type="button" onclick={() => openTab('recovery')} class="now-top"><span class="now-words"><span class="at"><Icon name="recovery" />For today</span><b class="now-t">{advice.title}</b><span>{advice.text}</span></span><Icon name="right" look="end" /></button>
  <div class={['now-do', { 'two-do': resting }]}>
    <button type="button" onclick={advice.go.act} class="btn big">{advice.go.words}</button>
    {#if resting}<button type="button" onclick={restToday} class="btn glass">Make it a rest day</button>{/if}
  </div>
</section>
