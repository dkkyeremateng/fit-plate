<script lang="ts">
  import { DAY_NAMES, walkedOn } from '../core/progress.svelte';
  import { lastWeek, recoveryOn, SLEEP, SLEEP_AIM, sleepWords } from '../core/recovery.svelte';
  import { openCare } from '../sheets/Care.svelte';
  import { data, today, weekOf } from '../core/store.svelte';
  import Icon from '../parts/Icon.svelte';
  import { trainedOn } from '../train/week.svelte';
  const high = (hours: number) => Math.min(100, (hours - 3) / 6 * 100);
  // Before someone joined nothing is known, so that is not a rest. Today isn't over yet, so it only is one when they chose it.
  const days = $derived(lastWeek().map(day => {
    const said = recoveryOn(day), lift = trainedOn().includes(day), walk = walkedOn(day), gentle = !!(said?.stretch_minutes || said?.easy_moves_minutes), now = day === today();
    return { day, now, name: DAY_NAMES[weekOf(day).indexOf(day)], sleep: said?.sleep_hours || 0, lift, walk, gentle, rest: !lift && (said?.rest_day || !now && !walk && !gentle && day >= (data.recovery?.joined_on || today())) };
  }));
  const known = $derived(lastWeek().some(day => { const said = recoveryOn(day); return !!said && (!!said.sleep_hours || !!said.feels || Object.keys(said.sore).length > 0); })); // seven empty days say nothing
  const words = (d: typeof days[number]) => `${d.now ? 'Today' : d.name}: ${[d.sleep ? `${SLEEP.find(x => x[0] === d.sleep)![1]} hours of sleep` : 'sleep not saved', d.lift && 'workout', d.walk && 'walk', d.gentle && 'stretches or easy moves', d.rest && 'rest'].filter(Boolean).join(', ')}`;
</script>

{#if known}<section class="slab weight"><div><h2>Your last 7 days</h2><p class="sm muted">{sleepWords()}</p></div>
  <div class="rec-week"><span class="aim" style:--at={high(SLEEP_AIM)}><small>{SLEEP_AIM} h</small></span>{#each days as d (d.day)}
    <div role="img" aria-label={words(d)} class={{ today: d.now }}><span class="col">{#if d.sleep}<i class={{ low: d.sleep < SLEEP_AIM }} style:height="{high(d.sleep)}%"><b>{d.sleep}</b></i>{:else}<i class="none"></i>{/if}</span><span class="sm">{d.now ? 'Today' : d.name.slice(0, 3)}</span>
      <span class="did-i">{#if d.lift}<Icon name="train" />{/if}{#if d.walk}<Icon name="walk" />{/if}{#if d.gentle}<Icon name="recovery" />{/if}{#if d.rest}<em>Rest</em>{/if}</span></div>{/each}</div>
</section>{/if}
<p class="sm muted">This is an estimate from your sets and what you tell it. How you feel counts more.</p>
<button type="button" onclick={openCare} class="link">When to stop and get help</button>
