<script lang="ts">
  // The workout of a day, with the hour you do it.
  import { offToday } from '../core/days.svelte';
  import { clock, ready } from '../core/meals.svelte';
  import { doneToday, underWay } from '../core/session.svelte';
  import { today } from '../core/store.svelte';
  import { openWhen } from '../sheets/When.svelte';
  import { liftAt, viewed, workoutAt } from './day.svelte';
  import Workout from './Workout.svelte';
  const here = $derived(viewed() === today() && !doneToday() && !underWay()), off = $derived(here && offToday()), moved = $derived(here && liftAt() !== workoutAt());
</script>

<Workout />
{#if here || ready() && viewed() >= today()}<div class="mover when-row"><p><span class="b">{here && !off ? `You train at ${clock(liftAt())}` : `You usually train at ${clock(workoutAt())}`}</span>{#if moved}<br /><span class="sm muted">Only today. Usually it is {clock(workoutAt())}</span>{:else if off}<br /><span class="sm muted">Today isn't one of your days. Choose a time to train anyway</span>{/if}</p>
  <button type="button" onclick={() => openWhen(!here)} aria-label="Change when you train" class="chip">Change</button></div>{/if}
