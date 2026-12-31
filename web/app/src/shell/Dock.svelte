<script lang="ts">
  // The next step of a workout, also while you look around on another page.
  import { data } from '../core/store.svelte';
  import { led } from '../core/follow.svelte';
  import { underWay, workout } from '../core/session.svelte';
  import { rest } from '../core/timers.svelte';
  import { openTab, ui } from '../core/ui.svelte';
  import { mmss } from '../core/words';
  import PlayDock from '../player/PlayDock.svelte';
  const busy = $derived(rest.on || !!led.warm || !!led.guide), here = $derived(ui.tab === 'workout');
</script>

{#if here && (underWay() || led.warm)}<section id="dock" aria-label="Next step"><PlayDock /></section>
{:else if data.me && !here && (busy || underWay() && ui.tab !== 'today')}
  <section id="dock" aria-label="Next step" class="away"><div id="dock-actions"><button type="button" onclick={() => openTab('workout')} class="back-row"><span class="grow"><b>{led.warm && !underWay() ? led.warm.name : workout().name}</b><br /><span class="sm">{#if rest.on}Rest, <span role="timer" aria-label="Rest" class="tab">{mmss(rest.left)}</span> left{:else}{led.warm && !underWay() ? `Your ${led.warm.name.toLowerCase()} ${led.warm.over ? 'are' : 'is'}` : 'Your workout is'} still open{/if}</span></span><span class="chip lime">Back to it</span></button></div></section>
{/if}
