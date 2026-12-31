<script lang="ts">
  import { foodArt, wantArt } from '../core/food.svelte';
  let { id }: { id: string } = $props();
  $effect(wantArt);
</script>

<span class="food"><svg viewBox="8 8 64 64" aria-hidden="true">{@html foodArt(id)}</svg></span>
