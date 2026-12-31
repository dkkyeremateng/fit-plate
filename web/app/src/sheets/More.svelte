<script lang="ts">
  // What else you can do with the exercise in hand.
  import { data } from '../core/store.svelte';
  import { guideByHand, led, startGuide } from '../core/follow.svelte';
  import { restAfter } from '../core/pace.svelte';
  import { canSwap, exercise, isDone } from '../core/session.svelte';
  import { hideDemo, openBreaks, openSwap } from '../core/settings.svelte';
  import { closeSheet } from '../core/ui.svelte';
  import { openCare } from './Care.svelte';
  import { watchExercise } from '../core/watch.svelte';
  import Icon from '../parts/Icon.svelte';
  import { more } from '../player/more.svelte';
  const ex = $derived(exercise(more.id));
  const then = (what: () => void) => () => { closeSheet('more'); what(); };
</script>

{#snippet row(name: string, what: () => void, about = '')}<button type="button" onclick={then(what)}><span class="grow"><span class="b">{name}</span>{#if about}<br /><span class="sm muted">{about}</span>{/if}</span><Icon name="right" /></button>{/snippet}

{#if ex}<div class="more-rows">
  {@render row('How to do it', () => watchExercise(ex.id), 'The move, tips and your notes')}
  {#if canSwap(ex)}{@render row('Swap exercise', () => openSwap(ex.id), 'For this workout, or every time')}{/if}
  {#if led.guide}{@render row('Do it by hand', guideByHand, 'Tick your own sets')}{:else if !isDone(ex)}{@render row('Go hands-free', startGuide, 'It counts your reps and times your rests')}{/if}
  {#if !led.guide}{@render row(data.choices.hiddenDemos[ex.id] ? 'Show the picture' : 'Hide the picture', () => hideDemo(ex.id))}{/if}
  {@render row('Countdown times', openBreaks, `${restAfter(ex)} s rest after each set`)}
  {@render row('When to stop', openCare, 'Pain, dizziness and other signs')}
</div>{/if}
