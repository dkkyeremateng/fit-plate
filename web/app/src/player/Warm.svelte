<script lang="ts">
  // The warm-up before a workout, the cool-down after it, or a gentle session on another day.
  import { led, warmClock } from '../core/follow.svelte';
  import { openSheet, openTab } from '../core/ui.svelte';
  import Figure from '../figures/Figure.svelte';
  import Icon from '../parts/Icon.svelte';
  import StepList from './StepList.svelte';
  const warm = $derived(led.warm!), now = $derived(warm.steps[warm.i]), word = $derived(warm.name), wait = $derived(warm.over ? 'wait' : 'waits');
  const list = $derived(warm.steps.filter(m => m.turn !== 2)), on = $derived(now.at ?? warm.i); // both sides of a stretch share a row
</script>

<header class="p-bar">
  <button type="button" onclick={() => openTab(warm.over ? 'recovery' : 'today')} aria-label="Back to {warm.over ? 'recovery' : 'today'}. The {word.toLowerCase()} {wait}" class="ring-btn"><Icon name="down" /></button>
  <div class="p-prog" role="img" aria-label="{word}, {on + 1} of {list.length}">{#each list as m, n (n)}<i class={{ now: n === on }}><b style:width="{n < on ? 100 : n > on ? 0 : now.turn === 2 ? 50 : 0}%"></b></i>{/each}</div>
  <button type="button" onclick={() => openSheet('session', { title: word, pop: true })} aria-label="All steps of the {word.toLowerCase()}" class="ring-btn sess-btn"><Icon name="list" /></button>
</header>
<section data-warm class={['p-stage', { flip: now.turn === 2 }]}>
  <div class="p-title"><h2>{now.name}</h2><p>{word} {on + 1} of {list.length}{now.turn ? `, ${now.turn === 2 ? 'other' : 'first'} ${now.per_side}` : ''}</p></div>
  <Figure id={now.move} /><div class="p-foot"></div>
</section>
<section class="p-panel">
  <div class="p-count"><p id="warm-left" role="timer" aria-label="Time left" class="clock">{warmClock()}</p><p class="word">{warm.paused ? 'Paused' : warm.ready ? 'Get ready' : warm.hold ? 'Hold' : 'Keep going'}</p></div>
  <p class="p-tip">{now.tip}</p>
  {#if warm.hold}<p class="note info">Breathe slowly. Go as far as a gentle pull, and ease off if it hurts.</p>{/if}
</section>
<aside class="p-list"><h2>{word}</h2><StepList /></aside>
