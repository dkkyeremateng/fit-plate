<script lang="ts">
  import { untrack } from 'svelte';
  import { joining, openAccount } from './core/account.svelte';
  import { toCheck } from './core/review.svelte';
  import { newCheer, newShare } from './core/cheers.svelte';
  import { guideLost } from './core/follow.svelte';
  import { moves, stretches } from './core/pace.svelte';
  import { isBig, shopsFor } from './core/market.svelte';
  import { ownPictures, ready } from './core/meals.svelte';
  import { holdPictures } from './core/mine';
  import { news, openPartner, unchosen } from './core/partner.svelte';
  import { exercises, versions } from './core/session.svelte';
  import { inSetup } from './core/setup.svelte';
  import { data, sub } from './core/store.svelte';
  import { refresh } from './core/sync.svelte';
  import { paintTop, theme } from './core/theme.svelte';
  import { closeTopSheet, openTab, sheetOpen, ui, type Tab } from './core/ui.svelte';
  import { checkDraft } from './core/workout.svelte';
  import { shortName } from './core/words';
  import { moveOf } from './figures/clocks.svelte';
  import { wantSheet } from './figures/pictures.svelte';
  import Avatar from './parts/Avatar.svelte';
  import Icon from './parts/Icon.svelte';
  import type { IconName } from './parts/icons';
  import Join from './account/Join.svelte';
  import Setup from './account/Setup.svelte';
  import SignIn from './account/SignIn.svelte';
  import { openPlus } from './sheets/Plus.svelte';
  import Market from './market/Market.svelte';
  import Which from './market/Which.svelte';
  import { openFood, openPage } from './meals/food.svelte';
  import Meals from './meals/Meals.svelte';
  import Recovery from './recovery/Recovery.svelte';
  import Today from './today/Today.svelte';
  import Train from './train/Train.svelte';
  import Us from './us/Us.svelte';
  import { show, whose, type Whose } from './us/whose.svelte';
  import Dock from './shell/Dock.svelte';
  import { wide } from './core/wide.svelte';
  import { focused, head, mode, outside, slow } from './shell/head.svelte';
  import Question from './shell/Question.svelte';
  import Sheet from './shell/Sheet.svelte';
  import { splash } from './shell/splash';
  import Strips from './shell/Strips.svelte';

  const setup = $derived(outside() || inSetup()), focus = $derived(focused()), late = $derived(slow()), getting = $derived(late && sub.online && !sub.trouble && !sub.signedOut), top = $derived(head()), them = $derived(data.partner?.name), account = $derived(`Settings${toCheck() ? `, ${toCheck()} to check` : ''}`);
  const tab = $derived(setup ? 'setup' : ui.tab), theirs = $derived(ui.tab === 'progress' && !setup && whose() === 'partner'), dot = $derived(news() || newCheer() || newShare() ? 'New from your partner' : unchosen() ? 'Choose what to share' : '');
  let opening = $state(false);
  $effect(() => splash(getting));
  $effect(() => {
    if (!focus) return;
    opening = true;
    const timer = setTimeout(() => { opening = false; }, 400);
    return () => clearTimeout(timer);
  });
  $effect(() => { theme.dark; paintTop(focus ? mode() === 'ease' ? 'ease' : 'lift' : wide.current ? 'wide' : theirs ? 'theirs' : tab); });
  // The workout was finished somewhere else, or no longer fits what is being led.
  $effect(() => { if (data.draft?.gone || guideLost()) untrack(() => checkDraft(guideLost)); });
  // The pictures of the next workout come ahead, so they are there without a connection too.
  const ahead = $derived(setup || late ? [] : [...exercises().flatMap(e => [e.id, ...versions(e).map(v => v.own.id)]).map(moveOf), ...moves().map(m => m.move), ...(data.me!.cool_down ? stretches().map(m => m.move) : [])]);
  $effect(() => { const list = ahead; untrack(() => list.forEach(move => wantSheet(move))); });
  $effect(() => { if (!ready()) return; const list = ownPictures(); untrack(() => holdPictures(list).catch(error => console.warn('Your pictures are not kept on this phone', error))); });
  const TABS: [Tab, IconName, string][] = [['today', 'day', 'Today'], ['workout', 'train', 'Train'], ['recovery', 'recovery', 'Recovery']];
  const WHOSE = $derived([['us', 'Together'], ['me', 'Just me'], ['partner', shortName(them || '')]] as [Whose, string][]);
</script>

<svelte:window onkeydown={event => { if (event.key === 'Escape' && sheetOpen()) closeTopSheet(); }} />

{#snippet tabButton(id: Tab, icon: IconName, words: string)}<button type="button" data-tab={id} onclick={() => openTab(id)} aria-current={ui.tab === id ? 'page' : undefined} class="nav-btn">
  <span class="pip">{#if id === 'progress'}<span class="faces only-phone">{#if data.me}<Avatar name={data.me.name} />{/if}{#if them}<Avatar name={them} theirs />{/if}</span><Icon name={icon} look="only-wide" />{:else}<Icon name={icon} />{/if}</span>{words}{#if id === 'progress' && dot}<i class="dot"><span class="sr">{dot}</span></i>{/if}</button>{/snippet}

<div id="app" inert={getting} data-tab={tab} data-whose={theirs ? 'partner' : ''} data-mode={focus ? mode() : undefined} class={{ setup, focus, opening, slow: late }}>
  <header id="bar">
    <p class="brand"><svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true"><circle cx="17" cy="17" r="17" fill="#C6F26B" /><path d="M10.5 7.5v19" stroke="#12372A" stroke-width="3" stroke-linecap="round" /><circle cx="10.5" cy="12" r="3.8" fill="#FF8A3D" stroke="#12372A" stroke-width="2.2" /><circle cx="10.5" cy="22" r="3.8" fill="#7CC4F5" stroke="#12372A" stroke-width="2.2" /><path d="M17.5 12h7M17.5 22h5" stroke="#12372A" stroke-width="3" stroke-linecap="round" /></svg>FitPlate</p>
    <nav id="tabs" aria-label="Main">
      {#each TABS as [id, icon, words] (id)}{@render tabButton(id, icon, words)}{/each}
      <button type="button" id="btn-plus" onclick={openPlus} aria-label="Log something" class="plus"><Icon name="plus" /><span class="word">Log</span></button>
      {@render tabButton('meals', 'meals', 'Meals')}
      {@render tabButton('market', 'market', 'Market')}
      {@render tabButton('progress', 'us', them ? 'Us' : 'You')}
    </nav>
    {#if data.me}<button type="button" onclick={openAccount} aria-label={account} class="bar-me only-wide"><Avatar name={data.me.name} />{#if toCheck()}<span class="dot"></span>{/if}</button>{/if}
  </header>

  <div id="page">
    <div id="strips">{#if !setup && !(late && !sub.signedOut)}<Strips />{/if}</div>
    <header id="top">
      <div class="grow"><p id="page-sub">{top[0]}</p><h1 id="page-title" tabindex="-1">{top[1]}</h1></div>
      <div id="top-do" class="top-do">{#if tab === 'progress' && them && !late}<div role="group" aria-label="Whose progress" class="food-tabs">{#each WHOSE as [id, words] (id)}<button type="button" onclick={() => show(id)} aria-pressed={whose() === id}>{words}</button>{/each}</div>{:else if tab === 'market' && wide.current && !late && !isBig(shopsFor())}<Which />{/if}</div>
      {#if tab === 'progress' && them && !late && whose() !== 'me'}<button type="button" onclick={openPartner} aria-label="Partner and sharing{unchosen() ? `, choose what ${them} can see` : ''}" class="ring-btn"><Icon name="sliders" />{#if unchosen()}<span class="dot"></span>{/if}</button>
      {:else if (tab === 'meals' || tab === 'market') && !late && ready()}<button type="button" onclick={() => tab === 'market' ? openPage('home') : openFood()} aria-label={tab === 'market' ? 'Cooking and shopping' : 'Your food settings'} class="ring-btn"><Icon name="sliders" /></button>
      {:else if !setup}<button type="button" id="btn-open-settings" onclick={openAccount} aria-label={account} class="ring-btn only-phone"><Icon name="sliders" />{#if toCheck()}<span class="dot"></span>{/if}</button>{/if}
    </header>
    <main id="main-content">
      {#if outside()}<div class="door">{#if joining.code}<Join />{:else}<SignIn />{/if}</div>
      {:else if setup}<Setup />
      {:else if late}
        {#if !getting && !(sub.signedOut && sub.online)}<div class="page-in"><div role="alert" class="empty"><p>{#if sub.trouble}<b>Something went wrong on our side.</b><br />Nothing is lost. Try again in a moment.{:else}Go online once to get your workouts. After that, they work without a connection.{/if}</p><button type="button" onclick={() => refresh(true)} class="btn">Try again</button></div></div>{/if}
      {:else}{#key ui.tab}<svelte:boundary onerror={error => console.error('A page could not be shown', error)}>
        {#if ui.tab === 'today'}<Today />{:else if ui.tab === 'workout'}<Train />{:else if ui.tab === 'recovery'}<Recovery />{:else if ui.tab === 'meals'}<Meals />{:else if ui.tab === 'market'}<Market />{:else}<Us />{/if}
        {#snippet failed(_, again)}<div class="page-in"><div role="alert" class="empty"><p><b>This page couldn't be shown.</b><br />Nothing is lost, and the other pages still work.</p><button type="button" onclick={() => refresh(true).then(again)} class="btn">Try again</button></div></div>{/snippet}
      </svelte:boundary>{/key}{/if}
    </main>
    {#if !setup && !late}<Dock />{/if}
  </div>
</div>

<div id="toast" role="status" class={{ hidden: !ui.toast }}><span id="toast-msg">{ui.toast}</span></div>
{#each ui.sheets as sheet (sheet.id)}<Sheet {sheet} />{/each}
{#if ui.question}{#key ui.question}<Question question={ui.question} />{/key}{/if}
