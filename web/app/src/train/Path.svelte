<script lang="ts">
  // The workout as a road: every step from the warm-up to the end.
  import { data, today } from '../core/store.svelte';
  import { specLabel } from '../core/labels';
  import { coolMinutes, moves, stretches, warmMinutes } from '../core/pace.svelte';
  import { exercises, nameOf, pairOf, targetOf, versions } from '../core/session.svelte';
  import { watchExercise } from '../core/watch.svelte';
  import { plural } from '../core/words';
  import Thumb from '../figures/Thumb.svelte';
  import Icon from '../parts/Icon.svelte';
  import { goal, liftsNow, trainedOn } from './week.svelte';
  interface Stop { id: string; pic?: string; name: string; sub: string; n?: number; up?: boolean; tied?: boolean; look?: string; also?: string }
  const last = $derived.by(() => { const n = liftsNow() + 1; if (trainedOn().includes(today())) return `Two in one day count as one, so still ${n - 1} of ${goal()} this week`; return n >= goal() ? `That makes your ${plural(goal(), 'workout')} this week` : `Workout ${n} of ${goal()} this week`; });
  const stops = $derived<Stop[]>([
    ...(data.me!.warm_up ? [{ id: 'warm', look: 'ease', pic: 'march', name: 'Warm-up', sub: `${plural(moves().length, 'easy move')}, ${warmMinutes()} min` }] : []),
    ...exercises().map((ex, i) => { const { target } = targetOf(ex, data.me!.id), kg = target.sets[0].weight_kg; return { id: ex.id, pic: ex.id, n: i + 1, name: ex.name, sub: `${specLabel(ex)}${ex.is_bodyweight ? '' : `, ${kg} kg`}`, also: versions(ex).map(v => `${nameOf(v.p)}: ${v.own.name}`).join('. '), up: !!target.increase, tied: pairOf(ex)?.[0].id === ex.id }; }),
    ...(data.me!.cool_down && stretches().length ? [{ id: 'cool', look: 'ease', pic: 'quad_stretch', name: 'Cool-down', sub: `${plural(stretches().length, 'stretch', 'stretches')}, ${coolMinutes()} min` }] : []),
    { id: 'end', look: 'end', name: 'Done', sub: last }
  ]);
</script>

{#snippet inside(s: Stop)}<span class="stop-pic">{#if s.pic}<Thumb id={s.pic} look={s.look === 'ease' ? 'lime' : ''} />{:else}<span class="thumb goal"><Icon name="flag" /></span>{/if}{#if s.n}<i>{s.n}</i>{/if}</span><span class="stop-w"><b>{s.name}</b><span class="sm">{s.sub}</span>{#if s.also}<span class="sm">{s.also}</span>{/if}{#if s.up}<span class="up">Up from last time</span>{/if}</span>{/snippet}

<ol class="path">
  {#each stops as s, i (s.id)}
    {const left = $derived(i % 2 === 0)}
    <li class={[`stop ${left ? 'l' : 'r'} ${s.look || ''}`, { tied: s.tied }]}>
      {#if i < stops.length - 1}<svg class="road" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true"><path d={left ? 'M0 0C0 72 100 28 100 100' : 'M100 0C100 72 0 28 0 100'} vector-effect="non-scaling-stroke" /></svg>{#if s.tied}<span class="tie">Back to back</span>{/if}{/if}
      {#if s.n}<button type="button" onclick={() => watchExercise(s.id)} aria-label="{s.name}, {s.sub}. {s.also ? `${s.also}. ` : ''}Watch how" class="stop-b">{@render inside(s)}</button>{:else}<div class="stop-b">{@render inside(s)}</div>{/if}
    </li>
  {/each}
</ol>
