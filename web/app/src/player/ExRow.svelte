<script lang="ts">
  // One exercise in the list of the workout under way. Tapping it goes there.
  import { led, stopWarmUp } from '../core/follow.svelte';
  import { specLabel } from '../core/labels';
  import { lifters, nameOf, setsOf, versions } from '../core/session.svelte';
  import { stopRest } from '../core/timers.svelte';
  import type { Exercise } from '../core/types';
  import { closeSheet } from '../core/ui.svelte';
  import { openExercise } from '../core/workout.svelte';
  import Thumb from '../figures/Thumb.svelte';
  import Icon from '../parts/Icon.svelte';
  let { ex, now }: { ex: Exercise; now: boolean } = $props();
  const rows = $derived(lifters().flatMap(p => setsOf(ex, p))), done = $derived(rows.filter(r => r.done).length);
  function go() {
    closeSheet('session');
    if (led.warm) stopWarmUp();
    stopRest();
    openExercise(ex.id);
  }
</script>

<button type="button" onclick={go} aria-current={now ? 'true' : undefined} class="ex-row"><Thumb id={ex.id} /><span class="grow"><span class="b">{ex.name}</span><br /><span class="sm muted">{specLabel(ex)}</span>{#each versions(ex) as v (v.p)}<br /><span class="sm muted">{nameOf(v.p)}: {v.own.name}</span>{/each}</span>
  {#if done === rows.length}<span class="tock"><span class="sr">Done</span><Icon name="check" heavy={3.2} /></span>{:else}<span class="state tab">{done ? `${done} of ${rows.length}` : now ? 'Now' : ''}</span>{/if}</button>
