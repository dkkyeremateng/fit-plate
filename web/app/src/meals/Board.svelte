<script lang="ts">
  // The whole week, a column for each day. On a phone a column opens its day. On a computer every meal opens by itself.
  import { fromWords } from '../core/cooking.svelte';
  import { mealOf } from '../core/food.svelte';
  import { canSwap, kitchenTimes, logged, loggedCount, logTitle, mealDay, myTimes, planned, seeMealDay, weekShown } from '../core/meals.svelte';
  import { isOut } from '../core/out.svelte';
  import { DAY_NAMES } from '../core/progress.svelte';
  import { data, today } from '../core/store.svelte';
  import { lower, upper } from '../core/words';
  import Dish from '../parts/Dish.svelte';
  import Icon from '../parts/Icon.svelte';
  import LogPic from '../parts/LogPic.svelte';
  import OutPic from '../parts/OutPic.svelte';
  import Tock from '../parts/Tock.svelte';
  import { openLog } from '../sheets/Log.svelte';
  import { openOut } from '../sheets/Out.svelte';
  import { openPicker } from '../sheets/Picker.svelte';
  import { openBlock, type Picked } from './picked.svelte';
  let { wide = false, sel }: { wide?: boolean; sel?: Picked | null } = $props();
  const mine = $derived(myTimes().filter(t => t.size !== 'snack').slice(0, 3)), all = $derived(kitchenTimes());
  const mealIn = (day: string, time: string) => mealOf((logged(day, time) || planned(day, time))?.meal_id);
</script>

{#if !wide}
  <div class="board">{#each weekShown() as day, i (day)}
    <button type="button" onclick={() => seeMealDay(day)} aria-pressed={day === mealDay()} class={{ today: day === today(), past: day < today() }} aria-label="{DAY_NAMES[i]}: {mine.map(t => { const log = logged(day, t.id); return log ? `${logTitle(log)}${log.skipped ? ', skipped' : ''}` : isOut(day, t.id) ? 'eating out' : mealIn(day, t.id)?.short_name; }).filter(Boolean).join(', ') || 'nothing planned'}{loggedCount(day) ? `. ${loggedCount(day)} of ${myTimes().length} logged` : ''}">
      <span class="hd"><span class="wd">{DAY_NAMES[i].slice(0, 3)}</span><b class="dn">{+day.slice(8)}</b></span>
      {#each mine as t (t.id)}{const log = $derived(logged(day, t.id))}<span class="bd">{#if log}<LogPic {log} />{:else if isOut(day, t.id)}<OutPic />{:else}<Dish id={mealIn(day, t.id)?.id} />{/if}{#if log}<Tock {log} />{/if}</span>{/each}</button>{/each}</div>
{:else}
  <div class="board wide" style:--rows={all.length}>
    <div class="b-names" aria-hidden="true"><span></span>{#each all as t (t.id)}<span>{t.name}</span>{/each}</div>
    {#each weekShown() as day, i (day)}<div class={['b-col', { today: day === today(), on: day === mealDay() }]}>
      <button type="button" onclick={() => seeMealDay(day)} aria-pressed={day === mealDay()} class="b-head"><span class="wd">{DAY_NAMES[i]}</span><b class="dn">{+day.slice(8)}</b></button>
      {#each all as t (t.id)}
        {const log = $derived(t.me ? logged(day, t.id) : undefined)}{const meal = $derived(mealIn(day, t.id))}{const out = $derived(t.me && isOut(day, t.id))}{const on = $derived(sel?.kind === 'meal' && sel.day === day && sel.time === t.id)}
        <div class={['b-cell', { done: !!log, on }]}><button type="button" onclick={() => openBlock({ kind: 'meal', day, time: t.id }, t.name)} aria-pressed={on} class="b-main">{#if log}<LogPic {log} />{:else if out}<OutPic />{:else}<Dish id={meal?.id} />{/if}<b>{log ? logTitle(log) : out ? 'Eating out' : meal?.short_name || 'Nothing planned'}</b>{#if !t.me}<span class="sm">Just {data.partner?.name}</span>{/if}{#if !log && !out && fromWords(day, t.id)}<span class="sm">{upper(fromWords(day, t.id))}</span>{/if}</button>
          <span class="b-do">{#if log}<button type="button" onclick={() => openLog(day, t.id)} class="chip ok"><Icon name={log.skipped ? 'minus' : 'check'} heavy={3.2} />{log.skipped ? 'Skipped' : 'Logged'}</button>{:else}
            {#if t.me && day <= today() && day === mealDay()}<button type="button" onclick={() => openLog(day, t.id)} aria-label="Log {lower(t.name)}" class="chip">Log</button>{/if}
            {#if canSwap(day)}<button type="button" onclick={() => out ? openOut(day, t.id) : openPicker(day, t.id)} aria-label="{out ? 'Change' : 'Swap'} {DAY_NAMES[i]} {lower(t.name)}" class="chip round"><Icon name="swap" /></button>{/if}{/if}</span></div>{/each}
    </div>{/each}
  </div>
{/if}
