<script lang="ts">
  import { saveGear } from '../core/gear.svelte';
  import GearForm from './GearForm.svelte';
</script>

<GearForm />
<button type="button" onclick={saveGear} class="btn big">Save equipment</button>
