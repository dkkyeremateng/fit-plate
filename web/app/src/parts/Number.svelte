<script lang="ts">
  // A box for a number, with what is wrong with it. `silent`: the page says that somewhere else.
  let { label, value = $bindable(), field, wrong = null, about = '', whole = false, silent = false }: { label: string; value: number | null | undefined; field: string; wrong?: { field: string; words: string } | null; about?: string; whole?: boolean; silent?: boolean } = $props();
  const id = $props.id(), bad = $derived(wrong?.field === field);
</script>

<div class="field-l"><label for={id}>{label}</label><input {id} type="number" inputmode={whole ? 'numeric' : 'decimal'} step="any" min="0" bind:value data-field={field} aria-invalid={bad} aria-describedby="{id}-about" autocomplete="off" class="input" />
  <span id="{id}-about">{#if bad && !silent}<span role="alert" class="err own-about">{wrong!.words}</span>{:else if about}<span class="sm muted own-about">{about}</span>{/if}</span></div>
