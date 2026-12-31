<script lang="ts">
  // A small trend line with the latest point marked.
  let { values }: { values: number[] } = $props();
  const points = $derived.by(() => {
    const min = Math.min(...values), range = Math.max(...values) - min || 1;
    return values.map((v, i) => [3 + i / (values.length - 1) * 60, 23 - (v - min) / range * 18].map(n => +n.toFixed(1)));
  });
</script>

{#if values.length > 1}
  <svg width="70" height="28" viewBox="0 0 70 28" class="spark" aria-hidden="true"><path d="M{points.map(p => p.join(' ')).join('L')}" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" /><circle cx={points.at(-1)![0]} cy={points.at(-1)![1]} r="4.5" fill="var(--lime)" stroke="currentColor" stroke-width="2" /></svg>
{/if}
