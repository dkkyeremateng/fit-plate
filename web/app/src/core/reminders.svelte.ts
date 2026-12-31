// Reminders on workout days. They are off until someone turns them on, for each phone on its own.
import { call, why } from './api';
import { data } from './store.svelte';
import { toast } from './ui.svelte';

export const iphone = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const installed = matchMedia('(display-mode: standalone)').matches;
const possible = window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// What the API last said, and about whom.
export const reminders = $state<{ info: any; whose: string | null; offline: boolean; busy: boolean }>({ info: null, whose: null, offline: false, busy: false });
export const myReminders = () => reminders.whose === data.me?.id ? reminders.info : null;

// Why this phone can't show reminders, or nothing.
export function trouble() {
  if (possible) return Notification.permission === 'denied' ? `Notifications are blocked for FitPlate. Allow them in your ${installed ? "phone's" : "browser's"} settings, then open this page again.` : '';
  if (!window.isSecureContext) return 'Reminders need a secure (https) address.';
  if (iphone) return installed ? 'Reminders need iOS 16.4 or later. Update your phone to use them.' : 'On iPhone, reminders only work from the Home Screen. In Safari, tap Share, then Add to Home Screen. Open FitPlate from there and come back here.';
  return "This browser can't show reminders.";
}

/* ---- This phone ---- */
const subscription = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription();
async function subscribe() {
  const phone = await navigator.serviceWorker.ready;
  await (await phone.pushManager.getSubscription())?.unsubscribe(); // it may be from another account or an older key
  const key = Uint8Array.from(atob(reminders.info.public_key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const made = await phone.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await call('PUT', '/v1/me/reminders/device', { endpoint: made.endpoint });
}
// The next person to sign in here shouldn't get yours. The API already stops when you sign out.
export async function stopHere() {
  reminders.info = null;
  if (possible && await navigator.serviceWorker.getRegistration()) await (await subscription())?.unsubscribe();
}

// Asks the API, and puts right what changed on the phone meanwhile: a new address, or notifications blocked in its settings.
export async function loadReminders() {
  const id = data.me?.id;
  if (!id) return;
  try {
    const got = await call('GET', '/v1/me/reminders');
    if (data.me?.id !== id) return;
    Object.assign(reminders, { info: got, whose: id, offline: false });
    if (got.this_device && possible) {
      const made = Notification.permission === 'granted' && await subscription();
      if (made) await call('PUT', '/v1/me/reminders/device', { endpoint: made.endpoint });
      else {
        await call('DELETE', '/v1/me/reminders/device');
        reminders.info.this_device = false;
      }
    }
  } catch (error: any) {
    reminders.offline = true;
    if (error.status === undefined) console.warn('Reminders could not be checked', error);
  }
}
export async function remind(on: boolean) {
  if (reminders.busy) return;
  reminders.busy = true;
  try {
    // The question has to come first: iPhones only ask it straight after a tap.
    if (on && await Notification.requestPermission() !== 'granted') toast('Reminders need your permission to show notifications');
    else {
      if (on) await subscribe();
      else {
        await call('DELETE', '/v1/me/reminders/device');
        await (await subscription())?.unsubscribe();
      }
      reminders.info.this_device = on;
      toast(on ? 'Reminders are on' : 'Reminders are off on this phone');
    }
  } catch (error: any) {
    toast(error.name === 'AbortError' || error.name === 'NotAllowedError' ? "This browser couldn't turn on notifications" : why(error));
  }
  reminders.busy = false;
}
let timer: any = 0;
function change(patch: object) {
  Object.assign(reminders.info, patch);
  clearTimeout(timer);
  timer = setTimeout(async () => { // one request for a few quick taps
    try {
      await call('PUT', '/v1/me/reminders', { days: reminders.info.days, time: reminders.info.time });
      toast('Reminders saved');
    } catch (error) {
      toast(why(error));
      loadReminders(); // shows what is really saved
    }
  }, 800);
}
export function remindDay(day: number) {
  const was: number[] = reminders.info.days, days = was.includes(day) ? was.filter(d => d !== day) : [...was, day].sort();
  if (days.length) change({ days }); else toast('Keep at least one day, or turn reminders off');
}
export const remindTime = (time: string) => { if (time) change({ time: time.slice(0, 5) }); };
export async function remindTest() {
  try {
    await call('POST', '/v1/me/reminders/test');
    toast('Sent. It should show in a few seconds');
  } catch (error: any) {
    toast(why(error));
    if (error.code === 'reminders_off') loadReminders();
  }
}
