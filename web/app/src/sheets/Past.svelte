<script lang="ts">
  // Fixing or adding a workout from another day.
  import { data, sub, today } from '../core/store.svelte';
  import { addLift, addSet, dropSet, editing, pastWorkout, savePast } from '../core/history.svelte';
  import { known, timed } from '../core/session.svelte';
  import Choice from '../parts/Choice.svelte';
  const past = $derived(editing.past), others = $derived(data.catalogue.exercises.filter((e: any) => !past?.lifts.some(l => l.id === e.id)).sort((a: any, b: any) => a.name.localeCompare(b.name)));
  const typed = () => { if (past) past.error = ''; };
  function add(event: Event & { currentTarget: HTMLSelectElement }) { if (event.currentTarget.value) addLift(event.currentTarget.value); event.currentTarget.value = ''; }
</script>

{#if past}
  {#if !sub.online}<p class="note">You need a connection to {past.saved ? 'change' : 'add'} a past workout.</p>{/if}
  <section class="slab"><label class="field-l">Day<input type="date" max={today()} bind:value={past.day} oninput={typed} class="input" /></label>
    {#if !past.saved}<div class="stack" style="gap:8px"><p class="b">Workout</p><Choice label="Workout" options={data.training.solo.workouts.map((w: any) => [w.label, w.name])} value={past.label} pick={pastWorkout} /></div>{/if}</section>
  {#each past.lifts as lift, li (lift.id)}
    {const ex = $derived(known(lift.id))}{const what = $derived(timed(ex) ? 'Seconds' : 'Reps')}{const one = $derived(ex.is_bodyweight)}
    <section class="slab"><div class="split"><h3>{ex.name}</h3><button type="button" onclick={() => { past.lifts.splice(li, 1); typed(); }} aria-label="Remove {ex.name}" class="link">Remove</button></div>
      <div class="stack" style="gap:8px"><div class={['past-set sm muted', { one }]} aria-hidden="true"><span></span>{#if !one}<span>Weight, kg</span>{/if}<span>{what}</span></div>
        {#each lift.sets as s, si (s)}<div class={['past-set', { one }]}><span class="b">{si + 1}</span>{#if !one}<input type="number" inputmode="decimal" step="any" min="0" autocomplete="off" aria-label="{ex.name}, set {si + 1}, weight in kg" bind:value={s.weight} oninput={typed} class="input" />{/if}<input type="number" inputmode="decimal" step="any" min="0" autocomplete="off" aria-label="{ex.name}, set {si + 1}, {what.toLowerCase()}" bind:value={s.reps} oninput={typed} class="input" /><button type="button" onclick={() => dropSet(li, si)} aria-label="Remove set {si + 1} of {ex.name}">×</button></div>{/each}</div>
      <button type="button" onclick={() => addSet(li)} aria-label="Add a set of {ex.name}" class="btn quiet">Add a set</button></section>
  {/each}
  <label class="field-l">Add an exercise<select onchange={add} class="input"><option value="">Choose one</option>{#each others as e (e.id)}<option value={e.id}>{e.name}</option>{/each}</select></label>
  <p id="past-error" role="alert" class="err">{past.error}</p>
  <button type="button" onclick={savePast} disabled={past.busy} class="btn">{past.saved ? 'Save changes' : 'Add workout'}</button>
  <p class="sm muted">Your bests and next targets are worked out again after you save.{past.saved?.with_partner ? " Your partner's sets don't change." : ''}</p>
{/if}
