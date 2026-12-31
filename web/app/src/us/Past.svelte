<script lang="ts">
  import { data, justDone } from '../core/store.svelte';
  import { deletePast, older, openPast, showOlder } from '../core/history.svelte';
  import { plural } from '../core/words';
  import Did from '../parts/Did.svelte';
  import Icon from '../parts/Icon.svelte';
  import CheerButton from './CheerButton.svelte';
  import PastTop from './PastTop.svelte';
  let { mine, count = 0 }: { mine: boolean; count?: number } = $props();
  const past = $derived(mine ? data.history : data.theirs.workouts), unsent = $derived(mine ? justDone() : []), who = $derived(mine ? data.partner?.name || 'your partner' : 'you');
</script>

<section class="slab past">
  <div class="split"><div><h2>Past workouts</h2><p class="sm muted">{plural(count, 'workout')} so far</p></div>{#if mine}<button type="button" onclick={() => openPast()} class="chip"><Icon name="plus" />Add one</button>{/if}</div>
  {#if unsent.length || past.list.length}
    <div class="rule">
      {#each unsent as w (w.id)}<details><PastTop workout={w} unsent /><div class="stack open-d"><Did workout={w} /></div></details>{/each}
      {#each past.list.slice(0, older.shown) as w (w.id)}<details><PastTop workout={w} who={w.with_partner ? who : ''} /><div class="stack open-d"><Did workout={w} />
        {#if mine}<div class="pair"><button type="button" onclick={() => openPast(w.id)} class="btn quiet">Edit</button><button type="button" onclick={() => deletePast(w.id)} class="btn danger">Delete</button></div>{:else}<div><CheerButton id={w.id} /></div>{/if}</div></details>{/each}
    </div>
    {#if past.next || past.list.length > older.shown}<button type="button" onclick={() => showOlder(!mine)} class="btn quiet">Show older</button>{/if}
  {:else}<p class="muted">{mine ? 'Your workouts show here once you finish one. You can also add one you did before.' : 'No workouts yet.'}</p>{/if}
</section>
