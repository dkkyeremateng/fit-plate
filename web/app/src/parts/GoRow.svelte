<script lang="ts">
  // A row that opens something else.
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  import type { IconName } from './icons';
  let { name, about = '', icon, colour = 'var(--sky)', go, pic }: { name: string; about?: string; icon?: IconName; colour?: string; go: () => void; pic?: Snippet } = $props();
</script>

<button type="button" onclick={go} class="go-row" style:--c={colour}><span class="go-pic">{#if pic}{@render pic()}{:else if icon}<Icon name={icon} />{/if}</span><span class="grow"><span class="b">{name}</span>{#if about}<br /><span class="sm muted">{about}</span>{/if}</span><Icon name="right" look="end" /></button>
