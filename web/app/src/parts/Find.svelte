<script lang="ts">
  // Typing in a box narrows the list under it.
  let { label, value = $bindable(''), none }: { label: string; value: string; none: boolean } = $props();
</script>

<input type="search" bind:value aria-label={label} placeholder={label} class="input find" /><p class="muted find-none" role="status">{none ? 'Nothing matches that. Try one word, like a food.' : ''}</p>
