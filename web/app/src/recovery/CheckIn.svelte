<script lang="ts">
  import { answered, FEELS, keep, muscles, recoveryOn, setSore, SLEEP, SORE } from '../core/recovery.svelte';
  import { tick } from 'svelte';
  import { listWords, lower, upper } from '../core/words';
  import Choice from '../parts/Choice.svelte';
  const said = $derived(recoveryOn()), list = $derived(Object.values(muscles()).map(m => ({ ...m, level: said?.sore[m.id] ?? m.sore })));
  // Three questions the first time you look. After that one line, until you want to change it.
  let open = $state(!answered()), at = $state<HTMLElement>();
  const sore = $derived(list.filter(m => said?.sore[m.id]).map(m => lower(m.name)));
  const words = $derived(upper([said?.sleep_hours && `${SLEEP.find(x => x[0] === said.sleep_hours)![1]} hours of sleep`, said?.feels && `feeling ${lower(FEELS.find(x => x[0] === said.feels)![1])}`, sore.length && `sore ${listWords(sore)}`].filter(Boolean).join(', ')) || 'Nothing sore');
  function turn(to: boolean) { open = to; tick().then(() => at?.focus({ preventScroll: true })); }
</script>

{#if !open && answered()}<section class="rec-check"><div class="split"><div><h2 bind:this={at} tabindex="-1">How are you today?</h2><p>{words}</p></div><button type="button" onclick={() => turn(true)} aria-label="Change how you are today" class="link">Change</button></div></section>
{:else}<section class="rec-check">
  <div><h2 bind:this={at} tabindex="-1">How are you today?</h2><p class="sm muted">{answered() ? 'Saved. Only you can see this.' : 'Three quick taps. Only you can see this. Until then, the advice goes by your workouts alone.'}</p></div>
  <div class="rec-q"><p class="b">Hours of sleep last night</p><Choice label="Hours of sleep last night" options={SLEEP} value={said?.sleep_hours} pick={sleep_hours => keep({ sleep_hours })} /></div>
  <div class="rec-q"><p class="b">How you feel</p><Choice label="How you feel" options={FEELS} value={said?.feels} pick={feels => keep({ feels })} /></div>
  <div class="rec-q"><p class="b">Anything sore?</p>
    <div role="group" aria-label="Anything sore?" class="chips">{#each list as m (m.id)}<button type="button" onclick={() => setSore(m.id, (m.level + 1) % 3)} class="chip sore-{m.level}">{m.name}{m.level ? `, ${SORE[m.level][1].toLowerCase()}` : ''}</button>{/each}</div>
    <p class="sm muted">Tap once for a bit sore, twice for very sore.</p></div>
  {#if answered()}<button type="button" onclick={() => turn(false)} class="btn quiet">Done</button>{/if}
</section>{/if}
