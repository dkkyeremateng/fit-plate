<script lang="ts" module>
  import { data } from '../core/store.svelte';
  import { pairs } from '../core/session.svelte';
  import { stretches } from '../core/pace.svelte';
  import { openSheet } from '../core/ui.svelte';
  import { listWords } from '../core/words';
  export const openOptions = () => openSheet('options', { title: 'Workout options', close: 'Done', pop: true });
  export function optionWords() {
    const me = data.me!, on = [me.warm_up && 'warm-up', me.cool_down && stretches().length && 'cool-down', pairs().length && 'pairs'].filter(Boolean) as string[];
    return `${me.follow_along ? 'Hands-free' : 'By hand'}${on.length ? `, with ${listWords(on)}` : ''}`;
  }
</script>

<script lang="ts">
  // Everything that changes how a workout runs.
  import { canPair } from '../core/session.svelte';
  import { breaks, coolMinutes, pairsSave, warmMinutes } from '../core/pace.svelte';
  import { openBreaks, toggleMe } from '../core/settings.svelte';
  import Icon from '../parts/Icon.svelte';
  import SwitchRow from '../parts/SwitchRow.svelte';
  import WhoTrains from './WhoTrains.svelte';
  const me = $derived(data.me!), fit = $derived(canPair().length);
</script>

<section class="slab"><div class="rule">
  <SwitchRow name="Follow along, hands-free" about="Counts your reps, times your rests and moves on by itself" on={me.follow_along} toggle={() => toggleMe('follow_along')} />
  <SwitchRow name="{warmMinutes()}-minute warm-up first" about="A few easy moves to get ready" on={me.warm_up} toggle={() => toggleMe('warm_up')} />
  {#if stretches().length}<SwitchRow name="{coolMinutes()}-minute cool-down after" about="Stretches for the muscles you trained" on={me.cool_down} toggle={() => toggleMe('cool_down')} />{/if}
  {#if fit || me.pair_exercises}<SwitchRow name="Pair exercises" about={fit ? `Two back to back, then rest. About ${Math.max(1, pairsSave())} min shorter, but it feels harder` : 'Nothing in this workout fits together today'} on={me.pair_exercises} toggle={() => toggleMe('pair_exercises')} />{/if}
  <button type="button" onclick={openBreaks} class="opt"><span class="grow"><span class="b">Countdown times</span><br /><span class="sm muted">{breaks().rest === null ? 'Each exercise has its own rest' : `${breaks().rest} s rest after each set`}</span></span><Icon name="right" look="end" /></button>
</div></section>
<WhoTrains />
