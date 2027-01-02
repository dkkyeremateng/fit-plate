<script lang="ts">
  // Something that is needed now and then, as one row that opens. `now`: what it says while it is closed.
  import type { Snippet } from 'svelte';
  import Icon from './Icon.svelte';
  let { title, now = '', open = $bindable(false), children }: { title: string; now?: string; open?: boolean; children: Snippet } = $props();
</script>

<details bind:open class="fold"><summary><span class="grow"><span class="b">{title}</span>{#if now}<br /><span class="sm muted">{now}</span>{/if}</span><Icon name="down" look="end" /></summary><div class="fold-in">{@render children()}</div></details>
