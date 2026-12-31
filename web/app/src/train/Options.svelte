<script lang="ts" module>
  import { data } from '../core/store.svelte';
  import { pairs } from '../core/session.svelte';
  import { stretches } from '../core/pace.svelte';
  import { openSheet } from '../core/ui.svelte';
  import { listWords } from '../core/words';
  export const openOptions = () => openSheet('options', { title: 'Workout options', close: 'Done', pop: true });
  export const openRoutine = () => openSheet('routine', { title: 'Workout options', close: 'Done' }); // from Settings, for every workout
  export function optionWords() {
    const me = data.me!, on = [me.warm_up && 'warm-up', me.cool_down && stretches().length && 'cool-down', pairs().length && 'pairs'].filter(Boolean) as string[];
    return `${me.follow_along ? 'Hands-free' : 'By hand'}${on.length ? `, with ${listWords(on)}` : ''}`;
  }
</script>

<script lang="ts">
  // Everything that changes how a workout runs.
  import { canPair } from '../core/session.svelte';
  import { breaks, coolMinutes, pairsSave, warmMinutes } from '../core/pace.svelte';
  import { openBreaks, toggleMe, toggleVoice } from '../core/settings.svelte';
  import { canSpeak } from '../core/sound.svelte';
  import Icon from '../parts/Icon.svelte';
  import SwitchRow from '../parts/SwitchRow.svelte';
  import WhoTrains from './WhoTrains.svelte';
  let { id = '' }: { id?: string } = $props();
  const all = $derived(id === 'routine');
  const me = $derived(data.me!), fit = $derived(canPair().length);
</script>

<section class="slab"><div class="rule">
  <SwitchRow name="Follow along, hands-free" about="Counts your reps, times your rests and moves on by itself" on={me.follow_along} toggle={() => toggleMe('follow_along')} />
  {#if all && canSpeak && me.follow_along}<SwitchRow name="Voice" about="Says what to do next, so you don't have to look" on={me.voice} toggle={toggleVoice} />{/if}
  <SwitchRow name="{warmMinutes()}-minute warm-up first" about="A few easy moves to get ready" on={me.warm_up} toggle={() => toggleMe('warm_up')} />
  {#if all || stretches().length}<SwitchRow name={stretches().length ? `${coolMinutes()}-minute cool-down after` : 'Cool-down after'} about="Stretches for the muscles you trained" on={me.cool_down} toggle={() => toggleMe('cool_down')} />{/if}
  {#if all || fit || me.pair_exercises}<SwitchRow name="Pair exercises" about={all ? 'Two back to back, then rest. Shorter, but it feels harder' : fit ? `Two back to back, then rest. About ${Math.max(1, pairsSave())} min shorter, but it feels harder` : 'Nothing in this workout fits together today'} on={me.pair_exercises} toggle={() => toggleMe('pair_exercises')} />{/if}
  <button type="button" onclick={openBreaks} class="opt"><span class="grow"><span class="b">Countdown times</span><br /><span class="sm muted">{breaks().rest === null ? 'Each exercise has its own rest' : `${breaks().rest} s rest after each set`}</span></span><Icon name="right" look="end" /></button>
</div></section>
{#if !all}<WhoTrains />{/if}
