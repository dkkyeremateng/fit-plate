<script lang="ts">
  // Every set of a finished workout.
  import { fromAPI, setsLabel } from '../core/labels';
  import { known } from '../core/session.svelte';
  import Thumb from '../figures/Thumb.svelte';
  let { workout }: { workout: any } = $props();
</script>

<ul class="did">{#each workout.exercises as e (e.exercise_id)}{const ex = $derived(known(e.exercise_id))}
  <li><Thumb id={ex.id} /><div class="grow"><p class="b">{ex.name}{#if workout.new_bests.includes(e.exercise_id)} <span class="tag">New best</span>{/if}</p><p class="sm muted tab">{setsLabel(ex, fromAPI(e.sets))}{e.felt ? `, felt ${e.felt}` : ''}</p></div></li>{/each}</ul>
