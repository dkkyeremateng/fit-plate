<script lang="ts">
  import { allLogs, canSeeTheirs, changing, dayName, doneAsking, eatingHours, extrasOn, kitchenTimes, logged, mealDay, myTimes, nextWeek, planNames, planOf, planWeek, ready, seeWeek, shared, target, unasked, whose } from '../core/meals.svelte';
  import { cooking, lowerDay, rhythmName } from '../core/cooking.svelte';
  import { openPartner } from '../core/partner.svelte';
  import { data, sub, today, weekOf } from '../core/store.svelte';
  import { ask } from '../core/ui.svelte';
  import { wide } from '../core/wide.svelte';
  import { plural, shortName, upper } from '../core/words';
  import Ask from '../parts/Ask.svelte';
  import Choice from '../parts/Choice.svelte';
  import GoRow from '../parts/GoRow.svelte';
  import { openCooking } from '../sheets/Cooking.svelte';
  import { openDiary } from '../sheets/Diary.svelte';
  import { openLog } from '../sheets/Log.svelte';
  import Board from './Board.svelte';
  import CookCard from './CookCard.svelte';
  import DayTotal from './DayTotal.svelte';
  import Detail from './Detail.svelte';
  import Extras from './Extras.svelte';
  import FastCard from './FastCard.svelte';
  import { openFood } from './food.svelte';
  import Library from './Library.svelte';
  import { answersToSee, openOwn } from './own.svelte';
  import MealRow from './MealRow.svelte';
  import { picked, type Picked } from './picked.svelte';
  import TheirWeek from './TheirWeek.svelte';
  const day = $derived(mealDay()), canLog = $derived(day <= today()), misfits = $derived(planOf(day)?.misfits || 0), theirs = $derived(canSeeTheirs() && whose.meals === 'partner'), partner = $derived(data.partner?.name);
  const next = $derived(myTimes().find(t => !logged(day, t.id)) || myTimes()[0]);
  const sel = $derived<Picked | null>(picked.now?.kind === 'library' || picked.now?.kind === 'meal' && picked.now.day === day ? picked.now : next ? { kind: 'meal', day, time: next.id } : null);
  const copyWeek = () => ask({ title: 'Copy this week to next week?', body: `Next week gets the same meals as this week${shared() ? `, for you and ${partner} both` : ''}.`, yes: 'Copy this week', no: 'Keep next week', onYes: () => planWeek(weekOf(day)[0], 'copy', 'Next week is a copy of this week') });
  function planAgain() {
    ask({
      title: nextWeek() ? 'Plan next week again?' : 'Plan a new week?', yes: 'Pick new meals', no: 'Keep these',
      body: `The app picks other meals for ${nextWeek() ? 'all of next week' : weekOf(today())[6] === today() ? 'today' : 'today and the rest of this week'}${shared() ? ` for you and ${partner}` : ''}. Meals you've logged stay as they are.`,
      onYes: () => planWeek(weekOf(day)[0], 'again', 'New meals planned')
    });
  }
</script>

{#snippet asks()}
  {#if unasked()}<Ask title="Make the meals fit you" no={['Not now', doneAsking]} yes={['Start', () => openFood('steps')]}>Tell the app what you don't eat, any allergies, and when you have your meals. Until then these are standard portions, and a meal may have something you avoid.</Ask>{/if}
  {#if data.meals!.kitchen.ask === 'partner'}<Ask title="{partner} asked to share a kitchen" yes={['See what that means', openPartner]}>You would plan and cook from one set of meals.</Ask>{/if}
  {#if misfits && !theirs}<Ask title="{plural(misfits, 'meal')} {nextWeek() ? 'next' : 'this'} week {misfits === 1 ? "doesn't" : "don't"} suit you" yes={[misfits === 1 ? 'Change it' : 'Change them', () => planWeek(weekOf(day)[0], 'fix', 'Meals changed')]}>The app can swap in others that do.</Ask>{/if}
{/snippet}
{#snippet week()}<div class="which-week"><Choice label="Which week" options={[[false, 'This week'], [true, 'Next week']]} value={nextWeek()} pick={seeWeek} look="page" /></div>{/snippet}
{#snippet who()}{#if canSeeTheirs()}<Choice label="Whose meals" options={[['me', 'Your meals'], ['partner', `${shortName(partner)}'s meals`]]} value={whose.meals} pick={v => { whose.meals = v; }} look="page" />{/if}{/snippet}
{#snippet chips()}
  {#if canLog}<button type="button" onclick={() => openLog(day, null)} class="chip">Log something else</button>{/if}
  {#if allLogs().length}<button type="button" onclick={openDiary} class="chip">Meals you logged</button>{/if}
  <button type="button" onclick={planAgain} disabled={changing.busy} class="chip">{nextWeek() ? 'Pick other meals' : 'Plan a new week'}</button>
  {#if nextWeek()}<button type="button" onclick={copyWeek} disabled={changing.busy} class="chip">Copy this week</button>{/if}
  <button type="button" onclick={() => openOwn()} aria-label={answersToSee() ? 'Your own meals and foods, with an answer' : null} class="chip">Your own meals and foods{#if answersToSee()}<span class="dot in"></span>{/if}</button>{/snippet}
{#snippet plan()}<div class="go-rows"><GoRow name="How often you cook" about="{rhythmName()}{cooking().next ? `. Next: ${lowerDay(cooking().next!)}` : ''}" icon="pot" colour="var(--tang)" go={openCooking} /><GoRow name="Your food settings" about="{upper(planNames())} plan{target() ? `, ${target()} kcal a day` : ''}. Meal times, calories, foods to avoid and fasting" icon="meals" colour="var(--tang)" go={() => openFood()} /></div>{/snippet}

{#if !ready()}<div class="page-in"><div class="empty"><p>{sub.online ? 'Getting your meals.' : 'Go online once to get your meals. After that, they are here without a connection.'}</p></div></div>
{:else if theirs}<div class="zone tang">{@render week()}{@render who()}</div><div class="page-in">{@render asks()}<TheirWeek /></div>
{:else if wide.current}
  <div class="stack">{@render asks()}</div>
  <div class="meals-view">
    <div class="mv-main"><div class="mv-top">{@render week()}{@render who()}<div class="chips">{@render chips()}</div></div>
      <Board wide {sel} />
      {#if extrasOn(day).length}<ul class="mrows"><Extras {day} /></ul>{/if}
      <div class="mv-under"><DayTotal {day} /><div class="stack"><CookCard {day} />{@render plan()}{#if eatingHours()}<FastCard />{/if}</div></div></div>
    <aside class="side-panel" aria-label="Details">{#if sel}<div class="panel-card" data-tone="tang">{#key JSON.stringify(sel)}{#if sel.kind === 'library'}<Detail id={sel.id} />{:else if sel.kind === 'meal'}<Detail day={sel.day} time={sel.time} />{/if}{/key}</div>{/if}</aside>
  </div>
  <Library />
{:else}
  <div class="zone tang">{@render week()}<Board /></div>
  <div class="page-in">{@render who()}{@render asks()}
    <section class="day-meals"><h2>{dayName(day)}</h2>
      <ul class="mrows">{#each kitchenTimes() as time (time.id)}<MealRow {day} {time} />{/each}<Extras {day} /></ul>
      <div class="chips">{@render chips()}</div></section>
    <CookCard {day} />
    <DayTotal {day} />
    {@render plan()}
    {#if eatingHours()}<FastCard />{/if}
  </div>
  <Library />
{/if}
{#if ready()}<p class="sm muted food-from">Food values come from the FAO/INFOODS Food Composition Table for Western Africa (2019) and published studies. They are a guide.</p>{/if}
