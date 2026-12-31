<script lang="ts">
  // Rings inside each other: [how much of it is done, colour].
  let { parts, size, wide, track = 'var(--track)' }: { parts: [number, string][]; size: number; wide: number; track?: string } = $props();
  const middle = $derived(size / 2);
</script>

<svg class="rings" viewBox="0 0 {size} {size}" aria-hidden="true">
  {#each parts as [share, colour], i (i)}
    {const r = $derived(middle - wide / 2 - i * wide * 1.35)}
    <circle cx={middle} cy={middle} {r} fill="none" stroke={track} stroke-width={wide} />
    {#if share > 0}<circle cx={middle} cy={middle} {r} fill="none" stroke={colour} stroke-width={wide} stroke-linecap="round" pathLength="100" stroke-dasharray="{Math.min(1, share) * 100} 100" transform="rotate(-90 {middle} {middle})" />{/if}
  {/each}
</svg>
