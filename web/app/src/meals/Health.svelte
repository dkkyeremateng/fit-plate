<script lang="ts">
  import { settings } from '../core/meals.svelte';
  import Choice from '../parts/Choice.svelte';
  import { sayHealth } from './food.svelte';
  const LIST = ['Pregnant or breastfeeding', 'An eating disorder, now or in the past', 'Diabetes', 'High blood pressure', 'A kidney, liver or heart condition', 'Sickle cell disease', 'Gout', 'Weight-loss surgery at any time, or any operation in the last 3 months', 'Losing weight without trying', 'Any other long-term illness', 'Regular medicine'];
</script>

<h3>Do any of these apply to you?</h3>
<ul class="says">{#each LIST as x (x)}<li>{x}</li>{/each}</ul>
<p class="b">If you are not sure, choose yes.</p>
<Choice label="Do any of these apply to you?" options={[[true, 'Yes'], [false, 'No']]} value={settings().health_condition} pick={sayHealth} />
{#if settings().health_condition}<p class="note">Then the app doesn't show calories, protein or carbs, and doesn't offer low carb, keto or fasting. You still get meals and recipes. Ask your clinician or a dietitian what suits you.</p>{/if}
