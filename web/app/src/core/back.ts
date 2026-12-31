// The phone's back button. Each thing on top of Today adds one step to the browser's history,
// so Back closes the top one. On Today with nothing open, main.ts decides what happens.
let layers = () => 0, closeTop = () => {}, moving: any = 0, waiting = false;
const steps = () => history.state?.steps || 0;

// Call after anything opens or closes. It waits a moment, because one tap can close one thing and open another.
export function backChanged() {
  if (waiting) return;
  waiting = true;
  setTimeout(() => { waiting = false; settle(); });
}
// A page that reloads just as something opens can end up lower in the history than its steps say. Counting back from there would
// leave the app, so where the browser can name its own pages, go to the right one by name. It only names pages of this app.
function goBack(extra: number) {
  const { navigation } = window as any, at = navigation?.currentEntry?.index;
  if (!(at >= 0)) return history.go(-extra);
  if (at === 0) { // nothing of ours is below, so only the count was wrong
    history.replaceState({ steps: layers() }, '');
    clearTimeout(moving);
    moving = 0;
    return;
  }
  const { committed, finished } = navigation.traverseTo(navigation.entries()[Math.max(0, at - extra)].key);
  for (const done of [committed, finished]) done.catch(() => {}); // something else moved first, and that says so itself
}
function settle() {
  if (moving) return; // carries on when the browser has moved
  const extra = steps() - layers();
  if (extra > 0) {
    moving = setTimeout(() => { moving = 0; }, 1000); // in case it never says so
    goBack(extra);
  } else for (let n = steps() + 1; n <= layers(); n++) history.pushState({ steps: n }, '');
}
export function startBack(count: () => number, close: () => void) {
  layers = count;
  closeTop = close;
  history.scrollRestoration = 'manual';
  addEventListener('popstate', () => {
    if (moving) { clearTimeout(moving); moving = 0; }
    else for (let n = layers() - steps(); n > 0; n--) closeTop();
    backChanged();
  });
  backChanged(); // after a reload nothing is open, so old steps go
}
