<script lang="ts">
  import { GEAR_ART } from '../figures/art';
  let { id }: { id: string } = $props();
</script>

<svg viewBox="0 0 80 80" class="gear" aria-hidden="true"><rect width="80" height="80" rx="20" fill="#E2EDDF" />{@html GEAR_ART[id] || GEAR_ART.none}</svg>
