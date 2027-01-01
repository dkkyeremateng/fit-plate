<script lang="ts">
  // The workout of the day on show: the one to do, the one under way, or what was done.
  import { adviceToday, restToday, trainWords } from '../core/advice.svelte';
  import { data, justDone, niceDay, today } from '../core/store.svelte';
  import { openPast, setCount } from '../core/history.svelte';
  import { specLabel } from '../core/labels';
  import { extraWords, minutes } from '../core/pace.svelte';
  import { DAY_NAMES } from '../core/progress.svelte';
  import { doneToday, exercises, underWay, workout } from '../core/session.svelte';
  import { weekOf } from '../core/store.svelte';
  import { openTab } from '../core/ui.svelte';
  import { setsDone, startWorkout, switchWorkout } from '../core/workout.svelte';
  import { plural } from '../core/words';
  import Figure from '../figures/Figure.svelte';
  import Thumb from '../figures/Thumb.svelte';
  import Did from '../parts/Did.svelte';
  import Icon from '../parts/Icon.svelte';
  import { viewed } from './day.svelte';
  const now = $derived(viewed() === today()), under = $derived(underWay()), day = $derived(DAY_NAMES[weekOf(viewed()).indexOf(viewed())]);
  const done = $derived(now ? !under && doneToday() : [...justDone(), ...data.history.list].find(w => w.performed_on === viewed()) || null), saved = $derived(!!done && data.history.list.some(w => w.id === done.id));
  const wait = $derived(adviceToday()?.wait), list = $derived(exercises()), other = $derived(data.training[workout().mode].workouts.find((w: any) => w.label !== workout().label));
</script>

{#if done}
  <div class="peek sky"><p class="at">{niceDay(viewed())}</p><h2>{done.name}</h2><p>{plural(setCount(done), 'set')} done{done.new_bests.length ? `, ${plural(done.new_bests.length, 'new best')}` : ''}</p></div>
  <Did workout={done} />
  {#if now}<button type="button" onclick={() => openTab('workout')} class="btn quiet">See what comes next</button>{:else if saved}<button type="button" onclick={() => openPast(done.id)} class="btn quiet">Edit this workout</button>{/if}
{:else if now}
  <div class="peek sky"><p class="at">{under ? 'Under way' : 'Next workout'}</p><h2>{workout().name}</h2><p>{plural(list.length, 'exercise')}, about {minutes()} min{under ? '' : extraWords()}{#if adviceToday()?.better}<br /><b>{adviceToday()!.better}</b>{/if}</p><Figure id={list[0].id} /></div>
  {#if under}<button type="button" onclick={() => openTab('workout')} class="btn big">Carry on{setsDone().done ? `, ${plural(setsDone().done, 'set')} done` : ''}</button>{:else}<button type="button" onclick={startWorkout} class={['btn', wait ? 'quiet' : 'big']}>{trainWords(wait)}</button>{/if}
  <ol class="peek-list">{#each list as ex (ex.id)}<li><Thumb id={ex.id} /><span class="grow"><b>{ex.name}</b><br /><span class="sm muted">{specLabel(ex)}</span></span></li>{/each}</ol>
  {#if !under}<div class={{ pair: wait !== 'chosen' }}><button type="button" onclick={() => switchWorkout(other.label)} aria-label="Do {other.name} instead" class="btn quiet"><Icon name="swap" />{wait === 'chosen' ? 'Switch workout' : 'Switch'}</button>{#if wait !== 'chosen'}<button type="button" onclick={restToday} class="btn quiet"><Icon name="leaf" />Not today</button>{/if}</div>{/if}
{:else}<div class="empty"><Icon name="leaf" /><p><b>No workout on {day}.</b> {viewed() > today() ? 'Train when it suits you. Your next one is always ready under Today.' : 'Rest days are when you get stronger.'}</p></div>{/if}
