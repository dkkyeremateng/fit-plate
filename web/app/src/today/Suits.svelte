<script lang="ts">
  // What suits today, when that is not training as planned. The workout stays right below it.
  import { restToday, type Advice } from '../core/advice.svelte';
  import { gentleDone } from '../core/gentle.svelte';
  import { openTab } from '../core/ui.svelte';
  import Icon from '../parts/Icon.svelte';
  let { advice }: { advice: Advice } = $props();
  const resting = $derived(advice.wait === 'resting'), stretched = $derived(advice.wait && gentleDone('stretch'));
</script>

<section class="now-block lilac">
  <button type="button" onclick={() => openTab('recovery')} class="now-top"><span class="now-words"><span class="at"><Icon name="recovery" />{stretched ? 'Stretches done today' : 'For today'}</span><b class="now-t">{advice.title}</b><span>{advice.text}</span></span><Icon name="right" look="end" /></button>
  {#if !stretched || resting}<div class={['now-do', { 'two-do': resting && !stretched }]}>
    {#if !stretched}<button type="button" onclick={advice.go.act} class="btn big">{advice.go.words}</button>{/if}
    {#if resting}<button type="button" onclick={restToday} class={['btn', { glass: !stretched, big: stretched }]}>Make it a rest day</button>{/if}
  </div>{/if}
</section>
