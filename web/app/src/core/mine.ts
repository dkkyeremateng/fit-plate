// Your own pictures of meals, and the drawings made from them. sw.js keeps them on this phone once they were fetched, so a meal of yours shows as quickly as one of ours, and without a connection.
import { slow } from '../figures/pictures.svelte';

const MINE = 'mine'; // the same name as in sw.js
const held = new Map<string, HTMLImageElement>(); // while the app has an image, a page shows it without waiting
let last = '';
// The ones that may show: fetched ahead, and the others go. Not fetched on a slow connection, then a page does it when it needs one.
export async function holdPictures(list: string[]) {
  const wanted = new Set(list), key = [...wanted].sort().join();
  if (key === last) return;
  last = key;
  for (const url of held.keys()) if (!wanted.has(url)) held.delete(url);
  const kept = await onPhone();
  for (const url of kept) if (!wanted.has(url)) await (await caches.open(MINE)).delete(url);
  for (const url of wanted) {
    if (key !== last) return; // there is a newer list
    if (held.has(url) || slow() && !kept.has(url)) continue;
    const image = new Image();
    held.set(url, image);
    image.onerror = () => { held.delete(url); last = ''; }; // the next time
    image.src = url;
  }
}
async function onPhone(): Promise<Set<string>> {
  try { return new Set((await (await caches.open(MINE)).keys()).map(({ url }) => url.slice(location.origin.length))); } catch { return new Set(); } // a browser without this
}
export async function dropMine() {
  last = '';
  held.clear();
  if ('caches' in window) await caches.delete(MINE);
}
