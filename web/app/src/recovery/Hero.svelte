<script lang="ts">
  // What suits today in one sentence, the body, and one button.
  import { adviceNow } from '../core/advice.svelte';
  import { gentleDone } from '../core/gentle.svelte';
  import { muscles, readyWords, setsWords } from '../core/recovery.svelte';
  import Icon from '../parts/Icon.svelte';
  import Body from './Body.svelte';
  import { picked } from './picked.svelte';
  import Sore from './Sore.svelte';
  const STATES = [['ready', 'ready'], ['nearly', 'nearly ready'], ['resting', 'still resting']];
  const advice = $derived(adviceNow()), all = $derived(muscles()), open = $derived(picked.from === 'body' && picked.id ? all[picked.id] : null);
</script>

<section class="zone lilac rec-hero">
  <div class="rec-say"><h2>{advice.title}</h2><p>{advice.text}</p>{#if gentleDone('stretch')}<p class="rec-did"><span class="tock"><Icon name="check" heavy={3.2} /></span>You stretched today</p>{/if}</div>
  <Body />
  <ul class="rec-key">{#each STATES as [state, words] (state)}<li><i class={state}></i><b class="fig">{Object.values(all).filter(m => m.state === state).length}</b> {words}</li>{/each}</ul>
  {#if open}
    <div class="rec-one"><div class="split"><div><h3>{open.name}</h3><p class="sm">{setsWords(open)}</p></div><p class={['rec-tag', open.state]}>{readyWords(open)}</p></div><Sore muscle={open} /></div>
  {:else}<p class="rec-hint" aria-hidden="true">Tap a muscle to see more</p>{/if}
  <div class="rec-do"><button type="button" onclick={advice.go.act} class={['btn', advice.go.again ? 'glass' : 'big']}>{advice.go.words}</button>{#if advice.also}<button type="button" onclick={advice.also.act} class="btn glass">{advice.also.words}</button>{/if}</div>
</section>
