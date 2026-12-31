<script lang="ts">
  // The mark of a meal that is logged: a tick when they had it, a dash when they skipped it.
  import type { MealLog } from '../core/types';
  import Icon from './Icon.svelte';
  let { log }: { log?: MealLog } = $props();
</script>

<span class={['tock', { skip: log?.skipped }]}><Icon name={log?.skipped ? 'minus' : 'check'} heavy={3.2} /></span>
