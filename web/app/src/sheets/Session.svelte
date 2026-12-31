<script lang="ts">
  import { led } from '../core/follow.svelte';
  import { underWay } from '../core/session.svelte';
  import SessionList from '../player/SessionList.svelte';
  import StepList from '../player/StepList.svelte';
</script>

{#if led.warm}<StepList />{:else if underWay()}<SessionList />{/if}
