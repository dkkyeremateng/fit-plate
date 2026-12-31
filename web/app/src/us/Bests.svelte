<script lang="ts">
  import { fromAPI, setLabel } from '../core/labels';
  import { shortDay } from '../core/progress.svelte';
  import { known, timed } from '../core/session.svelte';
  import Thumb from '../figures/Thumb.svelte';
  import Chart from '../parts/Chart.svelte';
  import Spark from '../parts/Spark.svelte';
  let { lifts }: { lifts: any[] } = $props();
  const last = (l: any): string => l.strength.at(-1)?.performed_on || l.best_on;
  const list = $derived(lifts.toSorted((a, b) => last(b).localeCompare(last(a))));
  let open = $state<Record<string, boolean>>({}); // charts are drawn once someone looks
</script>

{#if list.length}
  <section class="slab"><h2>Personal bests</h2><div class="bests">
    {#each list as l (l.exercise_id)}
      {const ex = $derived(known(l.exercise_id))}{const unit = $derived(timed(ex) ? 'seconds' : ex.is_bodyweight ? 'reps' : 'kg')}
      <details ontoggle={event => { open[l.exercise_id] = event.currentTarget.open; }}><summary><Thumb id={ex.id} /><span class="grow"><span class="b">{ex.name}</span><br /><span class="fig tab best-v">{setLabel(ex, fromAPI([l.best])[0])}</span><span class="sm muted">, {shortDay(l.best_on)}</span></span><Spark values={l.strength.map((p: any) => p.value)} /></summary>
        {#if open[l.exercise_id]}<div class="stack open-d"><p class="sm muted">{unit === 'kg' ? 'Estimated strength in kg, from weight and reps together.' : `Best ${unit === 'seconds' ? 'time in seconds' : 'reps'} each day.`}</p>
          {#if l.strength.length}<Chart days={l.strength.map((p: any) => ({ day: p.performed_on, value: p.value, average: p.value }))} label={ex.name} {unit} />{:else}<p class="muted">Not done in the last year.</p>{/if}</div>{/if}</details>
    {/each}</div></section>
{/if}
