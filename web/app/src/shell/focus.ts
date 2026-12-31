// While a sheet or a question is open, moving around with a keyboard stays inside it. When it closes, the focus goes back to where it was.
const inside = (box: Element) => [...box.querySelectorAll<HTMLElement>('a[href], button, input, textarea, select, summary')].filter(el => el.offsetParent && !(el as HTMLButtonElement).disabled);
export const holdFocus = (first: string) => (box: HTMLElement) => {
  const from = document.activeElement as HTMLElement | null;
  box.querySelector<HTMLElement>(first)?.focus();
  const keep = (event: KeyboardEvent) => {
    if (event.key !== 'Tab') return;
    const items = inside(box), edge = event.shiftKey ? items[0] : items.at(-1);
    if (document.activeElement !== edge && box.contains(document.activeElement)) return;
    event.preventDefault();
    (event.shiftKey ? items.at(-1) : items[0])?.focus();
  };
  box.addEventListener('keydown', keep);
  return () => {
    box.removeEventListener('keydown', keep);
    if (document.activeElement && document.activeElement !== document.body && !box.contains(document.activeElement)) return; // something else took it
    const under = [...document.querySelectorAll('.sheet')].filter(s => s !== box).at(-1);
    if (from?.isConnected && (!under || under.contains(from))) from.focus({ preventScroll: true });
    else under?.querySelector<HTMLElement>('.sheet-head .link')?.focus({ preventScroll: true });
  };
};
