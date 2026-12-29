// Reminders on workout days. They are off until someone turns them on, for each phone on its own.
import { call, why } from './api.js';
import { state } from './store.js';
import { $, act, actions, button, esc, redraw, switchRow, toast } from './ui.js';

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export const iphone = /iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const installed = matchMedia('(display-mode: standalone)').matches;
const possible = window.isSecureContext && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

let info = null, whose = null, busy = false, offline = false; // what the API last said, and about whom

// Why this phone can't show reminders, or nothing.
function trouble() {
  if (possible) return Notification.permission === 'denied' ? `Notifications are blocked for FitPlate. Allow them in your ${installed ? "phone's" : "browser's"} settings, then open this page again.` : '';
  if (!window.isSecureContext) return "Reminders need a secure (https) address.";
  if (iphone) return installed ? 'Reminders need iOS 16.4 or later. Update your phone to use them.' : 'On iPhone, reminders only work from the Home Screen. In Safari, tap Share, then Add to Home Screen. Open FitPlate from there and come back here.';
  return "This browser can't show reminders.";
}

const mine = () => info && whose === state.me?.id;
function html() {
  const no = trouble(), on = mine() && info.this_device && !no;
  const row = !mine() ? `<p class="muted">${offline ? 'Connect to the internet to see your reminders.' : 'Getting your reminders…'}</p>`
    : no ? `<p class="muted">${no}</p>` : switchRow('Remind me on workout days', on ? '' : 'A notification on this phone, on the days you choose', on, act('remind', !on));
  return `<h3>Reminders</h3>${row}${on ? `
    <div role="group" aria-label="Days to remind you" class="seg week-days">${DAYS.map((name, i) => `<button type="button" ${act('remindDay', i + 1)} aria-label="${name}" aria-pressed="${info.days.includes(i + 1)}">${name.slice(0, 3)}</button>`).join('')}</div>
    <label class="field-l">Time<input id="remind-time" type="time" required value="${esc(info.time)}" data-onchange="remindTime" class="input" /></label>
    <p class="sm muted">You won't get one on a day you've already trained. Only you see these.</p>
    ${button('Send one now to try it', act('remindTest'), 'quiet')}` : ''}`;
}
export const remindersHTML = () => `<section class="slab" id="reminders">${html()}</section>`;
const show = () => { const box = $('reminders'); if (box) redraw(box, html()); };

/* ---- This phone ---- */
const subscription = async () => (await navigator.serviceWorker.ready).pushManager.getSubscription();
async function subscribe() {
  const phone = await navigator.serviceWorker.ready;
  await (await phone.pushManager.getSubscription())?.unsubscribe(); // it may be from another account or an older key
  const key = Uint8Array.from(atob(info.public_key.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
  const made = await phone.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
  await call('PUT', '/v1/me/reminders/device', { endpoint: made.endpoint });
}
// The next person to sign in here shouldn't get yours. The API already stops when you sign out.
export async function stopHere() {
  info = null;
  if (possible && await navigator.serviceWorker.getRegistration()) await (await subscription())?.unsubscribe();
}

// Asks the API, and puts right what changed on the phone meanwhile: a new address, or notifications blocked in its settings.
export async function loadReminders() {
  const id = state.me?.id;
  if (!id) return;
  try {
    const got = await call('GET', '/v1/me/reminders');
    if (state.me?.id !== id) return;
    [info, whose, offline] = [got, id, false];
    if (got.this_device && possible) {
      const made = Notification.permission === 'granted' && await subscription();
      if (made) await call('PUT', '/v1/me/reminders/device', { endpoint: made.endpoint });
      else {
        await call('DELETE', '/v1/me/reminders/device');
        got.this_device = false;
      }
    }
  } catch (error) {
    offline = true;
    if (error.status === undefined) console.warn('Reminders could not be checked', error);
  }
  show();
}

actions.remind = async on => {
  if (busy) return;
  busy = true;
  try {
    // The question has to come first: iPhones only ask it straight after a tap.
    if (on && await Notification.requestPermission() !== 'granted') toast('Reminders need your permission to show notifications');
    else {
      if (on) await subscribe();
      else {
        await call('DELETE', '/v1/me/reminders/device');
        await (await subscription())?.unsubscribe();
      }
      info.this_device = on;
      toast(on ? 'Reminders are on' : 'Reminders are off on this phone');
    }
  } catch (error) {
    toast(error.name === 'AbortError' || error.name === 'NotAllowedError' ? "This browser couldn't turn on notifications" : why(error));
  }
  busy = false;
  show();
};

let timer = 0;
function change(patch) {
  Object.assign(info, patch);
  show();
  clearTimeout(timer);
  timer = setTimeout(async () => { // one request for a few quick taps
    try {
      await call('PUT', '/v1/me/reminders', { days: info.days, time: info.time });
      toast('Reminders saved');
    } catch (error) {
      toast(why(error));
      loadReminders(); // shows what is really saved
    }
  }, 800);
}
actions.remindDay = day => {
  const days = info.days.includes(day) ? info.days.filter(d => d !== day) : [...info.days, day].sort();
  if (days.length) change({ days }); else toast('Keep at least one day, or turn reminders off');
};
actions.remindTime = input => { if (input.value) change({ time: input.value.slice(0, 5) }); };
actions.remindTest = async () => {
  try {
    await call('POST', '/v1/me/reminders/test');
    toast('Sent. It should show in a few seconds');
  } catch (error) {
    toast(why(error));
    if (error.code === 'reminders_off') loadReminders();
  }
};
