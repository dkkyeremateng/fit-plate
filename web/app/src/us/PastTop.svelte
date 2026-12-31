<script lang="ts">
  // The line of a past workout that opens its sets.
  import { dayWords } from '../core/store.svelte';
  import { setCount } from '../core/history.svelte';
  import { plural } from '../core/words';
  import Icon from '../parts/Icon.svelte';
  let { workout: w, who = '', unsent = false }: { workout: any; who?: string; unsent?: boolean } = $props(); // who: did it with
</script>

<summary><span class="day-disc" aria-hidden="true"><b>{+w.performed_on.slice(8)}</b>{dayWords(w.performed_on, { month: 'short' })}</span><span class="grow"><span class="b">{w.name}</span><br /><span class="sm muted">{dayWords(w.performed_on, { weekday: 'long' })}, {plural(setCount(w), 'set')}{w.new_bests.length ? `, ${plural(w.new_bests.length, 'new best')}` : ''}{who ? `, with ${who}` : ''}{unsent ? '. Saved on this phone' : ''}</span></span><Icon name="down" look="end" /></summary>
