<script lang="ts">
  import { saveName } from '../core/account.svelte';
  import { data } from '../core/store.svelte';
  let name = $state(data.me!.name);
</script>

<form onsubmit={event => { event.preventDefault(); saveName(name); }} class="slab"><label class="field-l">Your name<input maxlength="40" required autocomplete="given-name" bind:value={name} class="input" /></label>
  <button type="submit" class="btn">Save name</button></form>
