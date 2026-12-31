<script lang="ts">
  // What the workouts are made from.
  import { sub } from '../core/store.svelte';
  import { hiddenOnes, showExercise } from '../core/notes.svelte';
  import { GOALS, LEAVE_OUT, LEVELS, leaveOut, pickLevel, plan } from '../core/plan.svelte';
  import Choice from '../parts/Choice.svelte';
  import TickRow from '../parts/TickRow.svelte';
  const form = $derived(plan.form!), hidden = $derived(plan.setupFor ? [] : hiddenOnes());
</script>

{#snippet question(name: string, options: [any, string][], key: 'minutes' | 'workouts_a_week' | 'goal')}<div class="stack" style="gap:8px"><p class="b">{name}</p><Choice label={name} {options} value={form[key]} pick={v => { (form as any)[key] = v; }} /></div>{/snippet}

{#if !sub.online}<p class="note">You need a connection to make new workouts.</p>{/if}
<section class="slab"><h3>How long do you have?</h3>
  {@render question('Minutes a workout, after warm-up', [15, 30, 45, 60].map(n => [n, `${n}`]), 'minutes')}
  {@render question('Workouts a week', [2, 3, 4].map(n => [n, `${n} days`]), 'workouts_a_week')}</section>
<section class="slab"><h3>About you</h3>
  {@render question('Goal', GOALS, 'goal')}
  <div class="stack" style="gap:8px"><p class="b">Lifting experience</p><Choice label="Lifting experience" options={LEVELS} value={form.experience} pick={pickLevel} />
    {#if !plan.setupFor}<p class="sm muted">This is saved as you tap. Your exercises stay the same until you make new workouts.</p>{/if}</div>
  <div><p class="b">Leave out</p><div class="rule">{#each LEAVE_OUT as [id, name] (id)}<TickRow {name} on={form.leave_out.includes(id)} toggle={() => leaveOut(id)} />{/each}</div></div>
  {#if hidden.length}<div><p class="b">Never shown</p><ul class="rule">{#each hidden as ex (ex.id)}<li class="split" style="min-height:52px"><span>{ex.name}</span><button type="button" onclick={() => showExercise(ex.id)} aria-label="Show {ex.name} again" class="link">Show again</button></li>{/each}</ul></div>{/if}</section>
