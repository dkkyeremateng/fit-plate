<script lang="ts">
  // What the workouts are made from.
  import { dayNames, daysChosen, fitDays, FEWEST, MOST, setDays, trainingDays } from '../core/days.svelte';
  import { DAY_NAMES } from '../core/progress.svelte';
  import { data, sub } from '../core/store.svelte';
  import { toast } from '../core/ui.svelte';
  import { hiddenOnes, showExercise } from '../core/notes.svelte';
  import { GOALS, LEAVE_OUT, LEVELS, leaveOut, pickLevel, plan } from '../core/plan.svelte';
  import Choice from '../parts/Choice.svelte';
  import TickRow from '../parts/TickRow.svelte';
  const form = $derived(plan.form!), hidden = $derived(plan.setupFor ? [] : hiddenOnes()), days = $derived(trainingDays());
  // The number of workouts is always the number of days.
  async function choose(next: number[]) {
    form.workouts_a_week = next.length;
    await setDays(next);
    if (plan.form) plan.form.workouts_a_week = data.plan.workouts_a_week; // when it couldn't be saved
  }
  function tapDay(day: number) {
    const on = days.includes(day);
    if (on && days.length <= FEWEST) return toast(`Keep at least ${FEWEST} days. Choose another one first`);
    if (!on && days.length >= MOST) return toast(`${MOST} days is the most. Tap one of yours first to drop it`);
    choose(on ? days.filter(d => d !== day) : [...days, day].sort());
  }
</script>

{#snippet question(name: string, options: [any, string][], key: 'minutes' | 'goal')}<div class="stack" style="gap:8px"><p class="b">{name}</p><Choice label={name} {options} value={form[key]} pick={v => { (form as any)[key] = v; }} /></div>{/snippet}

{#if !sub.online}<p class="note">You need a connection to make new workouts.</p>{/if}
<section class="slab"><h3>How long do you have?</h3>
  {@render question('Minutes a workout, after warm-up', [15, 30, 45, 60].map(n => [n, `${n}`]), 'minutes')}
  <div class="stack" style="gap:8px"><p class="b">Workouts a week</p><Choice label="Workouts a week" options={[2, 3, 4].map((n): [number, string] => [n, `${n} days`])} value={form.workouts_a_week} pick={n => choose(fitDays(days, n))} /></div>
  <div class="stack" style="gap:8px"><p class="b">Days you train</p>
    <div role="group" aria-label="Days you train" class="seg week-days">{#each DAY_NAMES as name, i (name)}<button type="button" onclick={() => tapDay(i + 1)} aria-label={name} aria-pressed={days.includes(i + 1)}>{name.slice(0, 3)}</button>{/each}</div>
    {#if daysChosen()}<p class="sm muted">Saved as you tap. Your workouts and your reminder follow these days, and you can still train on any other.</p>
    {:else}<p class="sm muted">These are only our suggestion. Until you choose, your workout shows every day.</p><button type="button" onclick={() => choose(days)} class="btn quiet">Train on {dayNames(days)}</button>{/if}</div></section>
<section class="slab"><h3>About you</h3>
  {@render question('Goal', GOALS, 'goal')}
  <div class="stack" style="gap:8px"><p class="b">Lifting experience</p><Choice label="Lifting experience" options={LEVELS} value={form.experience} pick={pickLevel} />
    {#if !plan.setupFor}<p class="sm muted">This is saved as you tap. Your exercises stay the same until you make new workouts.</p>{/if}</div>
  <div><p class="b">Leave out</p><div class="rule">{#each LEAVE_OUT as [id, name] (id)}<TickRow {name} on={form.leave_out.includes(id)} toggle={() => leaveOut(id)} />{/each}</div></div>
  {#if hidden.length}<div><p class="b">Never shown</p><ul class="rule">{#each hidden as ex (ex.id)}<li class="split" style="min-height:52px"><span>{ex.name}</span><button type="button" onclick={() => showExercise(ex.id)} aria-label="Show {ex.name} again" class="link">Show again</button></li>{/each}</ul></div>{/if}</section>
