<script lang="ts">
  // The picture of a finished meal. `later`: drawn when it is about to come into view, so long lists open quickly.
  import { dishArt, wantArt } from '../core/food.svelte';
  let { id, look = '', later = false }: { id?: string | null; look?: string; later?: boolean } = $props();
  let near = $state(false);
  const art = $derived(!later || near ? dishArt(id || 'plain') : '');
  $effect(wantArt);
  function watch(node: HTMLElement) {
    if (!later) return;
    const eye = new IntersectionObserver(list => { if (list.some(x => x.isIntersecting)) { near = true; eye.disconnect(); } }, { rootMargin: '300px' });
    eye.observe(node);
    return () => eye.disconnect();
  }
</script>

<span class="dish {look}" {@attach watch}>{@html art}</span>
