<script lang="ts">
  import { allLogs, canSeeTheirs, changing, dayName, doneAsking, eatingHours, extrasOn, inTheWeek, kitchenTimes, logged, mealDay, myTimes, planOf, planWeek, ready, seeWeek, shared, theWeek, timesOf, unasked, weekChoices, weeksAhead, weekShown, whose } from '../core/meals.svelte';
  import { BIG, isBig, shopFor, shopping } from '../core/market.svelte';
  import { openPartner } from '../core/partner.svelte';
  import { data, sub, today, weekOf } from '../core/store.svelte';
  import { library } from '../core/food.svelte';
  import { ask } from '../core/ui.svelte';
  import { wide } from '../core/wide.svelte';
  import { plural, shortName, upper } from '../core/words';
  import Ask from '../parts/Ask.svelte';
  import Choice from '../parts/Choice.svelte';
  import GoRow from '../parts/GoRow.svelte';
  import { openDiary } from '../sheets/Diary.svelte';
  import { openLog } from '../sheets/Log.svelte';
  import Board from './Board.svelte';
  import CookCard from './CookCard.svelte';
  import DayTotal from './DayTotal.svelte';
  import Detail from './Detail.svelte';
  import ExtraRow from './ExtraRow.svelte';
  import FastCard from './FastCard.svelte';
  import { openFood } from './food.svelte';
  import Library, { openLibrary } from './Library.svelte';
  import { answersToSee, openOwn } from './own.svelte';
  import MealRow from './MealRow.svelte';
  import { picked, type Picked } from './picked.svelte';
  import TheirWeek from './TheirWeek.svelte';
  const day = $derived(mealDay()), canLog = $derived(day <= today()), misfits = $derived(planOf(day)?.misfits || 0), theirs = $derived(canSeeTheirs() && whose.meals === 'partner'), partner = $derived(data.partner?.name);
  const next = $derived(myTimes().find(t => !logged(day, t.id)) || myTimes()[0]);
  const sel = $derived<Picked | null>(picked.now?.kind === 'library' || picked.now?.kind === 'meal' && picked.now.day === day || picked.now?.kind === 'extra' && extrasOn(day).some(l => l.id === (picked.now as { id: string }).id) ? picked.now : next ? { kind: 'meal', day, time: next.id } : null);
  // In the order they had them, or will.
  const rows = $derived.by(() => { const at = timesOf(day); return [...kitchenTimes().map(time => ({ id: time.id, time, log: null })), ...extrasOn(day).map(log => ({ id: log.id, time: null, log }))].sort((a, b) => at[a.id] - at[b.id]); });
  const both = $derived(shared() ? `, for you and ${partner} both` : ''), ahead = $derived(weeksAhead());
  // Other meals need other things than the ones that were bought.
  const shopToo = () => { const id = shopFor(); return isBig(id) && shopping()?.started ? ` You may need more things for your ${BIG[id].name} shop then.` : ''; };
  const copyWeek = () => ask(ahead > 1 ? { title: 'Copy the week before?', body: `${upper(theWeek())} gets the same meals as the one before it${both}.${shopToo()}`, yes: 'Copy it', no: 'Keep these', onYes: () => planWeek(weekOf(day)[0], 'copy', 'Copied from the week before') }
    : { title: 'Copy this week to next week?', body: `Next week gets the same meals as this week${both}.${shopToo()}`, yes: 'Copy this week', no: 'Keep next week', onYes: () => planWeek(weekOf(day)[0], 'copy', 'Next week is a copy of this week') });
  function planAgain() {
    ask({
      title: ahead > 1 ? 'Plan that week again?' : ahead ? 'Plan next week again?' : 'Plan a new week?', yes: 'Pick new meals', no: 'Keep these',
      body: `The app picks other meals for ${ahead ? `all of ${theWeek()}` : weekOf(today())[6] === today() ? 'today' : 'today and the rest of this week'}${shared() ? ` for you and ${partner}` : ''}. Meals you've logged stay as they are.${shopToo()}`,
      onYes: () => planWeek(weekOf(day)[0], 'again', 'New meals planned')
    });
  }
</script>

{#snippet asks()}
  {#if unasked()}<Ask title="Make the meals fit you" no={['Not now', doneAsking]} yes={['Start', () => openFood('steps')]}>Tell the app what you don't eat, any allergies, and when you have your meals. Until then these are standard portions, and a meal may have something you avoid.</Ask>{/if}
  {#if data.meals!.kitchen.ask === 'partner'}<Ask title="{partner} asked to share a kitchen" yes={['See what that means', openPartner]}>You would plan and cook from one set of meals.</Ask>{/if}
  {#if misfits && !theirs}<Ask title="{plural(misfits, 'meal')} {inTheWeek()} {misfits === 1 ? "doesn't" : "don't"} suit you" yes={[misfits === 1 ? 'Change it' : 'Change them', () => planWeek(weekOf(day)[0], 'fix', 'Meals changed')]}>The app can swap in others that do.</Ask>{/if}
{/snippet}
{#snippet week()}<div class="which-week"><Choice label="Which week" options={weekChoices()} value={weekShown()[0]} pick={seeWeek} look="page" /></div>{/snippet}
{#snippet who()}{#if canSeeTheirs()}<Choice label="Whose meals" options={[['me', 'Your meals'], ['partner', `${shortName(partner)}'s meals`]]} value={whose.meals} pick={v => { whose.meals = v; }} look="page" />{/if}{/snippet}
{#snippet chips()}
  {#if canLog}<button type="button" onclick={() => openLog(day, null)} class="chip">Log something else</button>{/if}
  {#if allLogs().length}<button type="button" onclick={openDiary} class="chip">Meals you logged</button>{/if}
  <button type="button" onclick={planAgain} disabled={changing.busy} class="chip">{ahead ? 'Pick other meals' : 'Plan a new week'}</button>
  {#if ahead}<button type="button" onclick={copyWeek} disabled={changing.busy} class="chip">{ahead > 1 ? 'Copy the week before' : 'Copy this week'}</button>{/if}
  <button type="button" onclick={() => openOwn()} aria-label={answersToSee() ? 'Your own meals and foods, with an answer' : null} class="chip">Your own meals and foods{#if answersToSee()}<span class="dot in"></span>{/if}</button>{/snippet}

{#if !ready()}<div class="page-in"><div class="empty"><p>{sub.online ? 'Getting your meals.' : 'Go online once to get your meals. After that, they are here without a connection.'}</p></div></div>
{:else if theirs}<div class="zone tang">{@render week()}{@render who()}</div><div class="page-in">{@render asks()}<TheirWeek /></div>
{:else if wide.current}
  <div class="stack">{@render asks()}</div>
  <div class="meals-view">
    <div class="mv-main"><div class="mv-top">{@render week()}{@render who()}<div class="chips">{@render chips()}</div></div>
      <Board wide {sel} />
      {#if extrasOn(day).length}<ul class="mrows">{#each rows as { id, log } (id)}{#if log}<ExtraRow {day} {log} />{/if}{/each}</ul>{/if}
      <div class="mv-under"><DayTotal {day} /><div class="stack"><CookCard {day} />{#if eatingHours()}<FastCard />{/if}</div></div></div>
    <aside class="side-panel" aria-label="Details">{#if sel}<div class="panel-card" data-tone="tang">{#key JSON.stringify(sel)}{#if sel.kind === 'library'}<Detail id={sel.id} />{:else if sel.kind === 'meal'}<Detail day={sel.day} time={sel.time} />{:else if sel.kind === 'extra'}<Detail day={sel.day} extra={sel.id} />{/if}{/key}</div>{/if}</aside>
  </div>
  <Library />
{:else}
  <div class="zone tang">{@render week()}<Board /></div>
  <div class="page-in">{@render who()}{@render asks()}
    <section class="day-meals"><h2>{dayName(day)}</h2>
      <ul class="mrows">{#each rows as { id, time, log } (id)}{#if log}<ExtraRow {day} {log} />{:else}<MealRow {day} time={time!} />{/if}{/each}</ul></section>
    <DayTotal {day} />
    <section class="day-meals"><div class="chips">{@render chips()}</div></section>
    <CookCard {day} />
    {#if eatingHours()}<FastCard />{/if}
    <section class="slab"><GoRow name="All {library()!.meals.length} meals" about="Find one by its name, or by a food in it" icon="meals" colour="var(--tang)" go={openLibrary} /></section>
  </div>
{/if}
{#if ready()}<p class="sm muted food-from">Food values come from the FAO/INFOODS Food Composition Table for Western Africa (2019) and published studies. They are a guide.</p>{/if}
