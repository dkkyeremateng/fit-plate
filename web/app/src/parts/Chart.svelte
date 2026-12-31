<script lang="ts">
  // A line chart. Touch, point at or use the arrow keys to read a day.
  import { shortDay } from '../core/progress.svelte';
  import { dayWords } from '../core/store.svelte';
  // days: oldest first, at least one. The line follows `average`. Dots show `value` where it differs.
  let { days, label, unit }: { days: { day: string; value: number; average: number }[]; label: string; unit: string } = $props();

  const W = 340, H = 180, LEFT = 34, RIGHT = 10, TOP = 12, BOTTOM = 26;
  const n1 = (v: number) => +v.toFixed(1), at = (day: string) => Date.parse(day) / 864e5;
  const small = (day: string) => dayWords(day, { day: 'numeric', month: 'short' });
  const two = $derived(days.some(d => Math.abs(d.value - d.average) > 0.06));
  const map = $derived.by(() => {
    // Three or four lines across, on round numbers
    const values = days.flatMap(d => [d.value, d.average]), low = Math.min(...values) - 0.2, high = Math.max(...values) + 0.2;
    const step = [0.5, 1, 2, 5, 10, 20, 50].find(s => (high - low) / s <= 3) || 100, min = Math.floor(low / step) * step, max = Math.ceil(high / step) * step;
    const first = at(days[0].day), span = at(days.at(-1)!.day) - first;
    const x = (day: string) => n1(span ? LEFT + (at(day) - first) / span * (W - LEFT - RIGHT) : (LEFT + W - RIGHT) / 2), y = (v: number) => n1(TOP + (max - v) / (max - min) * (H - TOP - BOTTOM));
    return { y, span, ticks: Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step), points: days.map(d => ({ x: x(d.day), y: y(d.average), low: y(d.value), day: d.day, value: n1(d.value), average: n1(d.average) })) };
  });
  const last = $derived(map.points.at(-1)!);
  const ends = $derived<[typeof last, 'start' | 'middle' | 'end'][]>(map.span ? [[map.points[0], 'start'], [last, 'end']] : [[last, 'middle']]);

  let reading = $state(-1), width = $state(0), tipWidth = $state(0);
  const point = $derived(map.points[reading]);
  function near(event: PointerEvent) {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect(), x = (event.clientX - box.left) / box.width * W, gaps = map.points.map(p => Math.abs(p.x - x));
    reading = gaps.indexOf(Math.min(...gaps));
  }
  function keys(event: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    reading = reading < 0 ? days.length - 1 : Math.max(0, Math.min(days.length - 1, reading + step));
  }
  const away = (event: PointerEvent) => { if (document.activeElement !== event.currentTarget) reading = -1; };
</script>

<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div class="chart" tabindex="0" role="group" aria-label="{label} chart. Use the arrow keys to read each day" bind:clientWidth={width} style:--k={width ? W / width : 1}
  onpointermove={near} onpointerdown={near} onpointerleave={away} onkeydown={keys} onblur={() => { reading = -1; }}>
  <svg viewBox="0 0 {W} {H}" role="img" aria-label="{label}: from {map.points[0].value} to {last.value} {unit}">
    {#each map.ticks as t (t)}<line x1={LEFT} y1={map.y(t)} x2={W - RIGHT} y2={map.y(t)} class="c-grid" /><text x={LEFT - 7} y={map.y(t) + 4} text-anchor="end">{+t.toFixed(2)}</text>{/each}
    {#if two}{#each map.points as p (p.day)}<circle cx={p.x} cy={p.low} r="3" class="c-dot" />{/each}{/if}
    <path d="M{map.points.map(p => `${p.x} ${p.y}`).join('L')}" class="c-line" />
    <circle cx={last.x} cy={last.y} r="6.5" class="c-end" />
    {#if point}<path d="M{point.x} {TOP}V{H - BOTTOM}" class="c-cross" /><circle cx={point.x} cy={point.y} r="5.5" class="c-end" />{/if}
    {#each ends as [p, anchor] (anchor)}<text x={p.x} y={H - 6} text-anchor={anchor}>{small(p.day)}</text>{/each}
  </svg>
  {#if point}<div class="tip" role="status" bind:offsetWidth={tipWidth} style:left="{Math.max(tipWidth / 2, Math.min(width - tipWidth / 2, point.x / W * width))}px"><b>{point.value} {unit}</b><br />{two ? `Average ${point.average}, ` : ''}{shortDay(point.day)}</div>{/if}
</div>
