<script lang="ts">
  import { cheer, cheered } from '../core/cheers.svelte';
  import Icon from '../parts/Icon.svelte';
  let { id }: { id: string } = $props();
</script>

{#if cheered(id)}<span class="cheered"><Icon name="heart" look="full" />Cheered</span>{:else}<button type="button" onclick={() => cheer(id)} class="chip on-berry"><Icon name="heart" />Cheer</button>{/if}
