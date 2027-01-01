// Which version of the app this is, and getting a newer one without closing it.
import { sub } from './store.svelte';
import { toast } from './ui.svelte';

// The server writes the version into the page and into sw.js, and both change with every release.
const mine = document.querySelector<HTMLMetaElement>('meta[name="version"]')?.content || '';
export const version = mine.slice(0, 6);
export const update = $state<{ at: '' | 'looking' | 'latest' | 'ready' | 'getting' }>({ at: '' });

// Quietly when Settings opens, and with an answer when someone taps, also when they tap while it is still looking.
let answer = false;
export async function lookForUpdate(asked = false) {
  if (update.at === 'looking') { answer ||= asked; return; }
  if (update.at === 'getting') return;
  if (!sub.online) { if (asked) toast('Connect to the internet to check'); return; }
  const was = update.at;
  answer = asked;
  update.at = 'looking';
  try {
    const reply = await fetch('/sw.js', { cache: 'no-store', signal: AbortSignal.timeout(8000) }), newest = reply.ok && (await reply.text()).match(/fitplate-([0-9a-f]+)/)?.[1];
    if (!newest) throw new Error('No version in the answer');
    update.at = newest === mine ? 'latest' : 'ready';
    if (answer) toast(update.at === 'latest' ? 'You have the latest version' : 'There is a new version');
  } catch (error) {
    update.at = was;
    if (answer) toast(error instanceof TypeError ? 'Connect to the internet to check' : "Couldn't check. Try again in a moment"); // fetch fails that way without a connection
    else console.info('Could not look for a new version', error);
  }
}
const settled = (worker: ServiceWorker) => new Promise<void>((done, fail) => {
  const see = () => { if (worker.state === 'activated') done(); else if (worker.state === 'redundant') fail(new Error('The new version could not be kept')); };
  worker.addEventListener('statechange', see);
  setTimeout(() => fail(new Error('The new version took too long')), 60_000);
  see();
});
const DONE = 'fitplate:updated';
// Everything someone did is kept on the phone, so opening the page again loses nothing.
export async function getUpdate() {
  update.at = 'getting';
  try {
    const kept = await navigator.serviceWorker?.getRegistration();
    await kept?.update();
    const coming = kept?.installing || kept?.waiting;
    if (coming) await settled(coming);
    sessionStorage.setItem(DONE, '1');
    location.reload();
  } catch (error) {
    console.warn('The new version could not be fetched', error);
    update.at = 'ready';
    toast("Couldn't get the new version. Try again in a moment");
  }
}
export function sayUpdated() {
  if (!sessionStorage.getItem(DONE)) return;
  sessionStorage.removeItem(DONE);
  toast('FitPlate is up to date');
}
