<script lang="ts">
  // How an exercise is done, and what you want to remember about it.
  import { specLabel } from '../core/labels';
  import { mainMuscles, usesWords } from '../core/edit.svelte';
  import { hideExercise, noteOf, saveNote } from '../core/notes.svelte';
  import { restOf } from '../core/pace.svelte';
  import { canSwap, nameOf } from '../core/session.svelte';
  import { openSwap } from '../core/settings.svelte';
  import { watching, watchStep } from '../core/watch.svelte';
  import Demo from '../figures/Demo.svelte';
  import Icon from '../parts/Icon.svelte';
  import OwnNote from '../player/OwnNote.svelte';
  const list = $derived(watching.list), at = $derived(watching.at), ex = $derived(list[at]);
  let writing = $state<{ id: string; text: string } | null>(null), busy = $state(false);
  async function save(event: SubmitEvent) {
    event.preventDefault();
    if (busy || !writing) return;
    busy = true;
    if (await saveNote(writing.id, writing.text)) writing = null;
    busy = false;
  }
  const focus = (node: HTMLElement) => node.focus();
</script>

{#snippet arrow(to: number, word: string)}<button type="button" onclick={() => { if (list[to]) watchStep(to); }} aria-disabled={!list[to]} aria-label="{word} exercise{list[to] ? `, ${list[to].name}` : ''}"><Icon name={word === 'Next' ? 'right' : 'left'} /></button>{/snippet}

{#if ex}
  <section class="stage"><div class="stage-head"><div><p class="b">{specLabel(ex)}{ex.whose ? ` for ${nameOf(ex.whose)}` : ''}</p><p class="sm">{restOf(ex)} s rest between sets</p></div>{#if list.length > 1}<div class="step-ex">{@render arrow(at - 1, 'Previous')}<span class="sm b tab">{at + 1} of {list.length}</span>{@render arrow(at + 1, 'Next')}</div>{/if}</div>{#key ex.id}<Demo id={ex.id} />{/key}</section>
  <section class="slab"><p class="lead">{ex.tip}</p><p class="sm muted">Works {mainMuscles(ex) || 'the whole body'}, with {usesWords(ex)}.</p>
    {#if watching.swap && !ex.whose && canSwap(ex)}<button type="button" onclick={() => openSwap(ex.id)} class="btn">Swap exercise</button>{/if}
    {#if writing?.id === ex.id}
      <form onsubmit={save} class="stack" style="gap:12px"><label class="field-l">Your note<textarea rows="3" maxlength="200" bind:value={writing.text} {@attach focus} class="input"></textarea></label>
        <p class="sm muted">Only you see this. It shows when you do the exercise.</p>
        <div class="pair"><button type="button" onclick={() => { writing = null; }} class="btn quiet">Cancel</button><button type="submit" class="btn">Save note</button></div></form>
    {:else}<OwnNote id={ex.id} /><div class="pair"><button type="button" onclick={() => { writing = { id: ex.id, text: noteOf(ex.id) }; }} class="btn quiet">{noteOf(ex.id) ? 'Change note' : 'Add a note'}</button>{#if !ex.whose}<button type="button" onclick={() => hideExercise(ex.id)} class="btn quiet">Never show me this</button>{/if}</div>{/if}</section>
{/if}
