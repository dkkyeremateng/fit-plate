<script lang="ts">
  // The meals they eat out every week. Every tap is saved, and a tap while that happens goes next.
  import { myTimes, shared } from '../core/meals.svelte';
  import { saveUsual, usualOut } from '../core/out.svelte';
  import { DAY_NAMES } from '../core/progress.svelte';
  import { data } from '../core/store.svelte';
  import { lower } from '../core/words';
  import OutNote from './OutNote.svelte';
  type Usual = { time_id: string; days: number[] }[];
  let want = $state<Usual | null>(null), saving = false;
  const now = $derived(want || usualOut()), times = $derived(myTimes()), ALL = [1, 2, 3, 4, 5, 6, 7];
  const daysOf = (time: string) => now.find(x => x.time_id === time)?.days || [];
  const whole = $derived(ALL.filter(day => times.every(t => daysOf(t.id).includes(day))));
  async function save(next: Usual) {
    want = next;
    if (saving) return;
    saving = true;
    let ok = true;
    while (want && ok) { const sent: Usual = want; ok = await saveUsual($state.snapshot(sent)); if (want === sent) want = null; }
    want = null;
    saving = false;
  }
  const put = (day: number, ids: string[], out: boolean) => save(times.map(t => ({ time_id: t.id, days: !ids.includes(t.id) ? daysOf(t.id) : out ? [...new Set([...daysOf(t.id), day])].sort() : daysOf(t.id).filter(d => d !== day) })).filter(x => x.days.length));
</script>

{#snippet row(name: string, days: number[], ids: string[])}<div class="stack" style="gap:8px"><p class="b">{name}</p>
  <div role="group" aria-label={name} class="seg week-days">{#each ALL as day (day)}<button type="button" onclick={() => put(day, ids, !days.includes(day))} aria-label="{DAY_NAMES[day - 1]}, {lower(name)}" aria-pressed={days.includes(day)}>{DAY_NAMES[day - 1].slice(0, 3)}</button>{/each}</div></div>{/snippet}

<p class="muted">Tap the meals you usually eat out. For one day only, tap Swap on that meal.</p>
{#each times as t (t.id)}{@render row(t.name, daysOf(t.id), [t.id])}{/each}
{#if times.length > 1}{@render row('Whole day', whole, times.map(t => t.id))}{/if}
<OutNote whole={!!whole.length && times.length > 1} />
{#if shared()}<p class="sm muted">This is only for you. {data.partner?.name}'s meals stay, and the market list buys for one then.</p>{/if}
