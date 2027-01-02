// The screen while the app opens. It is in index.html, so it shows before the app itself is here, and /theme.js says so when that fails.
// It stays while a new phone gets everything for the first time.
export function splash(busy: boolean) {
  const el = document.getElementById('splash');
  if (!el) return;
  if (busy) {
    document.documentElement.dataset.first = '';
    el.querySelector('p')!.textContent = 'Getting your things';
  }
  el.classList.toggle('gone', !busy);
}
