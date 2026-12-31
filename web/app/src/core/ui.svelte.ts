// What is on the screen, as plain facts: which page, which sheets, a question, a message. How they look is up to the screens.
import { tick } from 'svelte';
import { backChanged } from './back';
import { reducedMotion } from './words';

export type Tab = 'today' | 'workout' | 'recovery' | 'meals' | 'market' | 'progress';
export interface Sheet { id: string; title: string; close: string; pop: boolean; tone?: string; onClose?: () => void; stay?: () => boolean }
// closes: Back, Escape or a tap beside it only closes the question, instead of saying no.
export interface Question { title: string; body: string; yes?: string; no: string; danger?: boolean; onYes?: () => void; onNo?: () => void; closes?: boolean }

export const ui = $state<{ tab: Tab; toast: string; sheets: Sheet[]; question: Question | null }>({ tab: 'today', toast: '', sheets: [], question: null });

export const toTop = () => { tick().then(() => scrollTo({ top: 0, behavior: 'auto' })); };
export function bring(find: string, where: ScrollLogicalPosition = 'nearest') {
  tick().then(() => document.querySelector(find)?.scrollIntoView({ block: where, behavior: reducedMotion ? 'auto' : 'smooth' }));
}
// Opens a sheet at one of its parts, just below its head. Without a glide: an iPhone stops one while the sheet still slides in.
export function startAt(id: string, part: string) {
  tick().then(() => {
    const sheet = document.getElementById(id), head = sheet?.querySelector<HTMLElement>('.sheet-head');
    let at = document.getElementById(part), y = 0;
    if (!sheet || !head || !at) return;
    for (; at && at !== sheet; at = at.offsetParent as HTMLElement | null) y += at.offsetTop;
    sheet.scrollTop = y - head.offsetHeight;
  });
}
export function openTab(tab: Tab) {
  if (isOpen('block')) closeSheet('block'); // it belongs to the page under it
  ui.tab = tab;
  backChanged();
  toTop();
  tick().then(() => document.getElementById('page-title')?.focus({ preventScroll: true }));
}

let toasting: any;
export function toast(words: string) {
  ui.toast = words;
  clearTimeout(toasting);
  toasting = setTimeout(() => { ui.toast = ''; }, Math.max(2400, words.length * 60));
}

/* Sheets: over the page, the newest on top, plus a question over everything. */
export const sheetOpen = () => ui.sheets.length > 0 || !!ui.question;
export const sheetCount = () => ui.sheets.length + (ui.question ? 1 : 0);
export const isOpen = (id: string) => ui.sheets.some(s => s.id === id);
export function openSheet(id: string, { title, close = 'Close', pop = false, tone, onClose, stay }: { title: string } & Partial<Omit<Sheet, 'id' | 'title'>>) {
  ui.sheets = [...ui.sheets.filter(s => s.id !== id), { id, title, close, pop, tone, onClose, stay }];
  backChanged();
}
export function nameSheet(id: string, title: string, close?: string) {
  const sheet = ui.sheets.find(s => s.id === id);
  if (sheet) Object.assign(sheet, { title, close: close || sheet.close });
}
export function closeSheet(id: string) {
  const sheet = ui.sheets.find(s => s.id === id);
  if (!sheet) return;
  ui.sheets = ui.sheets.filter(s => s.id !== id);
  backChanged();
  sheet.onClose?.();
}
export function closeTopSheet() {
  if (ui.question) answer(false, ui.question.closes);
  else if (ui.sheets.length) leaveSheet(ui.sheets.at(-1)!);
}
// Its own button, a tap next to it, Back or Escape. `stay` says true when it goes back a page or asks something first.
export function leaveSheet(sheet: Sheet) { if (sheet.stay?.()) backChanged(); else closeSheet(sheet.id); }
export const closeAll = () => { ui.sheets = []; ui.question = null; };
// Leave out `yes` when there is only one thing to tap.
export function ask(question: Question) {
  ui.question = question;
  backChanged();
}
export function answer(ok: boolean, closed = false) {
  const asked = ui.question;
  ui.question = null;
  backChanged();
  if (!closed) (ok ? asked?.onYes : asked?.onNo)?.();
}
