<script lang="ts">
  // The workout under way. One thing at a time takes the whole screen.
  import { data } from '../core/store.svelte';
  import { led } from '../core/follow.svelte';
  import { current, exercises } from '../core/session.svelte';
  import { stretches } from '../core/pace.svelte';
  import { restCovers } from './cover.svelte';
  import Feel from './Feel.svelte';
  import Guide from './Guide.svelte';
  import Lift from './Lift.svelte';
  import PlayBar from './PlayBar.svelte';
  import Rest from './Rest.svelte';
  import SessionList from './SessionList.svelte';
  import Warm from './Warm.svelte';
  const ex = $derived(current());
</script>

{#if led.warm}<Warm />
{:else}
  {#if led.guide}<Guide />
  {:else if ex}
    <PlayBar now={ex.id} />
    {#key ex.id}{#if restCovers(ex)}<Rest {ex} />{:else}<Lift {ex} />{/if}{/key}
  {:else}
    <PlayBar />
    <section class="p-done"><div><h2>That's every set</h2><p class="lead">Save it to add this workout to your history{data.me!.cool_down && stretches().length ? '. Then the cool-down starts' : ''}. How it felt helps to work out your next weights.</p></div>
      <div class="p-feels">{#each exercises() as e (e.id)}<Feel ex={e} words="{e.name}, how did it feel?" />{/each}</div></section>
  {/if}
  <aside class="p-list"><SessionList /></aside>
{/if}
