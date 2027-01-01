<script lang="ts">
  // What the meal in a picture could be called. They tap one or type their own, because everything after it depends on the name.
  import type { Naming } from '../core/estimates.svelte';
  import Radio from './Radio.svelte';
  // `words`: why to check it. `pick` gets the one they tapped.
  let { naming, name, words, pick }: { naming: Naming; name: string; words: string; pick: (name: string) => void } = $props();
</script>

{#if naming.busy}<p role="status" class="note info">Looking for a name. This takes about 5 seconds. You can also type it yourself.</p>
{:else if naming.names.length > 1}<div class="stack" style="gap:8px"><div><p class="b">Which one is it?</p><p class="sm muted">They can look the same in a picture. {words}</p></div>
  <div role="radiogroup" aria-label="Which one is it" class="rule">{#each naming.names as x (x)}<Radio name={x} on={x === name} pick={() => pick(x)} />{/each}</div></div>
{:else if naming.names.length}<p class="note info">It looks like <b>{naming.names[0]}</b>. {words}</p>{/if}
{#if naming.wrong && !name.trim()}<p role="alert" class="err">{naming.wrong}</p>{/if}
