// What is on the screen, as plain facts: which page, which sheets, a question, a message. How they look is up to the screens.
import { tick } from 'svelte';
import { backChanged } from './back';
import { reducedMotion } from './words';

export type Tab = 'today' | 'workout' | 'recovery' | 'meals' | 'market' | 'progress';
export interface Sheet { id: string; title: string; close: string; pop: boolean; tone?: string; onClose?: () => void }
export interface Question { title: string; body: string; yes?: string; no: string; danger?: boolean; onYes?: () => void; onNo?: () => void }

export const ui = $state<{ tab: Tab; toast: string; sheets: Sheet[]; question: Question | null }>({ tab: 'today', toast: '', sheets: [], question: null });

export const toTop = () => { tick().then(() => scrollTo({ top: 0, behavior: 'auto' })); };
export function bring(find: string, where: ScrollLogicalPosition = 'nearest') {
  tick().then(() => document.querySelector(find)?.scrollIntoView({ block: where, behavior: reducedMotion ? 'auto' : 'smooth' }));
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
export function openSheet(id: string, { title, close = 'Close', pop = false, tone, onClose }: { title: string; close?: string; pop?: boolean; tone?: string; onClose?: () => void }) {
  ui.sheets = [...ui.sheets.filter(s => s.id !== id), { id, title, close, pop, tone, onClose }];
  backChanged();
}
export function nameSheet(id: string, title: string) {
  const sheet = ui.sheets.find(s => s.id === id);
  if (sheet) sheet.title = title;
}
export function closeSheet(id: string) {
  const sheet = ui.sheets.find(s => s.id === id);
  if (!sheet) return;
  ui.sheets = ui.sheets.filter(s => s.id !== id);
  backChanged();
  sheet.onClose?.();
}
export function closeTopSheet() {
  if (ui.question) answer(false);
  else if (ui.sheets.length) closeSheet(ui.sheets.at(-1)!.id);
}
export const closeAll = () => { ui.sheets = []; ui.question = null; };
// Leave out `yes` when there is only one thing to tap.
export function ask(question: Question) {
  ui.question = question;
  backChanged();
}
export function answer(ok: boolean) {
  const asked = ui.question;
  ui.question = null;
  backChanged();
  (ok ? asked?.onYes : asked?.onNo)?.();
}
