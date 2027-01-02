// Reminders of workout days, and of what the kitchen needs for the next day. Both are off until someone turns them on, for each phone on its own.
import { call, why } from './api';
import { data, save } from './store.svelte';
import { openSheet, toast } from './ui.svelte';

export const iphone = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const installed = matchMedia('(display-mode: standalone)').matches;
const possible = window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

// What the API last said, and about whom.
export const reminders = $state<{ info: any; whose: string | null; offline: boolean; busy: boolean }>({ info: null, whose: null, offline: false, busy: false });
export const myReminders = () => reminders.whose === data.me?.id ? reminders.info : null;
// When this phone reminds of a workout. What it was last time counts until the API answers, or the workout would jump to another place in the day.
export function workoutReminder(): { time: string; days: number[] } | null {
  const info = myReminders();
  return info ? info.this_device ? info : null : (window as any).Notification?.permission === 'granted' ? data.choices.reminder : null;
}
function keep() {
  const { this_device, time, days } = reminders.info;
  data.choices.reminder = this_device ? { time, days } : null;
  save();
}

// Why this phone can't show reminders, or nothing.
export function trouble() {
  if (possible) return Notification.permission === 'denied' ? `Notifications are blocked for FitPlate. Allow them in your ${installed ? "phone's" : "browser's"} settings, then open this page again.` : '';
  if (!window.isSecureContext) return 'Reminders need a secure (https) address.';
  if (iphone) return installed ? 'Reminders need iOS 16.4 or later. Update your phone to use them.' : 'On iPhone, reminders only work from the Home Screen. In Safari, tap Share, then Add to Home Screen. Open FitPlate from there and come back here.';
  return "This browser can't show reminders.";
}

export function openReminders() {
  openSheet('reminders', { title: 'Reminders', close: 'Done' });
  loadReminders();
}

/* ---- This phone ---- */
export type Kind = 'workouts' | 'kitchen';
const onHere = () => ({ workouts: !!reminders.info.this_device, kitchen: !!reminders.info.kitchen_here });
const setHere = (on: Record<Kind, boolean>) => { Object.assign(reminders.info, { this_device: on.workouts, kitchen_here: on.kitchen }); keep(); };
const subscription = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription();
async function subscribe(want: Record<Kind, boolean>) {
  const phone = await navigator.serviceWorker.ready;
  await (await phone.pushManager.getSubscription())?.unsubscribe(); // it may be from another account or an older key
  const key = Uint8Array.from(atob(reminders.info.public_key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const made = await phone.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await call('PUT', '/v1/me/reminders/device', { endpoint: made.endpoint, ...want });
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
    keep();
    if ((got.this_device || got.kitchen_here) && possible) {
      const made = Notification.permission === 'granted' && await subscription();
      if (made) await call('PUT', '/v1/me/reminders/device', { endpoint: made.endpoint });
      else {
        await call('DELETE', '/v1/me/reminders/device');
        setHere({ workouts: false, kitchen: false });
      }
    }
  } catch (error: any) {
    reminders.offline = true;
    if (error.status === undefined) console.warn('Reminders could not be checked', error);
  }
}
export async function remind(kind: Kind, on: boolean) {
  if (reminders.busy) return;
  reminders.busy = true;
  try {
    // The question has to come first: iPhones only ask it straight after a tap.
    if (on && await Notification.requestPermission() !== 'granted') toast('Reminders need your permission to show notifications');
    else {
      const was = onHere(), want = { ...was, [kind]: on };
      const made = (was.workouts || was.kitchen) && await subscription();
      if (!want.workouts && !want.kitchen) {
        await call('DELETE', '/v1/me/reminders/device');
        if (made) await made.unsubscribe();
      } else if (made) await call('PUT', '/v1/me/reminders/device', { endpoint: made.endpoint, ...want });
      else await subscribe(want);
      setHere(want);
      toast(on ? 'The reminder is on' : 'The reminder is off on this phone');
    }
  } catch (error: any) {
    toast(error.name === 'AbortError' || error.name === 'NotAllowedError' ? "This browser couldn't turn on notifications" : why(error));
  }
  reminders.busy = false;
}
let timer: any = 0;
function change(patch: object) {
  Object.assign(reminders.info, patch);
  keep();
  clearTimeout(timer);
  timer = setTimeout(async () => { // one request for a few quick taps
    try {
      await call('PUT', '/v1/me/reminders', { time: reminders.info.time, kitchen_time: reminders.info.kitchen_time });
      const hours = data.meals?.settings.hours, [h, m] = reminders.info.time.split(':').map(Number);
      if ('time' in patch && hours?.workout !== undefined) { hours.workout = h * 60 + m; save(); } // the workout moves with it
      toast('Reminders saved');
    } catch (error) {
      toast(why(error));
      loadReminders(); // shows what is really saved
    }
  }, 800);
}
// The workout has another usual time, and the API moved the reminder with it.
export function reminderMoved(minute: number) {
  if (!myReminders()) return;
  reminders.info.time = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  keep();
}
export const remindTime = (time: string) => { if (time) change({ time: time.slice(0, 5) }); };
export const kitchenTime = (time: string) => { if (time) change({ kitchen_time: time.slice(0, 5) }); };
export async function remindTest(kind: Kind) {
  try {
    await call('POST', `/v1/me/reminders/test?kind=${kind}`);
    toast('Sent. It should show in a few seconds');
  } catch (error: any) {
    toast(why(error));
    if (error.code === 'reminders_off') loadReminders();
  }
}
