<script lang="ts">
  // The clock for two people: taking turns with one pair, or 40 seconds on and 20 off.
  import { data } from '../core/store.svelte';
  import { after, isDone, isShared, nameOf, other, setsOf, sharing, together, workout } from '../core/session.svelte';
  import { breaks } from '../core/pace.svelte';
  import { clock, stopClock, toggleClock } from '../core/timers.svelte';
  import { mmss } from '../core/words';
  import { giveTurn } from '../core/workout.svelte';
  import type { Exercise } from '../core/types';
  let { ex }: { ex: Exercise } = $props();
  const show = $derived(together() && !isDone(ex) && (isShared() ? sharing(ex) === 'turns' : data.choices.timer === 'interval'));
  const p = $derived(workout().turn), up = $derived(after(ex, p));
  const words = $derived.by(() => {
    if (!isShared()) return ['Both lifting', '40 s work, 20 s rest'];
    const next = setsOf(ex, up).find(r => !r.done), mine = setsOf(ex, p).find(r => !r.done);
    return [clock.phase === 'work' ? `${nameOf(p)} lifting` : clock.passed ? `${nameOf(p)}, get ready` : `Log your set, ${nameOf(p)}`,
      clock.phase === 'swap' && clock.passed && !ex.is_bodyweight && mine ? `Load ${mine.weight} kg` : up === p || ex.is_bodyweight || !next ? `${data.choices.turnSec} s work, ${breaks().swap} s swap` : `${nameOf(up)} next: load ${next.weight} kg`];
  });
</script>

{#if show}
  <div class="pair-clock">
    <div class="split"><div class="grow"><p class="b">{words[0]}</p><p class="sm">{words[1]}</p></div><div class="pc-t"><p id="clock-sec" class="fig tab">{mmss(clock.sec)}</p><p class="sm b">{{ work: 'Work', swap: 'Swap weights', rest: 'Rest' }[clock.phase]}</p></div></div>
    <div class="pc-b"><button type="button" onclick={toggleClock} class="btn">{clock.on ? 'Pause' : 'Start'}</button><button type="button" onclick={stopClock} class="btn glass">Reset</button>{#if isShared()}<button type="button" onclick={() => giveTurn(other(p))} class="btn glass">Swap turn</button>{/if}</div>
  </div>
{/if}
