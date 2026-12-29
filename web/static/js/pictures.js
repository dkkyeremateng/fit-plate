// The exercise pictures. A page always starts with the drawing, which is part of the app. The picture takes its place
// once it is on the phone. On a slow connection only pictures the phone already has are used.
import { PICTURES } from './picture-list.js';

const COLS = 4;      // frames in a row of a sheet
const SHARP = 3.2;   // canvas dots per unit of the scene, about the size of the pictures themselves
const FADE = 0.35;   // share of each step spent fading into the next frame
const FLOOR = 140;   // where the feet stand, in the units of the drawings
const TOO_LONG = 6000, WAIT = 5 * 60000; // a picture that takes 6 s means a slow connection. Try again after 5 minutes
const KEPT = 'pictures'; // the same name as in sw.js

export const hasPicture = move => move in PICTURES;
export const isFlat = move => PICTURES[move].h < PICTURES[move].w * 0.5;

/* ---- Getting them ---- */
const got = {};           // file -> its image, once loaded
const asked = new Set();  // waiting or loading
let queue = [], loading = 0, slowUntil = 0, arrived = () => {};
export const onPicture = fn => { arrived = fn; };
const slow = () => {
  const c = navigator.connection; // iPhones don't have this. There, only the time a picture takes counts
  return !navigator.onLine || Date.now() < slowUntil || !!c?.saveData || /2g|3g/.test(c?.effectiveType || '');
};
const onPhone = async file => { try { return !!await (await caches.open(KEPT)).match(`/moves/${file}`); } catch { return false; } };

function ask(move, kind, first) {
  const file = PICTURES[move]?.[kind];
  if (!file || got[file]) return;
  const job = { kind, file };
  if (asked.has(file)) {
    if (first && queue.some(q => q.file === file)) queue = [job, ...queue.filter(q => q.file !== file)];
    return;
  }
  asked.add(file);
  if (first) queue.unshift(job); else queue.push(job);
  next();
}
async function next() {
  if (loading >= 2 || !queue.length) return;
  loading++;
  const { kind, file } = queue.shift();
  const image = !slow() || await onPhone(file) ? await load(file) : null;
  loading--;
  asked.delete(file); // one that didn't come is asked for again the next time a page needs it
  if (image) {
    got[file] = image;
    Object.keys(PICTURES).filter(m => PICTURES[m][kind] === file).forEach(m => arrived(m, kind)); // two moves can share one
  }
  next();
}
const load = file => new Promise(done => {
  const image = new Image();
  const timer = setTimeout(() => { slowUntil = Date.now() + WAIT; image.src = ''; done(null); }, TOO_LONG);
  image.onload = () => { clearTimeout(timer); done(image); };
  image.onerror = () => { clearTimeout(timer); done(null); };
  image.src = `/moves/${file}`;
});
export const sheetOf = move => got[PICTURES[move]?.sheet];
export const stillOf = move => got[PICTURES[move]?.still];
export const wantSheet = (move, first) => ask(move, 'sheet', first);
export const wantStill = move => ask(move, 'still', true);

/* ---- Showing them ---- */
// How big a move is drawn, so that any shape of picture stands on the floor and fits.
function place(move) {
  const { w, h } = PICTURES[move], tall = h > w * 1.2;
  const box = tall ? [20, 14, 200, 130] : isFlat(move) ? [14, 68, 212, 76] : [20, 34, 200, 110];
  const size = Math.min(172 / w, (FLOOR - box[1] - 4) / h);
  return { box, left: 120 - w * size / 2, top: FLOOR - h * size, wide: w * size, high: h * size };
}
export const sceneOf = move => place(move).box.join(' ');
export function pictureCanvas(move) {
  const [, , w, h] = place(move).box;
  return `<canvas data-rig data-picture="${move}" width="${w * SHARP}" height="${h * SHARP}" aria-hidden="true"></canvas>`;
}
// from and to are where a phase starts and ends: 0 is the start of the move and 1 its hardest point.
// Most pictures only show one side, so the other side is the same picture turned round.
export function drawPicture(canvas, { from, to, progress, side }) {
  const move = canvas.dataset.picture, { w, h, other } = PICTURES[move], { go, back } = side && other || PICTURES[move], sheet = sheetOf(move);
  const steps = to < from ? back : go, at = from === to ? from * (steps.length - 1) : progress * (steps.length - 1);
  const i = Math.min(Math.floor(at), Math.max(0, steps.length - 2)), second = steps[i + 1] ?? steps[i];
  const share = second === steps[i] ? 0 : Math.min(1, Math.max(0, (at - i - 0.5) / FADE + 0.5));
  const key = `${steps[i]},${second},${share.toFixed(2)},${side}`;
  if (canvas.dataset.shown === key) return;
  canvas.dataset.shown = key;
  const { box: [x, y, wide], ...spot } = place(move), ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (side && !other) ctx.setTransform(-SHARP, 0, 0, SHARP, wide * SHARP, 0); else ctx.scale(SHARP, SHARP);
  ctx.globalCompositeOperation = 'lighter'; // the two shares add up, so the figure never turns see-through
  for (const [frame, part] of [[steps[i], 1 - share], [second, share]]) {
    if (!part) continue;
    ctx.globalAlpha = part;
    ctx.drawImage(sheet, frame % COLS * w, Math.floor(frame / COLS) * h, w, h, spot.left - x, spot.top - y, spot.wide, spot.high);
  }
}
