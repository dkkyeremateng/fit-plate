<script lang="ts">
  // The fasting hours before the first meal, or after the last one. big: nothing else comes before it is over.
  import { ateEarly, ateLate, clockWords, eatingHours, leftWords, minuteNow, realFast } from '../core/meals.svelte';
  import { addDays, today } from '../core/store.svelte';
  import Icon from '../parts/Icon.svelte';
  import { openFast } from './blocks';
  let { end = false, big = false, day }: { end?: boolean; big?: boolean; day: string } = $props();
  const eat = $derived(eatingHours(day)!), then = $derived(eatingHours(addDays(day, 1))!.from), now = $derived(minuteNow()), here = $derived(day === today()), on = $derived(here && (end ? now >= eat.to : now < eat.from)), over = $derived(here ? !end && !on : day < today());
  const next = $derived(end ? then : eat.from), left = $derived(Math.max(1, (end ? next + 1440 : next) - now)), real = $derived(on ? realFast() : null);
</script>

{#if on && big}<li class="tl fast now"><button type="button" onclick={() => openFast(day)} class="now-block night"><span class="now-words"><span class="at"><Icon name="fast" />Fasting</span><b class="now-t">{leftWords(left)} to go</b>{#if real}<span>{real.words}</span>{/if}<span>You can eat from {clockWords(next)}. Water, plain tea and black coffee are fine.</span>{#if real?.start?.from}<span class="now-more">{real.start.name}?</span>{/if}</span></button></li>
{:else if on}<li class="tl fast"><button type="button" onclick={() => openFast(day)} class="tl-main"><span class="node"><Icon name="fast" /></span><span class="tl-words"><b>Fasting, {leftWords(left)} to go</b><span class="sm">You can eat from {clockWords(next)}.{#if real?.start?.from}{' '}<span class="now-more">{real.start.name}?</span>{/if}</span></span></button></li>
{:else}<li class={['tl fast', { done: over }]}><button type="button" onclick={() => openFast(day)} class="tl-main"><span class="node"><Icon name="fast" /></span><span class="tl-words"><b>{end ? `Fasting from ${clockWords(ateLate(day) ?? eat.to)}` : `${over ? 'Fasted' : 'Fasting'} until ${clockWords(ateEarly(day) ?? eat.from)}`}</b>{#if !over}<span class="sm">{end ? `Until ${clockWords(then)} the next day` : `Your eating hours end at ${clockWords(eat.to)}`}</span>{/if}</span></button>{#if over}<span class="tock"><Icon name="check" heavy={3.2} /></span>{/if}</li>{/if}
