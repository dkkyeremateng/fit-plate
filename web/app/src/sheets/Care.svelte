<script lang="ts" module>
  import { openSheet } from '../core/ui.svelte';
  export const openCare = () => openSheet('care', { title: 'When to stop' });
</script>

<script lang="ts">
  // The signs that matter more than any workout. Where they come from is in docs/recovery.md.
  const SIGNS: [string, string][] = [
    ['Stop and call emergency services', 'Chest pain that does not go away, that spreads to your arm, neck, jaw, stomach or back, or that comes with sweating, sickness, light-headedness or trouble breathing.'],
    ['Get medical care straight away', 'Muscle pain that is much worse than you would expect, unusual weakness, or urine the colour of tea or cola. This can start hours or days after a workout.'],
    ['Get help for an injury', 'A crack when it happened, numbness, a changed shape, or a leg you can\'t stand on. Stop for any sharp pain.'],
    ['Stop and rest', 'You feel dizzy, faint or short of breath. See a clinician if it does not settle, or if it comes back.'],
    ['Skip the workout', 'You have a fever. With a mild cold in your nose or throat, do about half.'],
    ['See a clinician', 'A muscle stays sore for over a week.'],
    ['Ask a clinician before you start', 'You are pregnant, gave birth recently, have a health condition, or are coming back after a long break.']
  ];
</script>

<div class="rule">{#each SIGNS as [what, when] (what)}<div class="stack" style="gap:4px;padding:14px 0"><h3>{what}</h3><p>{when}</p></div>{/each}</div>
