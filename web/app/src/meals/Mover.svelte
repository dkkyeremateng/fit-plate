<script lang="ts">
  // When a meal or the workout usually is.
  import { changing, clock, eatingHours, mealHours, setMeals, settings } from '../core/meals.svelte';
  import { toast } from '../core/ui.svelte';
  import Icon from '../parts/Icon.svelte';
  let { id, name, words, at }: { id: string; name: string; words: string; at: number } = $props();
  async function move(by: number) {
    const eat = id === 'workout' ? null : eatingHours(), next = Math.min(eat ? eat.to - 30 : 1380, Math.max(eat ? eat.from : 240, at + by)), was = at;
    // The other meals stay where they show now, so moving one doesn't push them around.
    if (await setMeals({ hours: { ...settings().hours, ...(id !== 'workout' && mealHours()), [id]: next } }) && at === was) toast(eat ? 'That is the edge of your eating hours, or close to your next meal' : 'That is as far as it goes');
  }
</script>

<div class="mover"><p><span class="b">{words}</span><br /><span class="sm muted">Moves it on every day</span></p>
  <div class="step-ctl" role="group" aria-label="Time for {name}"><button type="button" onclick={() => move(-30)} disabled={changing.busy} aria-label="Earlier"><Icon name="left" /></button><span class="v fig tab" aria-live="polite">{clock(at)}</span><button type="button" onclick={() => move(30)} disabled={changing.busy} aria-label="Later"><Icon name="right" /></button></div></div>
