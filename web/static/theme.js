// Runs before the first paint, so a dark page never flashes white. The choice itself is in the app: web/app/src/core/theme.svelte.ts.
(() => {
  let look = null;
  try { look = localStorage.getItem('fitplate:theme'); } catch { /* go by the phone */ }
  const dark = look === 'dark' || look !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches, root = document.documentElement.dataset;
  root.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#17382B' : '#12372A';

  // The screen while the app opens. The app takes it away: web/app/src/shell/splash.ts.
  if (!navigator.serviceWorker || !navigator.serviceWorker.controller) root.first = ''; // the app isn't on this phone yet
  // It is, so it starts in a moment. Nothing is drawn before that, and a reload goes from one page straight to the next, with the pictures of the meals.
  // Only the parser can add a script that the page waits for.
  else if (location.pathname === '/') document.write(['/food/dishes.js', '/food/foods.js', '/build/app.js'].map(file => `<script type="module" src="${file}" blocking="render"><\/script>`).join(''));
  setTimeout(() => { root.slow = ''; }, 800); // now it needs words. Without a fade: Safari only starts those once everything has loaded
  // The app couldn't be fetched or started, so nothing else can say so.
  addEventListener('error', event => {
    const fetched = !(event.target instanceof HTMLScriptElement && /app\.js/.test(event.target.src)), splash = document.querySelector('#splash div');
    if (document.getElementById('app') || !splash || splash.querySelector('button') || fetched && !(event instanceof ErrorEvent)) return;
    const old = event.error instanceof SyntaxError, [title, words] = [splash.querySelector('p'), splash.querySelector('small')];
    root.first = root.slow = '';
    title.textContent = "FitPlate couldn't open";
    words.textContent = old ? 'Update your browser or your phone, then try again.' : fetched ? 'Something went wrong on our side. Nothing is lost.' : 'Check your connection, then try again.';
    splash.querySelector('.bar').remove();
    words.after(Object.assign(document.createElement('button'), { type: 'button', textContent: 'Try again', onclick() { location.reload(); } }));
  }, true);
})();
