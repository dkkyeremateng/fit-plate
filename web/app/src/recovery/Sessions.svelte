<script lang="ts">
  import { begin, gentleDone, gentleMinutes, LENGTHS, stretching, stretchSteps } from '../core/gentle.svelte';
  import { myDays, toggleWalk, walkedOn } from '../core/progress.svelte';
  import { today } from '../core/store.svelte';
  import Thumb from '../figures/Thumb.svelte';
  import Choice from '../parts/Choice.svelte';
  import Icon from '../parts/Icon.svelte';
  const walked = $derived(walkedOn(today())), first = $derived([...new Set(stretchSteps().map(m => m.move))].slice(0, 5));
</script>

{#snippet tick()}<span class="tock"><span class="sr">Done today</span><Icon name="check" heavy={3.2} /></span>{/snippet}
<section class="sec"><h2>Help your body along</h2>
  <div class="rec-stretch"><div class="split"><div><h3>Stretch</h3><p class="sm">For your least rested muscles first. It can feel good, but it won't speed up recovery</p></div>{#if gentleDone('stretch')}{@render tick()}{/if}</div>
    <div class="thumbs">{#each first as move (move)}<Thumb id={move} />{/each}</div>
    <Choice label="How long to stretch" options={LENGTHS} value={stretching.minutes} pick={n => { stretching.minutes = n; }} />
    <button type="button" onclick={() => begin('stretch')} class="btn">Start stretching</button></div>
  <div class="rule">
    <div class="rec-row"><Thumb id="arm_circles" look="lime" /><span class="grow"><span class="b">Easy moves</span><br /><span class="sm muted">Loosen up, {gentleMinutes('moves')} min</span></span>{#if gentleDone('moves')}{@render tick()}{/if}<button type="button" onclick={() => begin('moves')} aria-label="Start easy moves" class="chip">Start</button></div>
    {#if myDays()}<div class="rec-row"><span class="thumb walk-t"><Icon name="walk" /></span><span class="grow"><span class="b">Easy walk</span><br /><span class="sm muted">{walked ? 'Done today' : 'About 20 min, slow enough to talk'}</span></span><button type="button" onclick={() => toggleWalk(today())} aria-pressed={walked} aria-label="Easy walk done" class={['chip', { lime: walked }]}>{walked ? 'Done' : 'Mark done'}</button></div>{/if}
  </div>
</section>
