<script lang="ts">
  // A question on the page: what it is about, and two answers.
  import type { Snippet } from 'svelte';
  let { title = '', top, children, no, yes }: { title?: string; top?: Snippet; children: Snippet; no?: [string, () => void]; yes: [string, () => void] } = $props();
</script>

<section class="ask">
  {#if top}<div class="ask-top">{@render top()}<div>{#if title}<h3>{title}</h3>{/if}<p class={{ b: !title }}>{@render children()}</p></div></div>{:else}<div><h3>{title}</h3><p>{@render children()}</p></div>{/if}
  <div class={{ pair: !!no }}>{#if no}<button type="button" onclick={no[1]} class="btn quiet">{no[0]}</button>{/if}<button type="button" onclick={yes[1]} class="btn">{yes[0]}</button></div>
</section>
