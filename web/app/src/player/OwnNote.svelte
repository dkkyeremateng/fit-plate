<script lang="ts">
  import { noteOf } from '../core/notes.svelte';
  let { id }: { id: string } = $props();
</script>

{#if noteOf(id)}<p class="note info own-note"><b>Your note:</b> {noteOf(id)}</p>{/if}
