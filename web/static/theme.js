// Runs before the first paint, so a dark page never flashes white. The choice itself is in the app: web/app/src/core/theme.svelte.ts.
(() => {
  let look = null;
  try { look = localStorage.getItem('fitplate:theme'); } catch { /* go by the phone */ }
  const dark = look === 'dark' || look !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches, root = document.documentElement.dataset;
  root.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#17382B' : '#12372A';

  // The screen while the app opens. The app takes it away: web/app/src/shell/splash.ts.
  if (!navigator.serviceWorker || !navigator.serviceWorker.controller) root.first = ''; // the app isn't on this phone yet
  // The app couldn't be fetched or started, so nothing else can say so.
  addEventListener('error', event => {
    const fetched = !(event.target instanceof HTMLScriptElement), splash = document.querySelector('#splash div');
    if (document.getElementById('app') || !splash || splash.querySelector('button') || fetched && !(event instanceof ErrorEvent)) return;
    const old = event.error instanceof SyntaxError, [title, words] = [splash.querySelector('p'), splash.querySelector('small')];
    root.first = '';
    title.textContent = "FitPlate couldn't open";
    words.textContent = old ? 'Update your browser or your phone, then try again.' : fetched ? 'Something went wrong on our side. Nothing is lost.' : 'Check your connection, then try again.';
    splash.querySelector('.bar').remove();
    words.after(Object.assign(document.createElement('button'), { type: 'button', textContent: 'Try again', onclick() { location.reload(); } }));
  }, true);
})();
