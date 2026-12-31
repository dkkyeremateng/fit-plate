// The rule on its own, against the examples every app must pass. No page and no server.
import { expect, test } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { leansOn, restedNow, suits } from '../../web/app/src/core/rested.ts';

const read = file => JSON.parse(readFileSync(new URL(`../../internal/training/${file}`, import.meta.url), 'utf8'));
const { cases, default: usual } = read('testdata/recovery.json'), { exercises, muscles } = read('catalogue.json');
const worked = id => exercises.find(e => e.id === id).muscles, iso = at => new Date(at).toISOString().replace('.000', '');

for (const { name, want, ...given } of cases) test(name, () => {
  const { now, timezone: zone, next, workouts = [], earlier, days = [] } = { ...usual, ...given };
  const all = restedNow({
    now: Date.parse(now), zone, muscles: muscles.map(m => m.id), worked, days,
    workouts: [
      ...workouts.map(({ sets, ...w }) => ({ ...w, exercises: Object.entries(sets).map(([exercise_id, n]) => ({ exercise_id, sets: Array(n).fill({}) })) })),
      ...Array.from({ length: earlier?.count || 0 }, (_, i) => ({ performed_on: new Date(Date.parse(earlier.last) - i * 864e5).toISOString().slice(0, 10), exercises: [] }))
    ]
  });
  const got = Object.fromEntries(Object.values(all).filter(m => m.state !== 'ready').map(m => [m.id, { state: m.state, ready_at: iso(m.ready), share: +m.share.toFixed(3), sets: m.sets, ...(m.sore && { sore: m.sore }) }]));
  expect(got).toEqual(want.muscles); // the muscles an example leaves out are ready
  const uses = leansOn(Object.entries(next).map(([id, sets]) => ({ muscles: worked(id), sets })));
  const { from, muscles: about, ...rest } = suits(all, uses, days.find(d => d.logged_on === new Date(now).toLocaleDateString('en-CA', { timeZone: zone })));
  expect({ ...rest, ...(from && { from: iso(from) }), ...(about.length && { muscles: [...about].sort() }) }).toEqual({ ...want.suits, ...(want.suits.muscles && { muscles: [...want.suits.muscles].sort() }) });
});
