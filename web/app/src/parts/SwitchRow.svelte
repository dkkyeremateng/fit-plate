<script lang="ts">
  let { name, about = '', on, toggle, disabled = false }: { name: string; about?: string; on: boolean; toggle: () => void; disabled?: boolean } = $props();
</script>

<button type="button" role="switch" aria-checked={on} {disabled} onclick={toggle} class="opt"><span class="grow"><span class="b">{name}</span>{#if about}<br /><span class="sm muted">{about}</span>{/if}</span><span class="switch"><i></i></span></button>
