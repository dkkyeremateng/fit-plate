<script lang="ts">
  // The other two ways out of a workout.
  import { closeSheet } from '../core/ui.svelte';
  import { leaveWorkout, restartWorkout } from '../core/workout.svelte';
  const after = (what: () => void) => () => { closeSheet('session'); what(); };
</script>

<div class="pair"><button type="button" onclick={after(restartWorkout)} class="btn quiet">Start again</button><button type="button" onclick={after(leaveWorkout)} class="btn quiet">Leave workout</button></div>
