<script lang="ts">
  // Every step of the warm-up, cool-down or gentle session that is running.
  import { led } from '../core/follow.svelte';
  import Thumb from '../figures/Thumb.svelte';
  import Icon from '../parts/Icon.svelte';
  import WaysOut from './WaysOut.svelte';
  const warm = $derived(led.warm!), list = $derived(warm.steps.filter(m => m.turn !== 2)), on = $derived(warm.steps[warm.i].at ?? warm.i);
</script>

<ol class="p-steps">{#each list as m, n (n)}<li aria-current={n === on ? 'step' : undefined} class={{ now: n === on }}><Thumb id={m.move} look="lime" /><span class="grow">{m.name}</span><span class="sm muted tab">{m.seconds} s{m.per_side ? ` each ${m.per_side}` : ''}</span>{#if n < on}<span class="tock"><span class="sr">Done</span><Icon name="check" heavy={3.2} /></span>{/if}</li>{/each}</ol>
{#if !warm.cool && !warm.over}<WaysOut />{/if}
