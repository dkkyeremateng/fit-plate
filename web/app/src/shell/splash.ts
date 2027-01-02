// The screen while the app opens. It is in index.html, so it shows before the app itself is here, and /theme.js says so when that fails.
// It stays while a new phone gets everything for the first time.
export function splash(busy: boolean) {
  const el = document.getElementById('splash'), root = document.documentElement.dataset;
  if (!el) return;
  if (busy) {
    root.first = '';
    delete root.slow; // these words wait a moment too
    setTimeout(() => { root.slow = ''; }, 800);
    el.querySelector('p')!.textContent = 'Getting your things';
  } else el.classList.toggle('quick', !('slow' in root)); // without words yet the page is simply there, else the ground fades and the words go first
  el.classList.toggle('gone', !busy);
}
