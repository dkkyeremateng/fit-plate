<script lang="ts">
  let { name, about = '', on, pick }: { name: string; about?: string; on: boolean; pick: () => void } = $props();
</script>

<button type="button" role="radio" aria-checked={on} onclick={pick} class="opt top"><span class="radio"></span><span><span class="b">{name}</span>{#if about}<br /><span class="sm muted">{about}</span>{/if}</span></button>
