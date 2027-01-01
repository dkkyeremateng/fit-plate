// Pictures of meals that wait to be sent. localStorage is too small for them, so they have a small database of their own.
const NAME = 'fitplate-pictures';
async function run<T>(mode: IDBTransactionMode, work: (all: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((done, fail) => {
    const open = indexedDB.open(NAME, 1);
    open.onupgradeneeded = () => open.result.createObjectStore('waiting');
    open.onsuccess = () => done(open.result);
    open.onerror = () => fail(open.error);
  });
  try {
    return await new Promise<T>((done, fail) => {
      const change = db.transaction('waiting', mode), ask = work(change.objectStore('waiting'));
      change.oncomplete = () => done(ask.result);
      change.onerror = change.onabort = () => fail(change.error);
    });
  } finally { db.close(); }
}
// Each picture has its own place, so a new one never goes missing while the one before it is being sent. Older marks are only 'add'.
export const placeOf = (id: string, mark: string) => mark.startsWith('add:') ? mark.slice(4) : id;
export const isPicture = (mark?: string) => !!mark?.startsWith('add');
// Kept as plain bytes: Safari has lost Blobs from its database before.
export const keepPicture = async (id: string, picture: Blob) => { const bytes = await picture.arrayBuffer(); await run('readwrite', all => all.put(bytes, id)); };
export const pictureOf = async (id: string) => { const bytes = await run<ArrayBuffer | undefined>('readonly', all => all.get(id)); return bytes ? new Blob([bytes], { type: 'image/jpeg' }) : null; };
export const dropPicture = async (id: string) => { await run('readwrite', all => all.delete(id)); };
// Someone else on this phone may have pictures waiting too, so only these go.
export const dropPictures = async (places: string[]) => { for (const place of places) await dropPicture(place); };

const MOST = 200 * 1024, SIDE = 900;
// Makes a picture small enough to send. Drawing it again also leaves out where and when it was taken.
export async function shrink(file: Blob): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try { return await redraw(url); } finally { URL.revokeObjectURL(url); }
}
// The picture that shows at an address. One that waits to be sent can only be read by showing it: the page may not fetch those.
export async function pictureAt(url: string): Promise<Blob> {
  if (url.startsWith('blob:')) return redraw(url);
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`The picture could not be fetched: ${answer.status}`);
  return answer.blob();
}
async function redraw(url: string): Promise<Blob> {
  const image = new Image();
  image.src = url;
  await image.decode();
  for (let side = SIDE, grade = 0.8; ; side *= 0.8, grade = Math.max(0.5, grade - 0.1)) {
    const by = Math.min(1, side / Math.max(image.naturalWidth, image.naturalHeight)), canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.naturalWidth * by));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * by));
    const pen = canvas.getContext('2d')!;
    pen.fillStyle = '#fff';
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    const small = await new Promise<Blob | null>(done => canvas.toBlob(done, 'image/jpeg', grade));
    if (!small) throw new Error('The picture could not be drawn');
    if (small.size <= MOST || side < 300) return small;
  }
}
