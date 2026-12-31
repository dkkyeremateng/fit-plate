<script lang="ts">
  import Icon from './Icon.svelte';
  let { name, about = '', on, toggle }: { name: string; about?: string; on: boolean; toggle: () => void } = $props();
</script>

<button type="button" aria-pressed={on} onclick={toggle} class="opt"><span class="tick">{#if on}<Icon name="check" heavy={3.2} />{/if}</span><span class="grow"><span class="b">{name}</span>{#if about}<br /><span class="sm muted">{about}</span>{/if}</span></button>
