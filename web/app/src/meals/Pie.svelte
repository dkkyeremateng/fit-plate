<script lang="ts">
  // Which part of the plate: half of it, or one of the quarters.
  let { from, share, colour }: { from: number; share: number; colour: string } = $props();
</script>

<svg class="pie" width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="15.5" fill="#fff" stroke="#12372A" stroke-width="1.8" /><circle cx="17" cy="17" r="6.5" fill="none" stroke={colour} stroke-width="13" pathLength="4" stroke-dasharray="{share} 4" transform="rotate({from * 90 - 90} 17 17)" /></svg>
