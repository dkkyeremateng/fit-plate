<script lang="ts">
  // What was tapped on the day or the week, on a phone: a meal, the eating hours or the workout. On a computer this is the panel at the side.
  import { eatingHours, extrasOn } from '../core/meals.svelte';
  import { closeSheet } from '../core/ui.svelte';
  import Detail from '../meals/Detail.svelte';
  import FastBlock from '../meals/FastBlock.svelte';
  import { picked } from '../meals/picked.svelte';
  import WorkoutBlock from '../today/WorkoutBlock.svelte';
  const now = $derived(picked.now);
  // Fasting was stopped, the workout started, or something extra was deleted.
  $effect(() => { if (!now || now.kind === 'fast' && !eatingHours() || now.kind === 'extra' && !extrasOn(now.day).some(l => l.id === now.id)) closeSheet('block'); });
</script>

{#if now?.kind === 'meal'}<Detail day={now.day} time={now.time} />{:else if now?.kind === 'extra'}<Detail day={now.day} extra={now.id} />{:else if now?.kind === 'library'}<Detail id={now.id} />{:else if now?.kind === 'fast'}<FastBlock />{:else if now?.kind === 'workout'}<WorkoutBlock />{/if}
