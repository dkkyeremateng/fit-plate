// Starting up: what this phone kept is shown first, then everything is fetched again.
import { mount } from 'svelte';
import './look/fonts.css';
import './look/daybook.css';
import './look/meals.css';
import './look/market.css';
import './core/text';
import App from './App.svelte';
import { backChanged, startBack } from './core/back';
import { readLink } from './core/account.svelte';
import { wantArt } from './core/food.svelte';
import { loadReminders } from './core/reminders.svelte';
import { canTrainTogether, fill, underWay } from './core/session.svelte';
import { setupAt, setupBack } from './core/setup.svelte';
import { data, onOtherTab, openLast } from './core/store.svelte';
import { refresh } from './core/sync.svelte';
import { stopClock } from './core/timers.svelte';
import { sayUpdated } from './core/update.svelte';
import { ask, closeTopSheet, openTab, sheetCount, sheetOpen, ui } from './core/ui.svelte';
import { leftOpen, setUp } from './core/workout.svelte';

// Chrome also draws the focus ring on a page nobody has touched yet. Buttons only show it to people moving around with a keyboard.
document.addEventListener('keydown', event => { if (/^(Tab|Arrow)/.test(event.key)) document.documentElement.classList.add('keys'); }, true);
document.addEventListener('pointerdown', () => document.documentElement.classList.remove('keys'), true);

// Leaving the installed Android app takes a second Back. A web app can't close itself, so there is no button for it.
// Chrome skips steps added before the first tap, so the extra step waits for one. Until then a CloseWatcher catches Back.
const installed = matchMedia('(display-mode: standalone)').matches && /Android/.test(navigator.userAgent);
let tapped = false, leaving = false, untouched: any = null;
function watchUntouched() {
  const Watcher = (window as any).CloseWatcher;
  if (!installed || tapped || untouched || !data.me || !Watcher) return;
  untouched = new Watcher();
  untouched.onclose = () => {
    untouched = null;
    if (tapped) return; // the first tap ended it
    if (sheetOpen()) closeTopSheet(); else askToLeave();
  };
}
addEventListener('click', () => { tapped = true; untouched?.destroy(); untouched = null; backChanged(); }, true);
function askToLeave() {
  leaving = true; // no step is added for this question, so the next Back leaves
  ask({
    title: 'Close FitPlate?', no: 'Stay', onNo() { leaving = false; backChanged(); },
    body: `Press Back again to close it.${underWay() ? ' Your ticked sets are saved, and you can carry on when you come back.' : ''}`
  });
}
startBack(() => leaving ? 0 : sheetCount() + setupAt() + (ui.tab === 'today' ? 0 : 1) + (installed && tapped && data.me ? 1 : 0),
  () => sheetOpen() ? closeTopSheet() : setupAt() ? setupBack() : ui.tab === 'today' ? askToLeave() : openTab('today'));

try {
  openLast();
  fill(); // a workout from before may not have all of its sets written down yet
  stopClock();
  ui.tab = underWay() ? 'workout' : 'today';
} catch (error) { console.error('What this phone kept could not be read', error); } // fetching it again below can put it right
if (data.me) wantArt(); // when they are on this phone, /theme.js had them ready, and they come with the page
mount(App, { target: document.body });
try {
  sayUpdated();
  leftOpen();
  watchUntouched();
  readLink();
} catch (error) { console.error('What this phone kept could not be shown', error); }
onOtherTab(fill);
// Without a partner to train with, the choice goes back to alone. Not in the middle of a workout, which would clear its sets.
refresh(true).then(() => {
  if (data.me && !underWay() && !canTrainTogether() && data.choices.together) setUp({ together: false });
  if ((window as any).Notification?.permission === 'granted') loadReminders();
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(error => console.warn('Offline use is off', error));
