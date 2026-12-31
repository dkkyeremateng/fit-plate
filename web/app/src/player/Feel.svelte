<script lang="ts">
  import { feltOf, isMe, lifters, nameOf, together } from '../core/session.svelte';
  import type { Exercise } from '../core/types';
  import { feel } from '../core/workout.svelte';
  import Avatar from '../parts/Avatar.svelte';
  import Choice from '../parts/Choice.svelte';
  let { ex, words = 'How did that feel?' }: { ex: Exercise; words?: string } = $props();
  const FEELS: [string, string][] = [['easy', 'Easy'], ['good', 'Good'], ['hard', 'Hard']];
</script>

<div class="feels"><p class="b">{words}</p>
  {#each lifters() as p (p)}<div class="feel">{#if together()}<Avatar name={nameOf(p)} theirs={!isMe(p)} />{/if}<Choice label="How that felt{together() ? ` for ${nameOf(p)}` : ''}" options={FEELS} value={feltOf(ex, p)} pick={how => feel(ex.id, p, how)} /></div>{/each}
</div>
