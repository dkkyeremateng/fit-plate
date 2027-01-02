<script lang="ts">
  // One thing on the line of the day.
  import { adviceToday, trainWords } from '../core/advice.svelte';
  import { fromWords } from '../core/cooking.svelte';
  import { nextWords, offToday } from '../core/days.svelte';
  import { setCount } from '../core/history.svelte';
  import { clock, kcalWords, logWords, planned, timeWords } from '../core/meals.svelte';
  import { outWords } from '../core/out.svelte';
  import { minutes } from '../core/pace.svelte';
  import { exercises } from '../core/session.svelte';
  import { data, today } from '../core/store.svelte';
  import { startWorkout } from '../core/workout.svelte';
  import { lower, plural, upper } from '../core/words';
  import Thumb from '../figures/Thumb.svelte';
  import Dish from '../parts/Dish.svelte';
  import Icon from '../parts/Icon.svelte';
  import LogPic from '../parts/LogPic.svelte';
  import OutPic from '../parts/OutPic.svelte';
  import Tock from '../parts/Tock.svelte';
  import { openLog } from '../sheets/Log.svelte';
  import { openOut } from '../sheets/Out.svelte';
  import { openPicker } from '../sheets/Picker.svelte';
  import { openItem } from './blocks';
  import { betterWords, titleOf, type Item } from './day.svelte';
  // said: the big card says already what suits today.
  let { x, day, said = false }: { x: Item; day: string; said?: boolean } = $props();
  const off = $derived(x.kind === 'workout' && x.state === 'rest'), wait = $derived(adviceToday()?.wait), name = $derived(x.kind === 'extra' ? x.log.time_name : x.name), plate = $derived(x.kind === 'meal' ? planned(day, x.id)?.plate : null);
  const line = $derived.by(() => {
    if (x.kind !== 'workout') return x.log ? [name + timeWords(x.log), lower(logWords(x.log))].filter(Boolean).join(', ') : x.kind === 'meal' ? x.out ? upper(outWords(day, x.id)) : upper([kcalWords(plate, x.meal, true), fromWords(day, x.id)].filter(Boolean).join(', ')) : '';
    if (off) return offToday() ? `Next workout ${nextWords()}` : 'Your workout waits for you';
    if (x.done) return x.did ? plural(setCount(x.did), 'set') : 'Done';
    const advice = x.state === 'todo' && !said && adviceToday();
    if (advice && (betterWords() || !advice.wait)) return betterWords() || advice.title;
    return `About ${x.state === 'todo' ? minutes() : data.training.solo?.workouts.find((w: any) => w.label === x.label)?.minutes ?? minutes()} min`;
  });
  const first = $derived(x.kind === 'workout' && !x.done && !off ? x.state === 'plan' ? data.training.solo?.workouts.find((w: any) => w.label === x.label)?.exercises[0]?.exercise_id : exercises()[0]?.id : '');
</script>

<li class={['tl', x.kind === 'workout' ? 'lift' : 'meal', { done: x.done, off }]}>
  <button type="button" onclick={() => openItem(x, day)} class="tl-main"><span class="node">{#if x.kind !== 'workout'}{#if x.log}<LogPic log={x.log} />{:else if x.kind === 'meal' && x.out}<OutPic />{:else}<Dish id={x.kind === 'meal' ? x.meal?.id : null} />{/if}{:else if first}<Thumb id={first} />{:else}<Icon name={off ? 'leaf' : 'train'} />{/if}</span>
    <span class="tl-words">{#if !x.done && !off}<span class="at">{x.kind === 'workout' ? '' : `${name}, `}{clock(x.at)}</span>{/if}<b>{titleOf(x)}</b>{#if line}<span class="sm">{line}</span>{/if}</span></button>
  {#if x.done}<Tock log={x.kind === 'workout' ? undefined : x.log} />
  {:else if x.kind === 'workout'}{#if day === today() && !off}<button type="button" onclick={startWorkout} aria-label={trainWords(wait)} class={['chip', { strong: !wait }]}>{wait ? 'Train' : 'Start'}</button>{/if}
  {:else if day <= today()}<button type="button" onclick={() => openLog(day, x.id)} aria-label="Log {lower(name)}" class="chip">Log</button>
  {:else if x.kind === 'meal' && x.out}<button type="button" onclick={() => openOut(day, x.id)} aria-label="Change {lower(name)}" class="chip round"><Icon name="swap" /></button>
  {:else}<button type="button" onclick={() => openPicker(day, x.id)} aria-label="Swap {lower(name)}" class="chip round"><Icon name="swap" /></button>{/if}</li>
