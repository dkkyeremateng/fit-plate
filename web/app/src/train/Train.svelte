<script lang="ts">
  import { led } from '../core/follow.svelte';
  import { doneToday, underWay, view } from '../core/session.svelte';
  import Player from '../player/Player.svelte';
  import DoneToday from './DoneToday.svelte';
  import Ready from './Ready.svelte';
  const done = $derived(doneToday());
</script>

{#if led.warm || underWay()}<Player />{:else if done && !view.again}{#key done.id}<DoneToday {done} />{/key}{:else}<Ready />{/if}
