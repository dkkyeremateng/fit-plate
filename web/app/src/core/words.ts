// Small words and numbers every part uses.
export const plural = (n: number, word: string, many = `${word}s`) => `${n} ${n === 1 ? word : many}`;
export const listWords = (list: string[]) => list.length < 2 ? list.join('') : `${list.slice(0, -1).join(', ')} and ${list.at(-1)}`;
export const lower = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);
export const upper = (words: string) => words.charAt(0).toUpperCase() + words.slice(1);
export const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
// A name can have up to 40 letters. This is as much of it as fits on a tab or under a picture, cut at a word where there is one.
export function shortName(name: string, most = 14) {
  if (name.length <= most) return name;
  const cut = name.slice(0, most + 1), at = cut.lastIndexOf(' ');
  return at >= 3 ? cut.slice(0, at) : `${name.slice(0, most - 1)}…`;
}
export const initial = (name: string) => [...name][0]?.toUpperCase() || '';
export const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
// What someone typed as a number, with a comma or a point for the decimals. Null when it is empty, NaN when it isn't one number.
export function readNumber(typed: string, whole = false): number | null {
  const text = typed.replace(/\s/g, '');
  if (!text) return null;
  if (whole && /^\d{1,3}([.,]\d{3})+$/.test(text)) return +text.replace(/[.,]/g, ''); // 1,200 calories
  return /^(\d+([.,]\d*)?|[.,]\d+)$/.test(text) ? +text.replace(',', '.') : NaN;
}
