<script lang="ts">
  // Every muscle in words, the least rested first.
  import { muscles, readyWords, setsWords, SORE } from '../core/recovery.svelte';
  import Icon from '../parts/Icon.svelte';
  import { pick, picked } from './picked.svelte';
  import Sore from './Sore.svelte';
  const list = $derived(Object.values(muscles()).sort((a, b) => a.share - b.share));
</script>

<section class="sec"><h2>Each muscle</h2><div class="rule">{#each list as m (m.id)}
  {const open = $derived(picked.from === 'list' && picked.id === m.id)}
  <div><button type="button" onclick={() => pick(m.id, 'list')} aria-expanded={open} class="rec-m"><span class="split"><b>{m.name}</b><span class="sm b">{#if m.state === 'ready'}<Icon name="check" heavy={3.2} />{/if}{readyWords(m)}</span></span><span class={['rec-bar', m.state]}><i style:width="{Math.round(m.share * 100)}%"></i></span></button>
    {#if open}<div class="rec-in"><p class="sm muted">{setsWords(m)}{m.sore ? `, ${SORE[m.sore][1].toLowerCase()} sore` : ''}</p><Sore muscle={m} /></div>{/if}</div>{/each}</div></section>
