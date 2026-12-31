<script lang="ts">
  // The day as a line, with a mark at the time it is now.
  import { clock, eatingHours, minuteNow } from '../core/meals.svelte';
  import { today } from '../core/store.svelte';
  import { dayItems, nowItem } from './day.svelte';
  import FastRow from './FastRow.svelte';
  import Now from './Now.svelte';
  import Row from './Row.svelte';
  let { day }: { day: string } = $props();
  const items = $derived(dayItems(day)), here = $derived(day === today()), now = $derived(here ? nowItem(items) : null), minute = $derived(minuteNow()), eat = $derived(eatingHours(day));
  // Where the mark goes: before the fast that is running, before the first thing still to come, or at the end.
  const mark = $derived.by(() => {
    if (!here) return -2;
    if (eat && minute < eat.from) return -1;
    const at = items.findIndex(x => x === now ? true : x.at > minute && !x.done);
    return at < 0 ? items.length : at;
  });
</script>

{#snippet line()}<li class="now-line" aria-label="Now, {clock(minute)}"><span>{clock(minute)}</span></li>{/snippet}
<ol class="line">
  {#if eat}{#if mark === -1}{@render line()}{/if}<FastRow {day} />{/if}
  {#each items as x, i (x.id)}{#if mark === i}{@render line()}{/if}{#if x === now}<li class="tl now {x.kind}"><Now {x} {day} /></li>{:else}<Row {x} {day} />{/if}{/each}
  {#if mark === items.length}{@render line()}{/if}
  {#if eat}<FastRow end {day} />{/if}
</ol>
