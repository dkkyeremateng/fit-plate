<script lang="ts">
  // The fasting hours before the first meal, or after the last one.
  import { clockWords, eatingHours, leftWords, minuteNow } from '../core/meals.svelte';
  import { today } from '../core/store.svelte';
  import Icon from '../parts/Icon.svelte';
  import { openFast } from './blocks';
  let { end = false, day }: { end?: boolean; day: string } = $props();
  const eat = $derived(eatingHours()!), now = $derived(minuteNow()), here = $derived(day === today()), on = $derived(here && (end ? now >= eat.to : now < eat.from)), over = $derived(here ? !end && !on : day < today());
  const left = $derived(Math.max(1, (now < eat.from ? eat.from : eat.from + 1440) - now));
</script>

{#if on}<li class="tl fast now"><button type="button" onclick={() => openFast(day)} class="now-block night"><span class="now-words"><span class="at"><Icon name="fast" />Fasting</span><b class="now-t">{leftWords(left)} to go</b><span>You can eat from {clockWords(eat.from)}. Water, plain tea and black coffee are fine.</span></span></button></li>
{:else}<li class={['tl fast', { done: over }]}><button type="button" onclick={() => openFast(day)} class="tl-main"><span class="node"><Icon name="fast" /></span><span class="tl-words"><b>{end ? `Fasting from ${clockWords(eat.to)}` : `${over ? 'Fasted' : 'Fasting'} until ${clockWords(eat.from)}`}</b>{#if !over}<span class="sm">{end ? `Until ${clockWords(eat.from)} the next day` : `Your eating hours end at ${clockWords(eat.to)}`}</span>{/if}</span></button>{#if over}<span class="tock"><Icon name="check" heavy={3.2} /></span>{/if}</li>{/if}
