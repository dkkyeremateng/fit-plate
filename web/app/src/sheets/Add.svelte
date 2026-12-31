<script lang="ts">
  import { addExercise, canAdd, editor, mainMuscles, usesWords } from '../core/edit.svelte';
  import Thumb from '../figures/Thumb.svelte';
  const all = $derived(canAdd());
</script>

{#if all.kinds.length}
  <div role="group" aria-label="Kind of exercise" style="display:flex;flex-wrap:wrap;gap:8px">{#each all.kinds as [id, name] (id)}<button type="button" onclick={() => { editor.kind = id; }} aria-pressed={id === all.kind} class="chip kind">{name}</button>{/each}</div>
  <div class="stack" style="gap:8px">{#each all.list as ex (ex.id)}<button type="button" onclick={() => addExercise(ex.id)} class="meal-card"><Thumb id={ex.id} /><span class="grow"><span class="b">{ex.name}</span><br /><span class="sm muted">{mainMuscles(ex) ? `For ${mainMuscles(ex)}. ` : ''}Uses {usesWords(ex)}</span></span></button>{/each}</div>
{:else}<p>Everything that suits you and your equipment is in this workout already.</p>{/if}
