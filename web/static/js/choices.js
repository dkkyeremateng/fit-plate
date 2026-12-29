// What you said about an exercise: never show it, or a note to yourself. Only you get to see these.
import { call, why } from './api.js';
import { state, saveCopies } from './store.js';
import { sync } from './sync.js';
import { $, act, actions, ask, button, closeSheet, esc, toast } from './ui.js';
import { known } from './session.js';
import { app } from './hub.js';

const redraws = [];
export const onChoice = fn => redraws.push(fn); // gets { id, hidden, replaced } after one is hidden or shown again

const noteOf = id => state.said.find(c => c.exercise_id === id)?.note || '';
export const noteHTML = id => noteOf(id) ? `<p class="note info own-note"><b>Your note:</b> ${esc(noteOf(id))}</p>` : '';

let writing = null; // { id, text }
let redrawSheet = () => {};
export const stopWriting = () => { writing = null; };
// Under the demo. `redraw` draws that sheet again.
export function choicesHTML(ex, redraw) {
  redrawSheet = redraw;
  if (writing?.id === ex.id) return `
    <form ${act('saveNote')} class="stack" style="gap:12px"><label class="field-l">Your note<textarea id="note-text" data-oninput="typeNote" rows="3" maxlength="200" class="input">${esc(writing.text)}</textarea></label>
      <p class="sm muted">Only you see this. It shows when you do the exercise.</p>
      <div class="pair">${button('Cancel', act('dropNote'), 'quiet')}<button type="submit" class="btn">Save note</button></div></form>`;
  return `${noteHTML(ex.id)}<div class="pair">${button(noteOf(ex.id) ? 'Change note' : 'Add a note', act('writeNote', ex.id), 'quiet')}${button('Never show me this', act('hideExercise', ex.id), 'quiet')}</div>`;
}
actions.writeNote = id => { writing = { id, text: noteOf(id) }; redrawSheet(); $('note-text')?.focus(); };
actions.typeNote = field => { writing.text = field.value; };
actions.dropNote = () => { stopWriting(); redrawSheet(); };

async function send(id, change) {
  const answer = await call('PATCH', `/v1/me/exercises/${id}`, change);
  const { exercise } = answer;
  state.said = [...state.said.filter(c => c.exercise_id !== id), ...(exercise.hidden || exercise.note ? [exercise] : [])];
  if ('hidden' in change) state.stale = true;
  saveCopies();
  return answer;
}
actions.saveNote = async form => {
  const go = form.querySelector('[type=submit]'), { id, text } = writing;
  if (go.disabled) return;
  go.disabled = true;
  try { await send(id, { note: text }); } catch (error) { go.disabled = false; return toast(error.fields?.[0]?.message || why(error)); }
  if (writing?.id === id) stopWriting();
  redrawSheet();
  app.render();
  toast(text.trim() ? 'Note saved' : 'Note removed');
};

async function setHidden(id, hidden) {
  let answer;
  try { answer = await send(id, { hidden }); } catch (error) { return toast(why(error)); }
  const { replaced } = answer;
  closeSheet('watch');
  redraws.forEach(fn => fn({ id, hidden, replaced }));
  toast(!hidden ? `${known(id).name} can be in swaps and new workouts again` : replaced.length ? `${known(replaced[0].use).name} takes its place` : `You won't see ${known(id).name} again`);
  await sync();
  app.render();
}
actions.hideExercise = id => {
  const now = state.training.solo.workouts.some(w => w.exercises.some(x => x.exercise_id === id));
  ask({
    title: `Never show ${known(id).name}?`, yes: 'Never show it', no: 'Keep it', onYes: () => setHidden(id, true),
    body: `${now ? 'Another exercise takes its place in your workouts.' : "It won't be in swaps or new workouts."} Your history stays. You can bring it back under Your plan.`
  });
};
actions.showExercise = id => setHidden(id, false);
// For the plan sheet, beside the other things to leave out.
export function hiddenHTML() {
  const list = state.said.filter(c => c.hidden).map(c => known(c.exercise_id));
  return list.length ? `<div><p class="b">Never shown</p><ul class="rule">${list.map(ex => `<li class="split hidden-ex"><span>${esc(ex.name)}</span><button type="button" ${act('showExercise', ex.id)} aria-label="Show ${esc(ex.name)} again" class="link">Show again</button></li>`).join('')}</ul></div>` : '';
}
