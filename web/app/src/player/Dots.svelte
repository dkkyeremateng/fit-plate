<script lang="ts">
  import { openSheet } from '../core/ui.svelte';
  import type { Exercise } from '../core/types';
  import { more } from './more.svelte';
  let { ex }: { ex: Exercise } = $props();
  function open() { more.id = ex.id; openSheet('more', { title: ex.name, pop: true }); }
</script>

<button type="button" onclick={open} aria-label="Options for {ex.name}" class="round"><svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5.5" cy="12" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="18.5" cy="12" r="2" /></svg></button>
