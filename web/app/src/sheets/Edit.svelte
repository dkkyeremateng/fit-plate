<script lang="ts">
  import { data } from '../core/store.svelte';
  import { canSave, check, editMinutes, editor, FEWEST_SETS, lookOf, MOST, moveEdit, nameNow, openAdd, problems, problemsAt, removeEdit, saveEdit, setsEdit, shape, watchEdit } from '../core/edit.svelte';
  import { specLabel } from '../core/labels';
  import { restOf } from '../core/pace.svelte';
  import { plural } from '../core/words';
  import Thumb from '../figures/Thumb.svelte';
  import Choice from '../parts/Choice.svelte';
  import Icon from '../parts/Icon.svelte';
  import WatchMark from '../parts/WatchMark.svelte';
  const e = $derived(editor.now), list = $derived(e?.lists[e.label] || []), now = $derived(e && lookOf(e.label)), most = $derived(e?.look?.most_sets || 4), about = $derived(e ? problems() : []);
</script>

{#snippet step(id: string, name: string, dir: number, stop: boolean)}<button type="button" aria-disabled={stop} onclick={() => { if (!stop) setsEdit(id, dir); }} aria-label="{dir < 0 ? 'Fewer' : 'More'} sets of {name}">{dir < 0 ? '−' : '+'}</button>{/snippet}
{#snippet arrow(id: string, name: string, dir: number, stop: boolean)}<button type="button" aria-disabled={stop} onclick={() => { if (!stop) moveEdit(id, dir); }} aria-label="Move {name} {dir < 0 ? 'up' : 'down'}"><Icon name={dir < 0 ? 'up' : 'down'} /></button>{/snippet}

{#if e}
  <Choice label="Workout" options={['A', 'B'].map((l): [string, string] => [l, nameNow(l)])} value={e.label} pick={v => { e.label = v; }} look="page" />
  <div role="status">{#if e.failed}<div class="note stack" style="gap:12px"><p>{e.failed}</p><button type="button" onclick={check} class="btn quiet">Try again</button></div>
    {:else if about.length}<div class="note stack" style="gap:12px">{#each about as p (p)}<p><b>{lookOf(p.label)!.name}:</b> {p.title}</p>{/each}{#if e.look?.longer_minutes}<button type="button" onclick={() => editMinutes(e.look!.longer_minutes!)} class="btn quiet">Allow up to {e.look.longer_minutes} min</button>{/if}</div>{/if}</div>
  <section class="slab list"><div class="list-h split base"><h3>{nameNow(e.label)}</h3><p class="sm muted">{now ? `About ${now.minutes} of ${e.form.minutes} min` : ''}</p></div>
    <ol class="rule">{#each list as x, i (x.id)}{const ex = $derived(shape(x))}
      <li class="edit-row"><button type="button" onclick={() => watchEdit(x.id)} class="ex-row"><Thumb id={x.id} /><span class="grow"><span class="b">{ex.name}</span><br /><span class="sm muted">{specLabel(ex)}, {restOf(ex)} s rest</span></span><WatchMark /></button>
        {#each problemsAt(i) as p (p)}<p class="err">{p.title}</p>{/each}
        <div class="edit-ctl"><div class="step-ex">{@render arrow(x.id, ex.name, -1, i === 0)}{@render arrow(x.id, ex.name, 1, i === list.length - 1)}</div>
          <div class="step-ex" role="group" aria-label="Sets of {ex.name}">{@render step(x.id, ex.name, -1, x.sets <= FEWEST_SETS)}<span class="b tab">{plural(x.sets, 'set')}</span>{@render step(x.id, ex.name, 1, x.sets >= most)}</div>
          <button type="button" onclick={() => removeEdit(x.id)} aria-label="Remove {ex.name}" class="link"><span class="word">Remove</span><span class="cross" aria-hidden="true">×</span></button></div></li>{/each}</ol></section>
  {#if list.length < MOST}<button type="button" onclick={openAdd} class="btn quiet">Add an exercise</button>{/if}
  <button type="button" onclick={saveEdit} disabled={!canSave()} class="btn big">{e.isNew ? 'Use these workouts' : 'Save changes'}</button>
  <p class="sm muted">Put the exercises that matter most first. On a day with little time, the last ones go first. Lifts you keep carry on from your last weights.{data.plan.source === 'standard' ? ' Saving makes these your own plan, with reps for your goal.' : ''}</p>
{/if}
