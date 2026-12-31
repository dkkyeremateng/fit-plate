<script lang="ts">
  import { initial } from '../core/words';
  let { name, theirs = false, size = 'small' }: { name: string; theirs?: boolean; size?: string } = $props();
</script>

<span class="avatar {theirs ? 'B' : 'A'} {size}" aria-hidden="true">{initial(name)}</span>
