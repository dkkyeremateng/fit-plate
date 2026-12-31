<script lang="ts">
  // Hands-free: the phone paces the reps and times the rests. This only shows where it is.
  import { data } from '../core/store.svelte';
  import { fixLast, guideLonger, guideNow, led, planReps, plates, setWords, settling, share, spec, specOf, twoMoves, weightNow } from '../core/follow.svelte';
  import { setLabel } from '../core/labels';
  import { stretches, twoSided } from '../core/pace.svelte';
  import { doing, exercise, exercises, isDone, isMe, nameOf, names, setsOf, timed, together } from '../core/session.svelte';
  import { openBreaks, toggleVoice } from '../core/settings.svelte';
  import { canSpeak } from '../core/sound.svelte';
  import { variantName } from '../figures/clocks.svelte';
  import Figure from '../figures/Figure.svelte';
  import Phases from '../figures/Phases.svelte';
  import Thumb from '../figures/Thumb.svelte';
  import Avatar from '../parts/Avatar.svelte';
  import Dots from './Dots.svelte';
  import Feel from './Feel.svelte';
  import Feels from './Feels.svelte';
  import Moves from './Moves.svelte';
  import FirstSet from './FirstSet.svelte';
  import OwnNote from './OwnNote.svelte';
  import PlateHint from './PlateHint.svelte';
  import PlayBar from './PlayBar.svelte';
  import ShareHint from './ShareHint.svelte';
  const g = $derived(led.guide!), now = $derived(guideNow()), list = $derived(exercises()), ex = $derived(exercise(g.exId)), resting = $derived(g.stage === 'break');
  const last = $derived(g.last && !g.last.easy ? g.last : null), lastEx = $derived(last && exercise(last.exId)), at = $derived(list.indexOf(ex));
  const own = $derived(ex && doing(ex, g.who[0].p)), two = $derived(g.stage !== 'end' && twoMoves()); // own: what is being led, which can be someone's own version
  const sideOf = (p: string) => { const e = doing(ex, p); return !resting && twoSided(e) ? g.side ? `, other ${e.per_side}` : `, first ${e.per_side}` : ''; };
  const side = $derived(ex ? sideOf(g.who[0].p) : ''), unit = $derived(own && timed(own) ? 'Less time' : 'Fewer reps'), more = $derived(own && timed(own) ? 'More time' : 'More reps');
  const what = $derived(g.stage === 'end' ? '' : spec()), who = $derived(g.stage !== 'end' && together() && !what.includes(nameOf(g.who[0].p)) ? names(g.who.map(x => x.p)) : '');
  const load = $derived(resting && g.change && settling() ? g.who.filter(x => plates(x)) : []);
</script>

{#snippet about()}{g.easy ? '' : `${setWords().replace(/^s/, 'S')}. `}{#if who}<b>{who}:</b>{' '}{/if}{what}{side}{/snippet}

{#snippet tips()}{#if two}{#each g.who as x (x.p)}<p class="p-line"><b>{nameOf(x.p)}:</b> {doing(ex, x.p).tip}</p>{/each}{:else}<p class="p-line">{own.tip}</p>{/if}{/snippet}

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
    <div class="p-coming"><Thumb id={own.id} /><div><p class="sm">{g.last ? 'Next' : 'First'}, exercise {at + 1} of {list.length}</p><h3>{two ? ex.name : variantName(own.id) || own.name}</h3><p>{#if g.easy}{@render about()}{:else}{setWords().replace(/^s/, 'S')}{/if}</p></div></div>
    {#if lastEx}<FirstSet ex={lastEx} both />{/if}
    {#if !g.easy}<div class="p-plan">{#each g.who as x (x.p)}{const e = $derived(doing(ex, x.p))}
      <div class="fix">{#if together()}<Avatar name={nameOf(x.p)} theirs={!isMe(x.p)} />{/if}<p class="grow"><span class="sm">{together() ? nameOf(x.p) : 'Your next set'}{two ? `, ${e.name}` : ''}</span><br /><b>{specOf(x)}</b></p><button type="button" onclick={() => planReps(x, -1)} aria-label="{unit} for {together() ? nameOf(x.p) : 'your next set'}">−</button><button type="button" onclick={() => planReps(x, 1)} aria-label="{more} for {together() ? nameOf(x.p) : 'your next set'}">+</button></div>{/each}</div>{/if}
    {#if g.easy}<p class="p-line">A light set to warm up. It isn't counted.</p>{/if}
    {#if load.length}<div class="p-load">{#each load as x (x.p)}<div>{#if g.who.length > 1}<p class="sm b">{nameOf(x.p)}</p>{/if}<PlateHint {ex} p={x.p} weight={weightNow(x)} /></div>{/each}</div>{/if}
    {#if last && lastEx}
      {#each last.who as { p, i } (p)}{const row = $derived(setsOf(lastEx, p)[i])}
        {#if row?.done}<div class="fix"><p class="grow"><span class="sm">{together() ? `${nameOf(p)}'s last set` : 'Your last set'}</span><br /><b>{setLabel(doing(lastEx, p), row)}</b></p><button type="button" onclick={() => fixLast(p, -1)} aria-label="Fewer">−</button><button type="button" onclick={() => fixLast(p, 1)} aria-label="More">+</button></div>{/if}
      {/each}
      {#if isDone(lastEx)}<Feels ex={lastEx} />{/if}
    {/if}
    <ShareHint {ex} /><OwnNote id={ex.id} />{@render tips()}
  </section>
{:else}
  <PlayBar now={ex.id} />
  <section class={['p-stage', { flip: g.side }]} data-guide>
    {#if two}<Moves {ex} people={g.who.map(x => x.p)} words={p => `${specOf(g.who.find(x => x.p === p)!)}${sideOf(p)}`} />
    {:else}<div class="p-title"><h2>{variantName(own.id) || own.name}</h2><p>{@render about()}</p></div>
      <Figure id={own.id} />{/if}
    <div class="p-foot">{#if two}<span class="grow sm">{setWords().replace(/^s/, 'S')}</span>{:else}<Phases id={own.id} />{/if}{#if canSpeak}<button type="button" onclick={toggleVoice} aria-pressed={!!data.me!.voice} class="chip glass">Voice {data.me!.voice ? 'on' : 'off'}</button>{/if}<Dots {ex} /></div>
  </section>
  <section class="p-panel">
    <div class="p-count"><p id="guide-big" role="timer" class="clock">{now.big}</p><p id="guide-small" class="of">{now.small}</p><p id="guide-word" class="word">{now.word}</p></div>
    <div class="p-track"><i id="guide-bar" style:transform="scaleX({share() / 100})"></i></div>
    {#if g.easy}<p class="p-line">A light set to warm up. It isn't counted.</p>{/if}
    <OwnNote id={ex.id} />{@render tips()}
  </section>
{/if}
