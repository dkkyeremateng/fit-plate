<script lang="ts">
  import Icon from '../parts/Icon.svelte';
  let { label, value, step, what }: { label: string; value: number; step: (dir: number) => void; what: string } = $props();
</script>

<div class="p-num"><span class={['v', { long: `${value}`.length > 4 }]}>{value}</span>
  <div class="p-ctl"><button type="button" onclick={() => step(-1)} aria-label="Less {what}"><Icon name="minus" /></button><span>{label}</span><button type="button" onclick={() => step(1)} aria-label="More {what}"><Icon name="plus" /></button></div></div>
