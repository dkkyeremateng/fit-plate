<script lang="ts">
  // The two filled signs: play and pause.
  let { paused = true }: { paused?: boolean } = $props();
</script>

<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">{#if paused}<path d="M7 4.500v15l13-7.500z" />{:else}<path d="M7 4.500h1.500A1.500 1.500 0 0 1 10 6v12a1.500 1.500 0 0 1-1.500 1.500H7A1.500 1.500 0 0 1 5.500 18V6A1.500 1.500 0 0 1 7 4.500zM15.500 4.500H17A1.500 1.500 0 0 1 18.500 6v12a1.500 1.500 0 0 1-1.500 1.500h-1.500A1.500 1.500 0 0 1 14 18V6a1.500 1.500 0 0 1 1.500-1.500z" />{/if}</svg>
