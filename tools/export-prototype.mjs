// Reads the exercise data, the progression rules and the plan rules out of the prototype, so nothing is copied by hand.
// Writes the catalogue the API serves, and test cases worked out by the prototype's own code.
//   node tools/export-prototype.mjs ../fitplate-gh-premium.html
import { readFileSync, writeFileSync } from 'node:fs';

const src = readFileSync(process.argv[2], 'utf8');
// Takes one top-level statement, from its first words to the line that closes it at the same depth.
function take(start) {
  const at = src.indexOf(`    ${start}`);
  if (at < 0) throw new Error(`not found: ${start}`);
  const lines = src.slice(at).split('\n');
  if (/;\s*(\/\/.*)?$/.test(lines[0])) return lines[0];
  const end = lines.findIndex((l, i) => i > 0 && /^    [\]})]/.test(l));
  return lines.slice(0, end + 1).join('\n');
}
const code = ['const WORKOUT_TEMPLATES =', 'const EXTRA_EXERCISES =', 'const EQUIPMENT =', 'const EXERCISE_FACTS =', 'const LIBRARY =', 'LIBRARY.forEach(', 'const ONE_DUMBBELL =', "LIBRARY.find(e => e.id === 'lateral_raise')",
  'const ALTERNATIVES =', 'const HARDER =', 'const WARM_UP =', 'const COOL_DOWN =', 'const COOL_DOWN_SEC =', 'function coolFor(', 'const WEIGHT_STEP =', 'const HOME_PLATES =', 'function plateLoads(', 'const hasGear =', 'const listWords =', 'const gearWords =', 'const exerciseById =',
  'const EASY_JUMP =', 'const extraReps =', 'const goalOf =', 'const mostReps =', 'const amount =', 'function stepWeight(', 'const fitWeight =', 'const wasHeld =', 'function nextStep(', 'function setTarget(', 'function carryOn(', 'function setNext(',
  'const sessionsWith =', 'const feltIn =', 'function easierFor(', 'const strength =', 'const strongest =', 'const loggedSets =', 'const secondsFor =', 'const minutesFor =',
  'const GOALS =', 'const MOVE_ORDER =', 'const MOST_EXERCISES =', 'function tune(', 'const MUSCLES =', 'const MUSCLE_SETS =', 'function musclesOf(', 'const jitter =', 'const slotsOf =', 'const planBefore =', 'function makePlan(', 'function shorterWays(', 'function pairScore(', 'function pairPlaces(', 'function checkPlan('].map(take).join('\n')
  // The drawings list the muscles each move works.
  + src.slice(src.indexOf('    // Each demo is a jointed figure.'), src.indexOf('\n', src.indexOf('    const DEMO_VARIANTS =')));

const run = new Function(`
  let state = {}, own = [];
  const weightsFor = () => own;
  const setsOf = (p, wk = 'A') => state.rows[wk];
  ${code}

  let seed = 20261228;
  // The high digits, because the low ones of a generator like this repeat after a few turns.
  const rand = n => Math.floor((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 2 ** 32 * n);
  const pick = list => list[rand(list.length)];

  const catalogue = {
    equipment: Object.entries(EQUIPMENT).map(([id, e]) => ({ id, name: e.name, short_name: e.short, phrase: e.word })),
    muscles: Object.entries(MUSCLES).map(([id, [name]]) => ({ id, name })),
    exercises: LIBRARY.map(e => ({
      id: e.id, name: e.name, movement: e.group, level: e.level, equipment: e.gear, leave_out_tags: e.tags, unit: e.unit === 'sec' ? 'seconds' : 'reps',
      per_side: e.unit.includes('/') ? e.unit.split('/')[1] : '', is_bodyweight: !!e.isBodyweight, one_dumbbell: ONE_DUMBBELL.includes(e.id),
      default_sets: e.sets, rep_min: e.repMin, rep_max: e.repMax, rest_sec: e.restSec, default_weight_kg: e.defaultWeight, keeps_own_reps: !!e.ownReps, gentle: !!e.gentle, tip: e.tip, muscles: musclesOf(e.id)
    })),
    workouts: ['A', 'B'].map(label => ({ label, exercises: WORKOUT_TEMPLATES[label].exercises.map(e => e.id) })),
    alternatives: Object.fromEntries(Object.entries(ALTERNATIVES).map(([id, list]) => [id, list.map(([to, reason]) => ({ exercise_id: to, reason }))])),
    harder: HARDER,
    warm_up: WARM_UP.map(m => ({ move: m.move, name: m.name, seconds: m.sec, leave_out_tag: m.tag || '', tip: m.tip })),
    cool_down: COOL_DOWN.map(m => ({ move: m.move, name: m.name, seconds: m.sec, per_side: m.side || '', muscle: m.muscle, leave_out_tag: m.tag || '', tip: m.tip }))
  };

  const HOME = plateLoads(HOME_PLATES).map(l => l.weight);
  const GEAR = [HOME, [], [2.5, 5, 7.5, 10, 12.5, 15], [5, 10, 20], [8, 12, 16, 24], [10]];
  const plates = [HOME_PLATES, { bar: 1, perEnd: 2, plates: [[5, 4], [2.5, 8], [1.25, 4]] }, { bar: 2, perEnd: 3, plates: [[2, 3], [1, 12]] }, { bar: 0.5, perEnd: 4, plates: [[1.25, 2]] }]
    .map(p => ({ plates: { bar_kg: p.bar, max_per_end: p.perEnd, plates: p.plates.map(([kg, quantity]) => ({ plate_kg: kg, quantity })) }, loads: plateLoads(p).map(l => ({ weight_kg: l.weight, end: l.end })) }));

  // Several workouts in a row for one lift, each with every planned set logged. After each: the target, and any easier one on offer.
  const shape = rows => rows.map(r => ({ weight_kg: r.weight, reps: r.reps }));
  const histories = [];
  for (let n = 0; n < 1200; n++) {
    const ex = pick(LIBRARY);
    own = ex.gear.includes('kettlebell') ? pick([[], [8, 12, 16, 24]]) : pick(GEAR);
    const start = ex.isBodyweight ? 0 : fitWeight(ex.defaultWeight, 'A', ex);
    state = { sessions: [], keptTarget: { A: {} }, rows: { A: { [ex.id]: Array.from({ length: ex.sets }, () => ({ weight: start, reps: ex.repMin, goal: ex.repMin, done: false })) }, B: {} } };
    const steps = [];
    for (let w = 0, most = 2 + rand(6); w < most; w++) {
      const rows = setsOf('A')[ex.id], mood = rand(5), felt = pick(['', '', '', 'easy', 'good', 'hard', 'hard']);
      rows.forEach(r => {
        r.reps = Math.max(1, mood === 0 ? ex.repMin - 1 - rand(3) : mood === 1 ? r.reps : mood === 2 ? ex.repMax + rand(4) : mood === 3 ? (ex.isBodyweight ? goalOf(ex, rows) : ex.repMax) : ex.repMin + rand(ex.repMax - ex.repMin + 1));
        if (!ex.isBodyweight && rand(12) === 0) r.weight = stepWeight(r.weight, pick([1, -1]), 'A', ex) || r.weight;
        r.done = true;
      });
      if (felt) rows[0].felt = felt;
      const goal = goalOf(ex, rows), logged = rows.map(r => ({ weight_kg: ex.isBodyweight ? null : r.weight, reps: r.reps, target_reps: ex.isBodyweight ? goal : ex.repMin }));
      const session = { id: 's' + w, sets: logged.map((s, i) => ({ person: 'A', exercise: ex.id, set: i + 1, weight: s.weight_kg, reps: s.reps, min: s.target_reps })), felt: felt ? [{ person: 'A', exercise: ex.id, felt }] : [], ups: [], holds: [] };
      carryOn(ex, 'A', session, 'A');
      state.sessions.push(session);
      const easier = easierFor(ex, 'A'), step = { felt, sets: logged, next: shape(setsOf('A')[ex.id]), goal: goalOf(ex, setsOf('A')[ex.id]), increased: session.ups.length > 0, held: session.holds.length > 0, easier: easier ? { weight_kg: easier.weight, reps: easier.reps } : null, answer: '' };
      if (easier && rand(3)) {
        step.answer = pick(['accepted', 'declined']);
        if (step.answer === 'accepted') setTarget(ex, 'A', () => ({ weight: easier.weight, reps: easier.reps, goal: easier.reps }));
        state.keptTarget.A[ex.id] = session.id;
      }
      steps.push(step);
    }
    histories.push({ exercise_id: ex.id, weights_kg: own, start_kg: start, workouts: steps });
  }
  const minutes = ['A', 'B'].map(l => ({ label: l, minutes: minutesFor(WORKOUT_TEMPLATES[l].exercises) }));

  // Plans from random answers, equipment and current workouts.
  const GOAL_IDS = { strength: 'get_stronger', lose: 'lose_weight', fit: 'stay_fit' };
  const some = list => list.filter(() => rand(2)), plans = [];
  for (let n = 0; n < 1500; n++) {
    const answers = () => ({ goal: pick(Object.keys(GOALS)), level: rand(3), minutes: pick([15, 30, 45, 60]), days: pick([2, 3, 4]), avoid: rand(3) ? [] : some(['lunge', 'overhead', 'floor']) });
    state = { me: 'A', plans: { A: null }, equipment: { A: some(Object.keys(EQUIPMENT)) }, planGear: { A: ['dumbbells', 'chair'] }, planInputs: { A: answers() }, neverShow: { A: [] }, sessions: [] };
    if (rand(2)) { // someone who already has a plan, and may since have changed their equipment
      const own = makePlan('A', rand(3));
      if (!checkPlan(own).length) {
        Object.assign(state, { plans: { A: own }, planGear: { A: own.equipment }, planInputs: { A: rand(2) ? answers() : state.planInputs.A } });
        state.equipment.A = rand(3) ? own.equipment.filter(() => rand(4)) : some(Object.keys(EQUIPMENT));
      }
    } else state.sessions = [{ sets: some(['A', 'B'].flatMap(l => WORKOUT_TEMPLATES[l].exercises)).map(e => ({ person: 'A', exercise: e.id })) }];
    if (!rand(3)) state.neverShow.A = LIBRARY.filter(() => !rand(5)).map(e => e.id);
    const turn = rand(4) ? rand(4) : rand(200), made = makePlan('A', turn), input = state.planInputs.A;
    plans.push({
      goal: GOAL_IDS[input.goal], level: input.level, minutes: input.minutes, leave_out: input.avoid, hidden: state.neverShow.A, equipment: state.equipment.A, made_for: state.planGear.A, turn,
      now: ['A', 'B'].flatMap(l => slotsOf(l)).filter(e => state.plans.A || loggedSets(e, 'A').length).map(e => e.id),
      workouts: Object.fromEntries(['A', 'B'].map(l => [l, slotsOf(l, made).map(e => ({ exercise_id: e.id, sets: e.sets, rep_min: e.repMin, rep_max: e.repMax, rest_sec: e.restSec }))])),
      minutes_each: ['A', 'B'].map(l => minutesFor(slotsOf(l, made))), ok: !checkPlan(made).length,
      // Which can be done back to back: with fixed weights, and with plates that make different weights at once impossible.
      pairs: [() => true, (a, b) => ![a, b].every(e => e.gear.includes('dumbbells')) || a.defaultWeight === b.defaultWeight].map(fits => ['A', 'B'].map(l => pairPlaces(slotsOf(l, made), fits))),
      cool_down: ['A', 'B'].map(l => coolFor(slotsOf(l, made), input.avoid).map(m => m.move)),
      ...(n < 200 && { shorter: ['A', 'B'].map(l => shorterWays(slotsOf(l, made))) })
    });
  }
  return { catalogue, plans, cases: { note: "Worked out by the prototype's own code. Any app that works out targets offline must pass these too.", plates, minutes, histories } };
`)();

writeFileSync(new URL('../internal/training/catalogue.json', import.meta.url), JSON.stringify(run.catalogue, null, 2) + '\n');
writeFileSync(new URL('../internal/training/testdata/progression.json', import.meta.url), JSON.stringify(run.cases) + '\n');
writeFileSync(new URL('../internal/training/testdata/plans.json', import.meta.url), JSON.stringify(run.plans) + '\n');
const all = run.cases.histories.flatMap(h => h.workouts);
console.log(run.catalogue.exercises.length, 'exercises;', run.cases.histories.length, 'histories;', all.length, 'workouts;', all.filter(s => s.increased).length, 'increases;', all.filter(s => s.held).length, 'held;', all.filter(s => s.easier).length, 'easier offers;', JSON.stringify(run.cases.minutes) + ';', run.plans.length, 'plans;', run.plans.filter(p => !p.ok).length, 'not good enough');
