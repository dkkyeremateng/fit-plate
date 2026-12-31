<script lang="ts">
  import { CHOICES, shop, shopFor } from '../core/market.svelte';
  import Choice from '../parts/Choice.svelte';
</script>

<Choice label="Which week" options={CHOICES} value={shopFor()} pick={shop} look="page" />
