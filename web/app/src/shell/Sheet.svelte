<script lang="ts" module>
  // The frame of every sheet: a title, one way out, and what is inside. The newest is on top.
  import type { Component } from 'svelte';
  import Account from '../account/Account.svelte';
  import MealPictures from '../account/MealPictures.svelte';
  import Install from '../account/Install.svelte';
  import Invites from '../account/Invites.svelte';
  import Name from '../account/Name.svelte';
  import Password from '../account/Password.svelte';
  import Privacy from '../account/Privacy.svelte';
  import Reminders from '../account/Reminders.svelte';
  import Remove from '../account/Remove.svelte';
  import SignIn from '../account/SignIn.svelte';
  import Add from '../sheets/Add.svelte';
  import Care from '../sheets/Care.svelte';
  import Block from '../sheets/Block.svelte';
  import Breaks from '../sheets/Breaks.svelte';
  import Cooking from '../sheets/Cooking.svelte';
  import Diary from '../sheets/Diary.svelte';
  import Edit from '../sheets/Edit.svelte';
  import GearSheet from '../sheets/GearSheet.svelte';
  import Log from '../sheets/Log.svelte';
  import More from '../sheets/More.svelte';
  import Muscles from '../sheets/Muscles.svelte';
  import Partner from '../sheets/Partner.svelte';
  import Past from '../sheets/Past.svelte';
  import Out from '../sheets/Out.svelte';
  import Picker from '../sheets/Picker.svelte';
  import Place from '../sheets/Place.svelte';
  import Plan from '../sheets/Plan.svelte';
  import Plus from '../sheets/Plus.svelte';
  import Session from '../sheets/Session.svelte';
  import Swap from '../sheets/Swap.svelte';
  import Waist from '../sheets/Waist.svelte';
  import Watch from '../sheets/Watch.svelte';
  import Weights from '../sheets/Weights.svelte';
  import When from '../sheets/When.svelte';
  import Basics from '../market/Basics.svelte';
  import Keep from '../market/Keep.svelte';
  import Stock from '../market/Stock.svelte';
  import FoodPart from '../meals/FoodPart.svelte';
  import FoodSheet from '../meals/FoodSheet.svelte';
  import Library from '../meals/Library.svelte';
  import OwnSheet from '../meals/OwnSheet.svelte';
  import Options from '../train/Options.svelte';
  // What is inside, and the colour of the top. It gets the id of its sheet, for the few that serve more than one.
  const INSIDE: Record<string, [Component<any>, string?]> = {
    account: [Account, 'forest'], drawings: [MealPictures, 'forest'], install: [Install, 'forest'], invites: [Invites, 'forest'], name: [Name, 'forest'], password: [Password, 'forest'], privacy: [Privacy, 'forest'], reminders: [Reminders, 'forest'], remove: [Remove, 'forest'], signin: [SignIn, 'forest'],
    add: [Add, 'sky'], breaks: [Breaks, 'sky'], care: [Care], edit: [Edit, 'sky'], gear: [GearSheet, 'sky'], more: [More, 'sky'], muscles: [Muscles, 'sky'], options: [Options, 'sky'], past: [Past, 'sky'], plan: [Plan, 'sky'], routine: [Options, 'sky'], session: [Session, 'sky'], swap: [Swap, 'sky'], watch: [Watch, 'sky'],
    food_health: [FoodPart, 'tang'], food_calories: [FoodPart, 'tang'], food_times: [FoodPart, 'tang'], food_home: [FoodPart, 'tang'], food_eating: [FoodPart, 'tang'], food_out: [FoodPart, 'tang'], food_fasting: [FoodPart, 'tang'],
    basics: [Basics, 'tang'], keep: [Keep, 'tang'], stock: [Stock, 'tang'],
    block: [Block], cooking: [Cooking, 'tang'], diary: [Diary, 'tang'], food: [FoodSheet, 'tang'], library: [Library, 'tang'], log: [Log, 'tang'], own: [OwnSheet, 'tang'], out: [Out, 'tang'], picker: [Picker, 'tang'], place: [Place, 'tang'],
    partner: [Partner, 'berry'], plus: [Plus], waist: [Waist], weights: [Weights], when: [When, 'sky']
  };
</script>

<script lang="ts">
  import { closeTopSheet, leaveSheet, type Sheet } from '../core/ui.svelte';
  import { holdFocus } from './focus';
  let { sheet }: { sheet: Sheet } = $props();
  const [Inside, tone] = $derived(INSIDE[sheet.id]);
</script>

<!-- svelte-ignore a11y_click_events_have_key_events, a11y_interactive_supports_focus -->
<div id={sheet.id} role="dialog" aria-modal="true" aria-labelledby="{sheet.id}-title" class={['sheet', { pop: sheet.pop, bare: sheet.id === 'block' }]} data-tone={sheet.tone || tone} onclick={event => { if (event.target === event.currentTarget) closeTopSheet(); }} {@attach holdFocus('.sheet-head .link')}><div class="sheet-panel">
  <div class="sheet-head"><h2 id="{sheet.id}-title">{sheet.title}</h2><button type="button" onclick={() => leaveSheet(sheet)} class="link">{sheet.close}</button></div>
  <div class="sheet-body"><Inside id={sheet.id} /></div></div></div>
