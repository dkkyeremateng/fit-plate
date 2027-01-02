<script lang="ts">
  // The food settings: a list with your answers so far, or step by step the first time.
  import type { Component } from 'svelte';
  import { rhythmName } from '../core/cooking.svelte';
  import { avoidOf } from '../core/food.svelte';
  import { SHOPS, shopsFor } from '../core/market.svelte';
  import { changing, clockWords, myTimes, numbers, planNames, settings } from '../core/meals.svelte';
  import { usualWords } from '../core/out.svelte';
  import { data } from '../core/store.svelte';
  import { listWords, lower, upper } from '../core/words';
  import GoRow from '../parts/GoRow.svelte';
  import Icon from '../parts/Icon.svelte';
  import type { IconName } from '../parts/icons';
  import Calories from './Calories.svelte';
  import Eating from './Eating.svelte';
  import Fasting from './Fasting.svelte';
  import { fastOf, food, goStep, nextStep, openPage, PAGES, steps, type Section } from './food.svelte';
  import Health from './Health.svelte';
  import Times from './Times.svelte';
  const at = $derived(food.now?.step ?? -1), all = $derived(steps()), s = $derived(settings());
  const PARTS: Partial<Record<Section, Component>> = { health: Health, calories: Calories, times: Times, eating: Eating, fasting: Fasting };
  const without = $derived(s.avoid.length > 2 ? `${s.avoid.length} foods` : listWords(s.avoid.map(id => lower(avoidOf(id)?.name || id))));
  const fast = $derived(s.fast_hours ? fastOf(s.fast_hours) : null);
  // The health answer stays off this list, because someone may be looking along.
  const rows = $derived<[Section, IconName, string, string][]>([
    ['health', 'heart', 'var(--berry-soft)', s.health_condition === null ? 'Not answered yet' : 'Answered'],
    ['calories', 'trend', 'var(--lime)', !s.kcal_target ? 'No target, so standard portions' : numbers() || s.health_condition ? `${s.kcal_target} kcal a day` : 'Your target is hidden'],
    ['times', 'clock', 'var(--sky)', upper(listWords(myTimes().map(t => t.id.startsWith('own_') ? t.name : lower(t.name))))],
    ['home', 'pot', 'var(--tang)', `Cook ${lower(rhythmName())}${data.market ? `, shop ${lower(SHOPS.find(x => x[0] === shopsFor())?.[1] || '')}` : ''}`],
    ['eating', 'meals', 'var(--tang-soft)', `${upper(planNames())}${without ? `, without ${without}` : ''}`],
    ['out', 'out', 'var(--lime)', usualWords()],
    ['fasting', 'fast', 'var(--sky)', fast ? `${s.fast_hours} hours, eating ${clockWords(s.eating_from!)} to ${clockWords(s.eating_from! + fast.eating_hours * 60)}` : 'Off']
  ]);
</script>

{#if food.now}
  {#if at < 0}<section class="slab"><div class="go-rows">{#each rows as [id, icon, colour, about] (id)}<GoRow name={PAGES[id]} {about} {icon} {colour} go={() => openPage(id)} />{/each}</div></section>
  {:else}<p class="muted">Step {at + 1} of {all.length}. You can change every answer later.</p>
    {#each all[Math.min(at, all.length - 1)][0] as part (part)}{const Part = $derived(PARTS[part]!)}<section id="food-{part}" class="slab"><Part /></section>{/each}{/if}
  <p class="sm muted">For healthy adults. This is general guidance, not medical advice. Your partner never sees your calories, body details, health answer or fasting.</p>
  {#if at >= 0}<div class="setup-foot">{#if at}<button type="button" onclick={() => goStep(at - 1)} aria-label="Back" class="ring-btn"><Icon name="left" /></button>{/if}<button type="button" onclick={nextStep} disabled={changing.busy} class="btn big">{at === all.length - 1 ? 'Finish' : 'Continue'}</button></div>{/if}
{/if}
