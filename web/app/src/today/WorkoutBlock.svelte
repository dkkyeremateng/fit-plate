<script lang="ts">
  // The workout of a day, with the hour you usually do it.
  import { ready } from '../core/meals.svelte';
  import { today } from '../core/store.svelte';
  import Mover from '../meals/Mover.svelte';
  import { viewed, workoutAt } from './day.svelte';
  import Workout from './Workout.svelte';
</script>

<Workout />
{#if ready() && viewed() >= today()}<Mover id="workout" name="Workout" words="You train at" at={workoutAt()} />{/if}
