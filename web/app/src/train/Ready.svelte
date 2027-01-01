<script lang="ts">
  // Before you start: what it is, how long, and one button. The road below shows every step.
  import { adviceToday, trainWords } from '../core/advice.svelte';
  import { restedLine } from '../core/recovery.svelte';
  import { data } from '../core/store.svelte';
  import { changeWorkouts } from '../core/edit.svelte';
  import { extraWords, lengthsToday, minutes } from '../core/pace.svelte';
  import { exercises, shortToday, together, workout } from '../core/session.svelte';
  import { answerBreak, backWords, setShort, startWorkout, switchWorkout } from '../core/workout.svelte';
  import { openTab } from '../core/ui.svelte';
  import { plural } from '../core/words';
  import Figure from '../figures/Figure.svelte';
  import Choice from '../parts/Choice.svelte';
  import Ask from '../parts/Ask.svelte';
  import AdviceRow from '../recovery/AdviceRow.svelte';
  import Icon from '../parts/Icon.svelte';
  import Harder from './Harder.svelte';
  import Needs from './Needs.svelte';
  import Options, { openOptions, optionWords } from './Options.svelte';
  import Path from './Path.svelte';
  import PlanRow from './PlanRow.svelte';
  import WeekDots from './WeekDots.svelte';
  import { wide } from '../core/wide.svelte';
  const list = $derived(exercises()), all = $derived(workout().slots.length), lengths = $derived(lengthsToday()), short = $derived(shortToday()), advice = $derived(adviceToday()), back = $derived(!!backWords());
  const other = $derived(data.training[workout().mode].workouts.find((w: any) => w.label !== workout().label));
</script>

<div class="train-view">
  <section class="zone sky train-hero">
    <h2 class="wide-t">{workout().name}</h2>
    <p class="hero-line">{list.length < all ? `${list.length} of ${plural(all, 'exercise')}` : plural(list.length, 'exercise')}, about {minutes()} min{together() ? ' together' : ''}{extraWords()}</p>
    <Figure id={list[0].id} />
    <div class="hero-do">
      {#if lengths.length}<div class="time-pick"><Choice label="Time today" options={[[0, 'All of it'], ...lengths.map((n): [number, string] => [n, `${n} min`])]} value={short} pick={setShort} />
        {#if short}<p class="sm">The main exercises stay. What you skip today keeps its weights for next time.</p>{/if}</div>{/if}
      {#if back}<Ask title="Welcome back" no={['Keep my weights', () => answerBreak(false)]} yes={['Start lighter', () => answerBreak(true)]}>{backWords()}</Ask>{/if}
      {#if advice}<AdviceRow {advice} />{/if}
      <button type="button" onclick={startWorkout} class="btn big">{trainWords(advice?.wait)}</button>
      {#if !advice}<button type="button" onclick={() => openTab('recovery')} class="link rec-link">{restedLine()}</button>{/if}
      <div class="hero-links"><button type="button" onclick={() => switchWorkout(other.label)} aria-label="Do {other.name} instead" class="chip glass"><Icon name="swap" />Switch</button><button type="button" onclick={openOptions} class="chip glass only-narrow"><Icon name="sliders" /><span class="cut">{optionWords()}</span></button></div>
    </div>
  </section>
  <section class="train-path">{#if !wide.current}<Needs {list} />{/if}<div class="split"><h2>Step by step</h2><button type="button" onclick={changeWorkouts} class="link">Change exercises</button></div><Path /></section>
  <div class="train-side">
    <section class="sec options only-wide"><h2>How it runs</h2><Options /></section>
    <Harder />
    {#if wide.current}<Needs {list} />{/if}
    <WeekDots />
    <PlanRow />
  </div>
</div>
