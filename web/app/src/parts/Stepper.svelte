<script lang="ts">
  // A value with less and more next to it.
  let { label, value, step, less, more }: { label: string; value: string; step: (by: 1 | -1) => void; less: string; more: string } = $props();
</script>

<div class="step"><p class="sm">{label}</p><div class="step-ctl" role="group" aria-label={label}><button type="button" onclick={() => step(-1)} aria-label={less}>−</button><span class={['v fig tab', { long: value.length > 7 }]} aria-live="polite">{value}</span><button type="button" onclick={() => step(1)} aria-label={more}>+</button></div></div>
