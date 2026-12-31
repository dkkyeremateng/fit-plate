<script lang="ts">
  // Hands-free: the phone paces the reps and times the rests. This only shows where it is.
  import { data } from '../core/store.svelte';
  import { fixLast, guideLonger, guideNow, led, plates, setWords, settling, share, spec, weightNow } from '../core/follow.svelte';
  import { setLabel } from '../core/labels';
  import { stretches, twoSided } from '../core/pace.svelte';
  import { exercise, exercises, isDone, nameOf, names, setsOf, together } from '../core/session.svelte';
  import { openBreaks, toggleVoice } from '../core/settings.svelte';
  import { canSpeak } from '../core/sound.svelte';
  import { variantName } from '../figures/clocks.svelte';
  import Figure from '../figures/Figure.svelte';
  import Phases from '../figures/Phases.svelte';
  import Thumb from '../figures/Thumb.svelte';
  import Dots from './Dots.svelte';
  import Feel from './Feel.svelte';
  import Feels from './Feels.svelte';
  import OwnNote from './OwnNote.svelte';
  import PlateHint from './PlateHint.svelte';
  import PlayBar from './PlayBar.svelte';
  import ShareHint from './ShareHint.svelte';
  const g = $derived(led.guide!), now = $derived(guideNow()), list = $derived(exercises()), ex = $derived(exercise(g.exId)), resting = $derived(g.stage === 'break');
  const last = $derived(g.last && !g.last.easy ? g.last : null), lastEx = $derived(last && exercise(last.exId)), at = $derived(list.indexOf(ex));
  const side = $derived(ex && !resting && twoSided(ex) ? g.side ? `, other ${ex.per_side}` : `, first ${ex.per_side}` : '');
  const what = $derived(g.stage === 'end' ? '' : spec()), who = $derived(g.stage !== 'end' && together() && !what.includes(nameOf(g.who[0].p)) ? names(g.who.map(x => x.p)) : '');
  const load = $derived(resting && g.change && settling() ? g.who.filter(x => plates(x)) : []);
</script>

{#snippet about()}{g.easy ? '' : `${setWords().replace(/^s/, 'S')}. `}{#if who}<b>{who}:</b> {/if}{what}{side}{/snippet}

{#if g.stage === 'end'}
  <PlayBar />
  <section class="p-done">
    <div><h2>That's every set</h2>
      <p class="lead"><span id="guide-word" class="sr">{now.word}</span>It saves by itself in <b id="guide-big" class="tab">{now.big}</b> <span id="guide-small">{now.small}</span>{data.me!.cool_down && stretches().length ? ', then the cool-down starts' : ''}. Answering below is optional and starts the wait again.</p></div>
    <div class="p-feels">{#each list as e (e.id)}<Feel ex={e} words="{e.name}, how did it feel?" />{/each}</div>
  </section>
{:else if resting}
  <PlayBar now={ex.id} />
  <section class="p-rest" data-guide><i id="guide-bar" class="fill fast" style:transform="scaleY({1 - share() / 100})"></i>
    <p id="guide-word" class="word">{now.word}</p>
    <p id="guide-big" role="timer" class="clock">{now.big}</p><p id="guide-small" class="sr">{now.small}</p>
    <div class="p-do"><button type="button" onclick={guideLonger} class="chip glass">15 s more</button><button type="button" onclick={openBreaks} aria-label="Change the countdown times" class="chip glass">Change times</button></div>
  </section>
  <section class="p-panel">
    <div class="p-coming"><Thumb id={ex.id} /><div><p class="sm">{g.last ? 'Next' : 'First'}, exercise {at + 1} of {list.length}</p><h3>{variantName(ex.id) || ex.name}</h3><p>{@render about()}</p></div></div>
    {#if g.easy}<p class="p-line">A light set to warm up. It isn't counted.</p>{/if}
    {#if load.length}<div class="p-load">{#each load as x (x.p)}<div>{#if g.who.length > 1}<p class="sm b">{nameOf(x.p)}</p>{/if}<PlateHint {ex} p={x.p} weight={weightNow(x)} /></div>{/each}</div>{/if}
    {#if last && lastEx}
      {#each last.who as { p, i } (p)}{const row = $derived(setsOf(lastEx, p)[i])}
        {#if row?.done}<div class="fix"><p class="grow"><span class="sm">{together() ? `${nameOf(p)}'s last set` : 'Your last set'}</span><br /><b>{setLabel(lastEx, row)}</b></p><button type="button" onclick={() => fixLast(p, -1)} aria-label="Fewer">−</button><button type="button" onclick={() => fixLast(p, 1)} aria-label="More">+</button></div>{/if}
      {/each}
      {#if isDone(lastEx)}<Feels ex={lastEx} />{/if}
    {/if}
    <ShareHint {ex} /><OwnNote id={ex.id} /><p class="p-line">{ex.tip}</p>
  </section>
{:else}
  <PlayBar now={ex.id} />
  <section class={['p-stage', { flip: g.side }]} data-guide>
    <div class="p-title"><h2>{variantName(ex.id) || ex.name}</h2><p>{@render about()}</p></div>
    <Figure id={ex.id} />
    <div class="p-foot"><Phases id={ex.id} />{#if canSpeak}<button type="button" onclick={toggleVoice} aria-pressed={!!data.me!.voice} class="chip glass">Voice {data.me!.voice ? 'on' : 'off'}</button>{/if}<Dots {ex} /></div>
  </section>
  <section class="p-panel">
    <div class="p-count"><p id="guide-big" role="timer" class="clock">{now.big}</p><p id="guide-small" class="of">{now.small}</p><p id="guide-word" class="word">{now.word}</p></div>
    <div class="p-track"><i id="guide-bar" style:transform="scaleX({share() / 100})"></i></div>
    {#if g.easy}<p class="p-line">A light set to warm up. It isn't counted.</p>{/if}
    <OwnNote id={ex.id} /><p class="p-line">{ex.tip}</p>
  </section>
{/if}
