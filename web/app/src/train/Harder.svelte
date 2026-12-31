<script lang="ts">
  // Two things about how hard this workout is: too hard for your partner, or time for the next step up.
  import { data } from '../core/store.svelte';
  import { amount } from '../core/labels';
  import { canSwap, exercises, known, names, targetOf } from '../core/session.svelte';
  import { harderOffer, keepExercise, openSwap, tryHarder } from '../core/settings.svelte';
  import { watchHarder } from '../core/watch.svelte';
  import Thumb from '../figures/Thumb.svelte';
  // The workouts are made for whoever starts them, so some of it can be too hard for the other person.
  const hard = $derived(exercises().filter(ex => ex.slot.too_hard?.length && ex.id === ex.slot.was)), ex = $derived(harderOffer());
</script>

{#if hard.length}
  <section class="slab"><div><h3>Harder than {names(hard[0].slot.too_hard)} is used to</h3><p class="muted">Swap {hard.length > 1 ? 'these' : 'this'} for something easier today, or start as it is.</p></div>
    <div class="rule">{#each hard as e (e.id)}<div class="split" style="min-height:52px"><span class="b">{e.name}</span>{#if canSwap(e)}<button type="button" onclick={() => openSwap(e.id)} aria-label="Swap {e.name}" class="link">Swap</button>{/if}</div>{/each}</div></section>
{/if}
{#if ex}
  {const next = $derived(known(ex.slot.harder!))}
  <section class="ask"><div class="ask-top"><Thumb id={next.id} /><div><h3>Ready for something harder?</h3>
      <p>{ex.is_bodyweight ? `You've reached ${amount(ex, { reps: targetOf(ex, data.me!.id).target.target_reps })} on` : "You're at your heaviest weight for"} {ex.name}. {next.name} is the next step up.</p>
      <button type="button" onclick={() => watchHarder(ex.id)} class="link">Watch the demo</button></div></div>
    <div class="pair"><button type="button" onclick={() => keepExercise(ex.id)} class="btn quiet">Not now</button><button type="button" onclick={() => tryHarder(ex.id)} class="btn">Try it</button></div></section>
{/if}
