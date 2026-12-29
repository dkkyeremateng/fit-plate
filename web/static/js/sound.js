// Beeps, the voice, and keeping the screen on.
import { state } from './store.js';
import { $, actions, toast } from './ui.js';

// One audio context, opened by the first tap. Phones keep sound off for any opened later.
let ctx = null;
export function openAudio() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  try {
    if (Ctx) ctx ||= new Ctx();
    if (ctx?.state !== 'running') ctx?.resume()?.catch(() => {});
  } catch (error) {
    console.warn('No sound', error);
  }
  return ctx;
}
export function beep(freq = 660, sec = 0.12, later = 0) {
  if (!openAudio()) return;
  const osc = ctx.createOscillator(), gain = ctx.createGain(), at = ctx.currentTime + later;
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(0.14, at);
  gain.gain.exponentialRampToValueAtTime(0.001, at + sec);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + sec + 0.01);
}
export const chime = () => [523.25, 659.25, 783.99].forEach((freq, i) => beep(freq, 0.25, i * 0.12));

// Felt in a pocket or over loud music. iPhones don't let web apps do this.
export const buzz = () => { navigator.vibrate?.([220, 120, 220]); };

export const canSpeak = 'speechSynthesis' in window && 'SpeechSynthesisUtterance' in window;
// Says it out loud, for moves where you can't see the phone. The words are on screen too.
export function say(text) {
  if (!canSpeak || !state.me.voice) return false;
  speechSynthesis.cancel();
  const words = new SpeechSynthesisUtterance(text);
  words.lang = 'en-GB';
  speechSynthesis.speak(words);
  return true;
}
export const hush = () => { if (canSpeak) speechSynthesis.cancel(); };

/* `wanted` is the choice. The button only says it is on while the phone has really granted it. */
let lock = null, wanted = false, on = false;
async function hold() {
  try {
    lock = await navigator.wakeLock.request('screen');
    lock.addEventListener('release', () => { on = false; paint(); });
    on = true;
  } catch {
    on = false;
  }
  paint();
  return on;
}
function paint() {
  $('wakelock-label').textContent = on ? 'Staying awake' : 'Stay awake';
  $('btn-wakelock').setAttribute('aria-pressed', on);
}
// Without this the screen turns off in the first rest.
export async function stayAwake() {
  if (on) return;
  wanted = 'wakeLock' in navigator && await hold();
  if (!wanted) toast('Set your screen to stay on, so it keeps playing');
}
export function letSleep() {
  wanted = false;
  lock?.release().catch(() => {});
}
actions.toggleAwake = async () => {
  if (on) { letSleep(); return toast('Screen can turn off again'); }
  wanted = 'wakeLock' in navigator && await hold();
  toast(wanted ? 'Screen will stay on' : "This browser can't keep the screen on");
};
// Phones drop it when you switch apps, so ask again on return.
document.addEventListener('visibilitychange', () => { if (!document.hidden && wanted && !on) hold(); });

// Calls back with the whole seconds that have really passed, also after the phone was asleep.
export function everySecond(fn) {
  let at = Date.now();
  return setInterval(() => {
    const n = Math.floor((Date.now() - at) / 1000);
    if (n < 0) at = Date.now(); // the clock was changed
    if (n < 1) return;
    at += n * 1000;
    fn(n);
  }, 200);
}
// For steps that lead you: a locked phone doesn't rush through the ones it missed.
export const GAP = 2;
export const eachAwake = step => n => { for (let i = n > GAP ? 1 : n; i > 0; i--) step(); };
export const mmss = sec => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
