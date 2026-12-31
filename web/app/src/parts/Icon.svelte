<script lang="ts">
  import { ICONS, type IconName } from './icons';
  let { name, look = '', heavy = 0 }: { name: IconName; look?: string; heavy?: number } = $props();
</script>

<svg class="ico {look}" viewBox="0 0 24 24" aria-hidden="true" style:stroke-width={heavy || undefined}><path d={ICONS[name]} /></svg>
