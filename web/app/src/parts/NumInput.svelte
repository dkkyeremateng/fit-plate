<script lang="ts">
  // The box of every number. It takes a comma or a point for the decimals, and gives back a number, null when it is empty, or NaN when
  // it can't be read. A browser's own number box turns "12,5" into 125 and "450-500" into nothing, without a word.
  import type { HTMLInputAttributes } from 'svelte/elements';
  import { readNumber } from '../core/words';
  let { value = $bindable(), whole = false, el = $bindable(), oninput, ...rest }: { value: number | string | null | undefined; whole?: boolean; el?: HTMLInputElement } & Omit<HTMLInputAttributes, 'value' | 'type'> = $props();
  let typed = $state('');
  const same = (a: unknown, b: unknown) => a === b || Number.isNaN(a) && Number.isNaN(b), given = $derived(value === '' || value === undefined ? null : typeof value === 'string' ? +value : value);
  // What they typed stays as they typed it, until the page puts something else there.
  const shown = $derived(same(readNumber(typed, whole), given) ? typed : given === null || Number.isNaN(given) ? '' : `${given}`);
</script>

<input {...rest} bind:this={el} inputmode={whole ? 'numeric' : 'decimal'} autocomplete={rest.autocomplete || 'off'} value={shown} oninput={event => { typed = event.currentTarget.value; value = readNumber(typed, whole); oninput?.(event); }} />
