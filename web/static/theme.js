// Runs before the first paint, so a dark page never flashes white. The choice itself is in the app: web/app/src/core/theme.svelte.ts.
(() => {
  let look = null;
  try { look = localStorage.getItem('fitplate:theme'); } catch { /* go by the phone */ }
  const dark = look === 'dark' || look !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches;
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]').content = dark ? '#17382B' : '#12372A';
})();
