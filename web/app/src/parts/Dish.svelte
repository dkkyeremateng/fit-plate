<script lang="ts">
  // The picture of a finished meal: a drawing, or for their own meal the photo they gave it or what was drawn from that. `later`: drawn when it is about to come into view, so long lists open quickly. Without a meal it is an empty place, and `plain` is a plate we have no picture for.
  import { dishArt, seenOf, wantArt } from '../core/food.svelte';
  let { id, look = '', later = false }: { id?: string | null; look?: string; later?: boolean } = $props();
  let near = $state(false), failed = $state(''); // a photo that can't be fetched now, without a connection
  const photo = $derived(seenOf(id));
  const art = $derived(!later || near ? dishArt(id || '') : '');
  $effect(wantArt);
  function watch(node: HTMLElement) {
    if (!later) return;
    const eye = new IntersectionObserver(list => { if (list.some(x => x.isIntersecting)) { near = true; eye.disconnect(); } }, { rootMargin: '300px' });
    eye.observe(node);
    return () => eye.disconnect();
  }
</script>

{#if photo && photo !== failed}<span class="dish photo {look}"><img src={photo} alt="" decoding="sync" onerror={() => { failed = photo; }} /></span>{:else if !id}<span class="dish none {look}"></span>{:else}<span class="dish {look}" {@attach watch}>{@html art}</span>{/if}
