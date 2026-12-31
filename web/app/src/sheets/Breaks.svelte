<script lang="ts">
  import { data } from '../core/store.svelte';
  import { BREAKS, breaks } from '../core/pace.svelte';
  import { exercises } from '../core/session.svelte';
  import { breakKeys, changeBreak, resetBreaks } from '../core/settings.svelte';
  const own = $derived(breaks()), rests = $derived(exercises().map(e => e.rest_sec)), least = $derived(Math.min(...rests)), most = $derived(Math.max(...rests));
  const about = (key: string) => key !== 'rest' ? BREAKS[key].note : own.rest !== null ? 'The same for every exercise' : `${least === most ? least : `${least} to ${most}`} s, set by each exercise`;
</script>

<div class="breaks">{#each breakKeys() as key (key)}{const { name, min, max } = $derived(BREAKS[key])}{const sec = $derived(own[key])}
  <div class="break-row"><p><span class="b">{name}</span>{#if about(key)}<br /><span class="sm muted">{about(key)}</span>{/if}</p>
    <div class="step-ctl" role="group" aria-label={name}><button type="button" aria-disabled={sec !== null && sec <= min} onclick={() => changeBreak(key, -1)} aria-label="Shorter">−</button><span class="v fig tab {sec === null ? 'long' : ''}" aria-live="polite">{sec === null ? 'Usual' : `${sec} s`}</span><button type="button" aria-disabled={sec !== null && sec >= max} onclick={() => changeBreak(key, 1)} aria-label="Longer">+</button></div></div>{/each}</div>
{#if Object.values(data.me!.countdowns).some(v => v !== null)}<button type="button" onclick={resetBreaks} class="btn quiet">Go back to the usual times</button>{/if}
