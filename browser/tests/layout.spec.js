// Nothing may stick out at the side, on small phones, large ones and with the phone's largest text.
import { expect, next, tab, tap, test } from '../fitplate.js';

const out = page => page.evaluate(() => {
  const wide = document.documentElement.clientWidth;
  if (document.documentElement.scrollWidth <= wide) return [];
  return [...document.querySelectorAll('#app *, #sheets *')].filter(el => { const r = el.getBoundingClientRect(); return r.width && (r.right > wide + 1 || r.left < -1); }).slice(0, 5).map(el => `${el.tagName}.${el.className}: ${el.textContent.trim().slice(0, 40)}`);
});

for (const [width, height, text] of [[320, 568, 100], [320, 568, 200], [390, 844, 100], [390, 844, 200], [1280, 800, 100]]) {
  test(`${width} wide with ${text}% text`, async ({ ama, kofi, server, open }) => {
    server.run('partner', 'link', '-log-for-each-other', ama.email, kofi.email);
    await ama.did(4, 'A', { goblet_squat: [20, 12, 10] });
    await ama.did(2, 'B', { rdl: [9, 11, 10] });
    const page = await open(ama, { viewport: { width, height }, before: p => p.addInitScript(size => {
      if (size > 100) new MutationObserver(() => { const root = document.documentElement; if (root && root.style.fontSize !== `${16 * size / 100}px`) { root.style.fontSize = `${16 * size / 100}px`; root.classList.add('large-text'); } }).observe(document, { childList: true, subtree: true });
    }, text) });
    const fits = async where => expect(await out(page), where).toEqual([]);
    const close = async () => { await page.keyboard.press('Escape'); await expect(page.getByRole('dialog')).toBeHidden(); };
    await fits('before a workout');
    for (const name of ['Your account', /^Standard workouts/, 'Change exercises', /^Muscles worked/, /^Countdown times/]) {
      await page.getByRole('button', { name }).first().click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await fits(String(name));
      await close();
    }
    await tab(page, 'Progress');
    await fits('Progress');
    await page.getByRole('button', { name: 'Add one' }).click();
    await fits('Adding a workout');
    await close();
    await tab(page, 'Workout');
    await tap(page, 'Start workout');
    await fits('an exercise');
    await next(page, /Set 1 done/);
    await fits('a rest');
    await page.getByRole('button', { name: 'Follow along' }).click();
    await fits('following along');
  });
}
