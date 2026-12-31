<script lang="ts">
  // Today's weight, in one box.
  import { saveWeight } from '../core/progress.svelte';
  import { today } from '../core/store.svelte';
  let { done }: { done?: () => void } = $props();
  let typed = $state<number | null>(null), wrong = $state('');
  function save(event: SubmitEvent) {
    event.preventDefault();
    wrong = saveWeight(today(), typed);
    if (wrong) return;
    typed = null;
    (document.activeElement as HTMLElement)?.blur();
    done?.();
  }
</script>

<form onsubmit={save} novalidate class="stack" style="gap:8px"><div class="input-row"><input type="number" inputmode="decimal" step="any" autocomplete="off" aria-label="Today's weight in kg" placeholder="Today's weight, kg" bind:value={typed} class="input" /><button type="submit" class="btn">Save</button></div>
  <p role="alert" class="err">{wrong}</p></form>
