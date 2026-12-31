<script lang="ts">
  import FastCard from './FastCard.svelte';
  import { openFood } from './food.svelte';
</script>

<FastCard /><button type="button" onclick={() => openFood('fasting')} class="btn quiet">Change my eating hours</button>
