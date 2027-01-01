<script lang="ts">
  import { adviceToday } from '../core/advice.svelte';
  import { eatingHours, extrasOn, lowWeight, ready } from '../core/meals.svelte';
  import { today } from '../core/store.svelte';
  import { wide } from '../core/wide.svelte';
  import CookCard from '../meals/CookCard.svelte';
  import Detail from '../meals/Detail.svelte';
  import FastBlock from '../meals/FastBlock.svelte';
  import FastCard from '../meals/FastCard.svelte';
  import { picked, toneOf, type Picked } from '../meals/picked.svelte';
  import PartnerLine from '../us/PartnerLine.svelte';
  import Ask from './Ask.svelte';
  import AnyTime from './AnyTime.svelte';
  import Calendar from './Calendar.svelte';
  import { dayItems, seeDay, upNow, viewed } from './day.svelte';
  import DayDone from './DayDone.svelte';
  import Eaten from './Eaten.svelte';
  import Line from './Line.svelte';
  import MealOffer from './MealOffer.svelte';
  import Strip from './Strip.svelte';
  import Suits from './Suits.svelte';
  import WorkoutBlock from './WorkoutBlock.svelte';
  const day = $derived(viewed()), here = $derived(day === today()), items = $derived(dayItems(day)), up = $derived(here ? upNow(items) : null), next = $derived(up?.x || null), advice = $derived(up?.card === 'suits' ? adviceToday() : null), low = $derived(ready() && !!eatingHours() && lowWeight());
  // On a computer: what was tapped, else what is on now, else the first thing of that day.
  const sel = $derived.by((): Exclude<Picked, { kind: 'library' }> => {
    const now = picked.now;
    if (now && now.kind !== 'library' && now.day === day && (now.kind !== 'extra' || extrasOn(day).some(l => l.id === now.id))) return now;
    const x = next || items.find(x => !x.done && x.kind !== 'extra') || items.find(x => x.kind !== 'extra');
    return x?.kind === 'meal' ? { kind: 'meal', day, time: x.id } : { kind: 'workout', day };
  });
</script>

{#if wide.current}
  <div class="week-view"><Calendar now={next} {sel} />
    <aside class="side-panel" aria-label="Details"><MealOffer />{#if up?.card === 'when'}<Ask />{:else if advice}<Suits {advice} />{/if}
      <section class="panel-card" data-tone={toneOf(sel.kind)}>{#key JSON.stringify(sel)}{#if sel.kind === 'meal'}<Detail day={sel.day} time={sel.time} />{:else if sel.kind === 'extra'}<Detail day={sel.day} extra={sel.id} />{:else if sel.kind === 'fast' && eatingHours()}<FastBlock />{:else}<WorkoutBlock />{/if}{/key}</section>
      <CookCard {day} /><Eaten /><AnyTime /><PartnerLine /></aside></div>
{:else}
  <div class="zone forest"><Strip /></div>
  <div class="day-view">
    <div class="day-line">{#if here}<MealOffer />{/if}{#if here && low}<FastCard />{/if}{#if here && !up && ready()}<DayDone {items} />{/if}
      {#key day}<Line {day} {up} />{/key}
      {#if !here}<button type="button" onclick={() => seeDay(today())} class="btn quiet">Back to today</button>{/if}</div>
    <div class="day-side">{#if here}<Eaten />{/if}<CookCard {day} />{#if here}<AnyTime />{/if}<PartnerLine /></div>
  </div>
{/if}
