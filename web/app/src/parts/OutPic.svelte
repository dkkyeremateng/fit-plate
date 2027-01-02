<script lang="ts">
  // The plate of a meal out, until they log what they had.
  import Dish from './Dish.svelte';
  import Icon from './Icon.svelte';
  let { look = '' }: { look?: string } = $props();
</script>

<span class="dish typed {look}"><Dish id="plain" /><Icon name="out" /></span>
