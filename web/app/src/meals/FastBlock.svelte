<script lang="ts">
  import FastCard from './FastCard.svelte';
  import { openPage } from './food.svelte';
</script>

<FastCard /><button type="button" onclick={() => openPage('fasting')} class="btn quiet">Change my eating hours</button>
