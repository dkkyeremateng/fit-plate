<script lang="ts">
  import { notes } from '../core/account.svelte';
</script>

<section class="slab">{#each notes() as [title, words] (title)}<div><h3>{title}</h3><p class="muted" style="margin-top:4px">{words}</p></div>{/each}</section>
