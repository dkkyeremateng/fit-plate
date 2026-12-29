// Text follows the size chosen in the phone's settings. Every font size is in rem, so only the root has to change.
// Android does that by itself, because of the text-scale tag in index.html. An iPhone only says how big its own text would be.
const root = document.documentElement, USUAL = 17; // an iPhone's text before anyone changes the setting, in px
function follow() {
  if (CSS.supports('-webkit-touch-callout', 'none') && CSS.supports('font', '-apple-system-body')) {
    const probe = document.createElement('i');
    probe.style.font = '-apple-system-body';
    document.body.append(probe);
    const scale = Math.min(2, Math.max(1, parseFloat(getComputedStyle(probe).fontSize) / USUAL));
    probe.remove();
    root.style.fontSize = scale > 1 ? `${scale * 100}%` : '';
  }
  root.classList.toggle('large-text', parseFloat(getComputedStyle(root).fontSize) >= 20); // some rows need another shape then
}
follow();
document.addEventListener('visibilitychange', () => { if (!document.hidden) follow(); });
