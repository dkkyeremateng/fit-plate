<script lang="ts">
  // Calories and protein from the meals you logged, a bar for each of the last seven days. Today is still going, so it stays out of the average.
  import { loggedCount, logsOn, myTimes, numbers, platesOn, target, total } from '../core/meals.svelte';
  import { addDays, dayWords, today, weekOf } from '../core/store.svelte';
  import type { MealLog } from '../core/types';
  import { plural } from '../core/words';
  const days = $derived([6, 5, 4, 3, 2, 1, 0].map(n => addDays(today(), -n)).map(day => ({ day, logs: logsOn(day) }))), logs = $derived(days.flatMap(d => d.logs)), blank = $derived(logs.filter(l => l.kcal === null || l.protein_g === null).length);
  const plans = $derived(weekOf(today()).map(day => total(platesOn(day), 'protein_g')).filter(Boolean)), protein = $derived(plans.length ? Math.round(plans.reduce((a, b) => a + b) / plans.length) : 0);
  function chart(key: 'kcal' | 'protein_g', aim: number) {
    const rows = days.map(({ day, logs }) => { const known = logs.filter((l: MealLog) => l[key] !== null); return { day, now: day === today(), value: known.some(l => !l.skipped) || known.length && loggedCount(day) === myTimes().length ? Math.round(total(known, key)) : null }; });
    const past = rows.filter(r => !r.now && r.value !== null), high = Math.max(1, aim, ...rows.map(r => r.value || 0)) * 1.06, up = (n: number) => n / high * 100;
    return { rows: rows.map(r => ({ ...r, up: up(r.value || 0) })), at: up(aim), mean: past.length ? Math.round(past.reduce((sum, r) => sum + r.value!, 0) / past.length) : null };
  }
</script>

{#snippet bars(name: string, key: 'kcal' | 'protein_g', unit: string, aim: number, words: string)}{const c = $derived(chart(key, aim))}
  <div class={['fw', { protein: key === 'protein_g' }]}><div class="split base"><h3>{name}</h3>{#if c.mean !== null}<p class="sm"><b>{c.mean} {unit}</b> a day on average</p>{/if}</div>
    <div class="fw-days">{#if aim}<span class="fw-aim" style="--at:{c.at}"></span>{/if}{#each c.rows as r (r.day)}
      <div role="img" aria-label="{r.now ? 'Today so far' : dayWords(r.day, { weekday: 'long' })}: {r.value === null ? 'nothing logged' : `${r.value} ${unit}`}" class={{ today: r.now }}><span class="col"><i class={{ none: r.value === null }} style:height={r.value === null ? undefined : `${r.up}%`}></i></span><b class="tab">{r.value ?? '–'}</b><span class="sm">{r.now ? 'Today' : dayWords(r.day, { weekday: 'short' })}</span></div>{/each}</div>
    {#if aim}<p class="sm muted fw-key">{words}</p>{/if}</div>{/snippet}

{#if numbers()}<section class="slab weight food-week"><div><h2>Food, last 7 days</h2><p class="sm muted">From the meals you logged. Only you see this.</p></div>
  {#if !logs.length}<p class="muted">Log a meal and it shows here.</p>
  {:else}{@render bars('Calories', 'kcal', 'kcal', target() || 0, `Your target, ${target()} kcal`)}{@render bars('Protein', 'protein_g', 'g', protein, `Your planned meals, about ${protein} g a day`)}
    {#if blank}<p class="sm muted">{plural(blank, 'meal')} you typed in {blank === 1 ? "isn't" : "aren't"} fully counted, because we don't know what was in {blank === 1 ? 'it' : 'them'}.</p>{/if}{/if}</section>{/if}
