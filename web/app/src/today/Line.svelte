<script lang="ts">
  // The day as a line, with a mark at the time it is now. What is up now has the one big card.
  import { adviceToday } from '../core/advice.svelte';
  import { clock, eatingHours, minuteNow } from '../core/meals.svelte';
  import { today } from '../core/store.svelte';
  import Ask from './Ask.svelte';
  import { dayItems, type Up } from './day.svelte';
  import FastRow from './FastRow.svelte';
  import Now from './Now.svelte';
  import Row from './Row.svelte';
  import Suits from './Suits.svelte';
  let { day, up }: { day: string; up: Up } = $props();
  const items = $derived(dayItems(day)), here = $derived(day === today()), now = $derived(up?.card === 'item' ? up.x.id : ''), advice = $derived(up?.card === 'suits' || up?.card === 'when' ? adviceToday() : null), minute = $derived(minuteNow()), eat = $derived(eatingHours(day));
  // Where the mark goes: before the fast that is running, before the first thing still to come, or at the end.
  const mark = $derived.by(() => {
    if (!here) return -2;
    if (eat && minute < eat.from) return -1;
    const at = items.findIndex(x => x.id === now || advice && x.kind === 'workout' ? true : x.at > minute && !x.done);
    return at < 0 ? items.length : at;
  });
</script>

{#snippet suits()}{#if advice}<li class="tl now">{#if up?.card === 'when'}<Ask />{:else}<Suits {advice} />{/if}</li>{/if}{/snippet}
{#snippet line()}<li class="now-line" aria-label="Now, {clock(minute)}"><span>{clock(minute)}</span></li>{/snippet}
<ol class="line">
  {#if eat}{#if mark === -1}{@render line()}{/if}<FastRow {day} big={up?.card === 'fast'} />{#if mark === -1}{@render suits()}{/if}{/if}
  {#each items as x, i (x.id)}{#if mark === i}{@render line()}{@render suits()}{/if}{#if x.id === now}<li class="tl now {x.kind}"><Now {x} {day} /></li>{:else}<Row {x} {day} said={!!advice} />{/if}{/each}
  {#if mark === items.length}{@render line()}{@render suits()}{/if}
  {#if eat}<FastRow end {day} />{/if}
</ol>
