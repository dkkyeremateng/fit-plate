<script lang="ts">
  // Asked after the first set of a lift someone has never done. The answer changes the sets that are left.
  import { answerOf, asks } from '../core/first.svelte';
  import { isMe, lifters, nameOf, pairOf, together } from '../core/session.svelte';
  import type { Exercise, HowHeavy } from '../core/types';
  import { howHeavy } from '../core/workout.svelte';
  import Avatar from '../parts/Avatar.svelte';
  import Choice from '../parts/Choice.svelte';
  // both: also about the other one of its pair, while resting between the two.
  let { ex, both = false }: { ex: Exercise; both?: boolean } = $props();
  const HOW: [HowHeavy, string][] = [['light', 'Too light'], ['right', 'About right'], ['heavy', 'Too heavy']];
  const list = $derived((both && pairOf(ex) || [ex]).map(e => ({ e, who: lifters().filter(p => asks(e, p)) })).filter(x => x.who.length));
</script>

{#each list as { e, who } (e.id)}
  <div class="feels first-set" data-first-set={e.id}><p class="b">{both && pairOf(ex) ? `${e.name}, how was the weight?` : 'How was that weight?'}</p>
    {#each who as p (p)}{const said = $derived(answerOf(e, p))}
      <div class="feel">{#if together()}<Avatar name={nameOf(p)} theirs={!isMe(p)} />{/if}<Choice label="How the weight was{together() ? ` for ${nameOf(p)}` : ''}" options={HOW} value={said?.how} pick={how => howHeavy(e.id, p, how)} /></div>
      <p class="sm" role="status">{said ? said.note : ''}</p>
    {/each}
  </div>
{/each}
