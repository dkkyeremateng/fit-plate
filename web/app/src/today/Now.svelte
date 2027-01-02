<script lang="ts">
  // The big block for what to do now: a meal or the workout.
  import { adviceToday, restToday, trainWords } from '../core/advice.svelte';
  import { fromWords } from '../core/cooking.svelte';
  import { clock, kcalWords, makeWords, planned } from '../core/meals.svelte';
  import { outWords } from '../core/out.svelte';
  import { extraWords, minutes } from '../core/pace.svelte';
  import { exercises } from '../core/session.svelte';
  import { openTab } from '../core/ui.svelte';
  import { setsDone, startWorkout } from '../core/workout.svelte';
  import { lower, plural, upper } from '../core/words';
  import Figure from '../figures/Figure.svelte';
  import Dish from '../parts/Dish.svelte';
  import Icon from '../parts/Icon.svelte';
  import OutPic from '../parts/OutPic.svelte';
  import { openLog } from '../sheets/Log.svelte';
  import { openOut } from '../sheets/Out.svelte';
  import { openPicker } from '../sheets/Picker.svelte';
  import { openItem } from './blocks';
  import { betterWords, titleOf, type Item } from './day.svelte';
  let { x, day }: { x: Item; day: string } = $props();
  const list = $derived(exercises()), under = $derived(x.kind === 'workout' && x.state === 'under'), wait = $derived(adviceToday()?.wait), alone = $derived(betterWords()), plate = $derived(x.kind === 'meal' ? planned(day, x.id)?.plate : null);
</script>

{#if x.kind === 'workout'}
  <section class="now-block sky">
    <button type="button" onclick={() => openItem(x, day)} aria-label="{x.name}, open it" class="now-top"><span class="now-words"><span class="at">{under ? 'Under way' : clock(x.at)}</span><b class="now-t">{x.name}</b><span>{plural(list.length, 'exercise')}<br />About {minutes()} min{under ? '' : extraWords()}{#if alone}<br /><b>{alone}</b>{/if}</span></span><Icon name="right" look="end" /></button>
    <Figure id={list[0].id} />
    <div class={['now-do', { 'two-do': alone }]}>{#if under}<button type="button" onclick={() => openTab('workout')} class="btn big">Carry on{setsDone().done ? `, ${plural(setsDone().done, 'set')} done` : ''}</button>{:else}<button type="button" onclick={startWorkout} class={['btn big', { glass: wait }]}>{trainWords(wait)}</button>{#if alone}<button type="button" onclick={restToday} class="btn glass">Make it a rest day</button>{/if}{/if}</div>
  </section>
{:else if x.kind === 'meal'}
  <section class="now-block tang">
    <button type="button" onclick={() => openItem(x, day)} aria-label="{x.name}, open it" class="now-top"><span class="now-words"><span class="at">{x.name}, {clock(x.at)}</span><b class="now-t">{titleOf(x)}</b>{#if x.meal}<span>{#if kcalWords(plate, x.meal)}{upper(kcalWords(plate, x.meal, true))}<br />{/if}{#if fromWords(day, x.id)}{upper(fromWords(day, x.id))}{:else}{upper(makeWords(x.meal, ' to make'))}{/if}</span>{:else if x.out}<span>{#if outWords(day, x.id)}{upper(outWords(day, x.id))}<br />{/if}Log it with a name or a picture</span>{/if}</span></button>
    {#if x.meal}<Dish id={x.meal.id} look="now-dish" />{:else if x.out}<OutPic look="now-dish" />{/if}
    <div class="now-do duo-do"><button type="button" onclick={() => openLog(day, x.id)} aria-label="Log {lower(x.name)}" class="btn big">Log it</button><button type="button" onclick={() => x.out ? openOut(day, x.id) : openPicker(day, x.id)} aria-label="{x.out ? 'Change' : 'Swap'} {lower(x.name)}" class="btn big glass"><Icon name="swap" />{x.out ? 'Change' : 'Swap'}</button></div>
  </section>
{/if}
