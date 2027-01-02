<script lang="ts">
  // The week on a computer: seven columns with hours, and what you tapped at the side.
  import { minutes } from '../core/pace.svelte';
  import { ateEarly, ateLate, clock, eatingHours, loggedCount, logWords, kcalWords, minuteNow, myTimes, planned, ready } from '../core/meals.svelte';
  import { outWords } from '../core/out.svelte';
  import { DAY_NAMES } from '../core/progress.svelte';
  import { exercises } from '../core/session.svelte';
  import { data, today, weekOf } from '../core/store.svelte';
  import { lower, plural } from '../core/words';
  import Thumb from '../figures/Thumb.svelte';
  import Dish from '../parts/Dish.svelte';
  import Icon from '../parts/Icon.svelte';
  import LogPic from '../parts/LogPic.svelte';
  import OutPic from '../parts/OutPic.svelte';
  import Rings from '../parts/Rings.svelte';
  import { trainedOn } from '../train/week.svelte';
  import { openFast, openItem } from './blocks';
  import { dayItems, seeDay, titleOf, viewed, type Item } from './day.svelte';
  let { now, sel }: { now: Item | null; sel: { kind: string; day: string; time?: string; id?: string } } = $props();
  let tall = $state(innerHeight);
  const days = $derived(weekOf(today()).map(day => ({ day, items: dayItems(day), eat: eatingHours(day) }))), eat = $derived(eatingHours()), minute = $derived(minuteNow()), ats = $derived(days.flatMap(d => d.items.map(x => x.at)));
  // Blocks that move down for another one end later than their own time, and the fast of the evening still needs a place below them.
  const ends = (items: Item[]) => items.reduce((end, x) => Math.max(x.at, end) + 96, 0);
  const from = $derived(Math.floor(Math.min(...ats, eat ? eat.from - 60 : 1440, 1020) / 60)), to = $derived(Math.ceil(Math.max(Math.max(...ats, ...days.map(d => d.eat ? d.eat.to - 60 : 0), 1080) + 114, ...days.map(d => d.eat ? ends(d.items) + 36 : 0)) / 60)), hours = $derived(to - from);
  const hh = $derived(Math.max(54, Math.min(96, Math.floor((tall - 268) / hours)))), least = $derived(Math.min(1.5, Math.max(1.2, 86 / hh)));
  // Where each block goes, in hours from the top. One that would cover another moves down.
  function place(items: Item[]) {
    let end = 0;
    const list = items.map(x => { const top = Math.max(x.at / 60 - from, end), high = x.kind === 'workout' ? Math.max(least, 1.5) : least; end = top + high + 4 / hh; return { x, top: Math.round(top * hh), high: Math.round(high * hh) }; });
    return { list, end };
  }
  const px = (h: number) => Math.round(h * hh), short = (m: number) => clock(m).replace(':00', ''), isSel = (kind: string, day: string, id?: string) => sel.kind === kind && sel.day === day && (sel.kind === 'meal' ? sel.time === id : sel.kind !== 'extra' || sel.id === id);
  const firstOf = (x: Item) => x.kind === 'workout' && !x.done ? x.state === 'plan' ? data.training.solo?.workouts.find((w: any) => w.label === x.label)?.exercises[0]?.exercise_id : exercises()[0]?.id : '';
  const more = (x: Item, day: string) => {
    if (x.kind === 'workout') return x.state === 'rest' ? '' : x.done ? 'Done' : x.state === 'plan' ? '' : `${minutes()} min`;
    const plate = x.kind === 'meal' ? planned(day, x.id)?.plate : null;
    return [x.kind === 'extra' ? '' : x.name, x.log ? lower(logWords(x.log)) : x.kind === 'meal' ? x.out ? outWords(day, x.id).replace('counts as ', '') : kcalWords(plate, x.meal) : ''].filter(Boolean).join(', ');
  };
</script>

<svelte:window onresize={() => { tall = innerHeight; }} />

<section class="cal" style:--hh="{hh}px" aria-label="This week">
  <div class="cal-head"><span></span>{#each days as { day }, i (day)}{const n = $derived(ready() ? loggedCount(day) : 0)}{const all = $derived(ready() ? myTimes().length : 0)}{const lift = $derived(trainedOn().includes(day))}
    <button type="button" onclick={() => seeDay(day)} aria-pressed={day === viewed()} class={{ today: day === today() }}><span class="disc"><Rings parts={[all ? [n / all, 'var(--tang-line)'] : [+lift, 'var(--sky)']]} size={44} wide={4.5} /><b>{+day.slice(8)}</b></span><span><b>{day === today() ? 'Today' : DAY_NAMES[i]}</b><span class="sm">{!all ? lift ? 'Trained' : '' : day > today() ? plural(all, 'meal') : `${n} of ${all} logged`}{all && lift ? ', trained' : ''}</span></span></button>{/each}</div>
  <div class="cal-body" style:height="{hours * hh + 10}px">
    <div class="cal-hours" aria-hidden="true">{#each Array(hours) as _, i (i)}<span style:top="{i * hh}px">{i ? short((from + i) * 60) : ''}</span>{/each}</div>
    {#each days as { day, items, eat }, i (day)}{const placed = $derived(place(items))}{const until = $derived(ateEarly(day) ?? eat?.from ?? 0)}{const since = $derived(ateLate(day) ?? eat?.to ?? 0)}
      <div role="group" aria-label={DAY_NAMES[i]} class={['cal-day', { today: day === today(), past: day < today(), on: day === viewed() }]}>
        {#if eat}<button type="button" onclick={() => openFast(day)} aria-pressed={isSel('fast', day)} aria-label="Fasting until {clock(until)}" class="cal-fast top" style:height="{Math.max(24, px(until / 60 - from) - 5)}px"><span><Icon name="fast" />Until {short(until)}</span></button>
          <button type="button" onclick={() => openFast(day)} aria-pressed={isSel('fast', day)} aria-label="Fasting from {clock(since)}" class="cal-fast" style:top="{px(Math.min(hours - 0.5, Math.max(since / 60 - from, placed.end))) + 3}px" style:bottom="0"><span><Icon name="fast" />From {short(since)}</span></button>{/if}
        {#each placed.list as { x, top, high } (x.id)}{const first = $derived(firstOf(x))}
          <button type="button" onclick={() => openItem(x, day)} aria-pressed={isSel(x.kind, day, x.id)} style:top="{top}px" style:height="{high}px" class={['ev', x.kind, x.kind === 'workout' && x.state, { done: x.done, next: x === now }]}><b>{titleOf(x)}</b>
            <span class="ev-w"><span class="ev-at">{#if x.done}<Icon name={x.kind !== 'workout' && x.log?.skipped ? 'minus' : 'check'} heavy={3.2} />{/if}{x.kind === 'extra' ? 'Extra' : short(x.at)}</span><span class="ev-more">{more(x, day)}</span></span>
            {#if x.kind !== 'workout'}{#if x.log}<LogPic log={x.log} />{:else if x.kind === 'meal' && x.out}<OutPic />{:else if x.kind === 'meal' && x.meal}<Dish id={x.meal.id} />{/if}{:else if first}<Thumb id={first} />{/if}</button>{/each}
        {#if day === today() && minute >= from * 60 && minute <= to * 60}<span class="cal-now" style:top="{px(minute / 60 - from)}px"></span>{/if}</div>{/each}
  </div>
</section>
