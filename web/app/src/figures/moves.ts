// @ts-nocheck
// The moving figures. This file is only drawing: which exercises there are comes from the API.

// Each demo is a jointed figure. A move defines where the body is at t = 0 (start)
// and t = 1 (end); limb lengths stay fixed and knees/elbows are solved from them.
// Angles are degrees clockwise from straight up: 90 = right, 180 = down.
const LIMB = { torso: 36, thigh: 29, shin: 28, upperArm: 20, forearm: 18, arm: 37 };
export const FLOOR_Y = 138, ANKLE_Y = 133, MAT_Y = 134;
export const INK = {
  skin: '#7B4B2F', skinFar: '#5B3621', hair: '#1C1410', top: '#FFFFFF',
  shorts: '#2C3A9E', shortsFar: '#1E2761', shoe: '#FFFFFF', shoeFar: '#E9ECF8',
  iron: '#12163A', plate: '#4A5073', guide: '#C8401A', floor: '#E0A21A',
  main: '#E2453B', mainFar: '#A9362E', helps: '#F79A4B', helpsFar: '#C2763C'
};

export const mix = (a, b, t) => a + (b - a) * t;
const mixPt = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)];
const from = (p, deg, len) => {
  const r = deg * Math.PI / 180;
  return [p[0] + Math.sin(r) * len, p[1] - Math.cos(r) * len];
};

// Two-bone solve: returns [middle joint, end]. `side` picks which way the joint bends.
function bend(a, b, l1, l2, side) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const raw = Math.hypot(dx, dy) || 0.001;
  const d = Math.min(Math.max(raw, Math.abs(l1 - l2) + 0.01), l1 + l2 - 0.01);
  const ux = dx / raw, uy = dy / raw;
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d);
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along)) * side;
  return [[a[0] + ux * along - uy * out, a[1] + uy * along + ux * out], [a[0] + ux * d, a[1] + uy * d]];
}
const legTo = (hip, ankle, side = -1) => bend(hip, ankle, LIMB.thigh, LIMB.shin, side);
const armTo = (shoulder, hand, side) => bend(shoulder, hand, LIMB.upperArm, LIMB.forearm, side);
const straightArm = (shoulder, deg) => [from(shoulder, deg, LIMB.upperArm), from(shoulder, deg, LIMB.arm)];
const legAt = (hip, thighDeg, shinDeg) => {
  const knee = from(hip, thighDeg, LIMB.thigh);
  return [knee, from(knee, shinDeg, LIMB.shin)];
};

/* --- Shapes: every shape is one path string --- */
export const n1 = v => v.toFixed(1);
const disc = ([x, y], r) => `M${n1(x - r)} ${n1(y)}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z`;
function taper(a, b, ra, rb) {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 0.001;
  const px = -dy / d, py = dx / d;
  return `M${n1(a[0] + px * ra)} ${n1(a[1] + py * ra)}L${n1(b[0] + px * rb)} ${n1(b[1] + py * rb)}`
    + `A${rb} ${rb} 0 0 0 ${n1(b[0] - px * rb)} ${n1(b[1] - py * rb)}L${n1(a[0] - px * ra)} ${n1(a[1] - py * ra)}`
    + `A${ra} ${ra} 0 0 0 ${n1(a[0] + px * ra)} ${n1(a[1] + py * ra)}Z`;
}
const bar = (c, deg, half, r) => taper(from(c, deg, -half), from(c, deg, half), r, r);
const hairCap = (c, up, a1, a2) => {
  const p = from(c, up + a1, 8.8), q = from(c, up + a2, 8.8), m = from(c, up + (a1 + a2) / 2, 1.5);
  return `M${n1(p[0])} ${n1(p[1])}A8.8 8.8 0 0 0 ${n1(q[0])} ${n1(q[1])}Q${n1(m[0])} ${n1(m[1])} ${n1(p[0])} ${n1(p[1])}Z`;
};

/* --- Muscles: red for the ones a move is for (main), orange for the ones that help (helps), as in the pictures --- */
// A strip along a limb, from share t0 to t1 of it. `off` moves it sideways: above 0 is to the right when looking from a to b.
function strip(a, b, t0, t1, off, r0, r1) {
  const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 0.001, x = -(b[1] - a[1]) / d * off, y = (b[0] - a[0]) / d * off;
  return taper([mix(a[0], b[0], t0) + x, mix(a[1], b[1], t0) + y], [mix(a[0], b[0], t1) + x, mix(a[1], b[1], t1) + y], r0, r1);
}
// Always the same strips in the same order, because a playing demo only moves them.
const paint = (move, spots, far = false) => ['helps', 'main'].flatMap(job =>
  (move[job] || []).filter(muscle => spots[muscle]).map(muscle => [INK[far ? job + 'Far' : job], spots[muscle]]));
const angle = (a, b) => Math.atan2(b[0] - a[0], a[1] - b[1]) * 180 / Math.PI;
const legSpots = (hip, [knee, ankle], shoulder) => {
  // The seat points away from both the back and the thigh, however far the hip is bent.
  const back = angle(hip, shoulder), bent = (angle(hip, knee) - back + 720) % 360;
  return {
    quads: strip(hip, knee, 0.22, 0.92, -3, 3.9, 2.4), hams: strip(hip, knee, 0.34, 0.92, 3, 3.6, 2.3),
    calves: strip(knee, ankle, 0.12, 0.6, 1.8, 2.9, 1.7), glutes: disc(from(hip, back + 180 + bent / 2, 3.2), 5)
  };
};
const torsoSpots = (hip, shoulder) => ({
  belly: strip(hip, shoulder, 0.2, 0.62, 4, 3.4, 3.4), waist: strip(hip, shoulder, 0.22, 0.6, 0, 3.8, 3.8), chest: strip(hip, shoulder, 0.74, 0.92, 4, 3.9, 3.9),
  back: strip(hip, shoulder, 0.24, 0.86, -4.2, 3.3, 4), lower_back: strip(hip, shoulder, 0.12, 0.38, -4, 3.2, 3.2)
});
const armSpots = (shoulder, [elbow, hand]) => ({
  shoulders: strip(shoulder, elbow, 0, 0.3, 0, 4.8, 4.2), triceps: strip(shoulder, elbow, 0.38, 0.92, 1.4, 2.6, 2.1),
  biceps: strip(shoulder, elbow, 0.38, 0.92, -1.4, 2.6, 2.1), forearms: strip(elbow, hand, 0.1, 0.8, 0, 3, 2.3)
});

const drawArm = (shoulder, [elbow, hand], far) => {
  const c = far ? INK.skinFar : INK.skin;
  return [[c, taper(shoulder, elbow, 4.6, 3.7)], [c, taper(elbow, hand, 3.7, 2.7)], [c, disc(hand, 3.3)]];
};
const drawLeg = (hip, [knee, ankle], toeDeg, far) => {
  const skin = far ? INK.skinFar : INK.skin;
  const heel = from(from(ankle, toeDeg, -2.5), toeDeg + 90, 2), toe = from(from(ankle, toeDeg, 9), toeDeg + 90, 2.6);
  return [
    [skin, taper(hip, knee, 7, 5)], [skin, taper(knee, ankle, 4.9, 3)],
    [far ? INK.shoeFar : INK.shoe, taper(heel, toe, 3.1, 2.4)],
    [far ? INK.shortsFar : INK.shorts, taper(hip, mixPt(hip, knee, 0.6), 7.6, 6.6)]
  ];
};
const drawHead = (shoulder, up) => {
  const c = from(shoulder, up, 16);
  return [[INK.skin, taper(shoulder, c, 4, 3.6)], [INK.skin, disc(c, 8)], [INK.hair, hairCap(c, up, 48, -125)]];
};
const bellSide = (c, deg) => [
  [INK.iron, bar(c, deg, 9, 1.6)], [INK.plate, bar(from(c, deg, -8), deg + 90, 4, 2.6)], [INK.plate, bar(from(c, deg, 8), deg + 90, 4, 2.6)]
];
const bellEnd = c => [[INK.iron, disc(c, 7)], [INK.plate, disc(c, 4.6)], [INK.iron, disc(c, 1.6)]];

// Side-view figure, drawn back to front. `move` says which muscles to paint.
export const figure = (p, move) => [
  ...(p.farBell || []),
  ...drawArm(p.farShoulder || p.shoulder, p.farArm, true), ...(move.oneSide ? [] : paint(move, armSpots(p.farShoulder || p.shoulder, p.farArm), true)),
  ...drawLeg(p.farHip || p.hip, p.farLeg, p.farToe ?? 90, true), ...(move.oneSide ? [] : paint(move, legSpots(p.farHip || p.hip, p.farLeg, p.shoulder), true)),
  ...drawHead(p.shoulder, p.head),
  [INK.top, taper(p.hip, p.shoulder, 7.4, 8.2 + (p.breath || 0))], ...paint(move, torsoSpots(p.hip, p.shoulder)),
  ...drawLeg(p.hip, p.nearLeg, p.nearToe ?? 90, false), ...paint(move, legSpots(p.hip, p.nearLeg, p.shoulder)),
  ...(p.bellInFront ? [] : p.bell || []),
  ...drawArm(p.shoulder, p.nearArm, false), ...paint(move, armSpots(p.shoulder, p.nearArm)),
  ...(p.bellInFront ? p.bell : [])
];

// Kettlebell hanging from the hand at `c`, pointing along `deg`.
const kettle = (c, deg) => [
  [INK.iron, bar(c, deg + 90, 4.5, 1.7)], [INK.iron, taper(from(c, deg + 90, 4.5), from(c, deg, 8), 1.7, 2.4)], [INK.iron, taper(from(c, deg + 90, -4.5), from(c, deg, 8), 1.7, 2.4)],
  [INK.iron, disc(from(c, deg, 10), 7.5)], [INK.plate, disc(from(c, deg, 10), 3)]
];
const bandLine = (a, b) => [['#C8401A', taper(a, b, 1.5, 1.5)]];
const PULL_BAR = '<path d="M168 138V8H124" fill="none" stroke="#8A5E08" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="124" cy="8" r="3.5" fill="#12163A"/>';
// Hanging from the bar. `up` lifts the body, thigh and shin angles tuck the legs.
function hangPose(up, thigh, shin, breath = 0) {
  const shoulder = mixPt([120, 45], [111, 26], up), hip = from(shoulder, mix(181, 184, up), LIMB.torso);
  const arm = armTo(shoulder, [124, 8], 1), leg = legAt(hip, thigh, shin);
  return { hip, shoulder, head: mix(-6, 4, up), breath, nearLeg: leg, farLeg: leg, nearToe: shin - 80, farToe: shin - 80, nearArm: arm, farArm: arm };
}

const MAT = `<rect x="24" y="${MAT_Y}" width="192" height="4" rx="2" fill="#3B4BC8"/>`;
const CHAIR = `<g fill="none" stroke="#8A5E08" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M145 136L147 108M177 136L175 108M175 108L180 74"/><path d="M143 108L177 108" stroke-width="5"/></g>`;
// The same chair, further left and facing the other way.
const chairBehind = dx => `<g transform="translate(${dx})" fill="none" stroke="#8A5E08" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"><path d="M70 136L72 111M100 136L98 111M72 111L66 76"/><path d="M70 111L102 111" stroke-width="5"/></g>`;
const TALL = { box: '20 -6 200 150', height: 172 };
export const LOW = { box: '14 68 212 76', height: 124 };
const STRETCH = { once: true, phases: [['Ease in', 4, 0, 1], ['Hold', 20, 1, 1]] }; // plays once, then stays at the end

// phases: [label, seconds, t at start, t at end, side]. Side alternates limbs (0 = near arm, 1 = far arm).
// Squat with one dumbbell held at the chest.
function gobletPose(hip, lean, footX) {
  const shoulder = from(hip, lean, LIMB.torso);
  const hand = from(from(shoulder, lean + 90, 15), lean + 180, 4);
  const weightAt = [hand[0] + 1, hand[1] + 5];
  return {
    hip, shoulder, head: lean * 0.45, weightAt, bell: bellSide(weightAt, 0),
    nearLeg: legTo(hip, [footX, ANKLE_Y]), farLeg: legTo(hip, [footX + 6, ANKLE_Y]),
    nearArm: armTo(shoulder, hand, 1), farArm: armTo(shoulder, hand, 1)
  };
}

// Figure seen from the front. `arm(shoulder, side)` returns [elbow, hand]; side is -1 or 1.
// x and y are the middle of the hips. With feet, the knees bend outwards to reach them; without, it stands straight.
function frontFigure(move, arm, bell, bellInFront, { x = 120, y = 78, feet } = {}) {
  const top = y - 78;
  const sides = [-1, 1].map((s, i) => {
    const shoulder = [x + s * 13, 45 + top], hip = [x + s * 6, y];
    const [knee, ankle] = feet ? legTo(hip, feet[i], -s) : [mixPt(hip, [x + s * 11, ANKLE_Y], 0.5), [x + s * 11, ANKLE_Y]];
    return { s, shoulder, hip, ankle, knee, arm: arm(shoulder, s) };
  });
  return [
    ...sides.flatMap(p => [
      [INK.skin, taper(p.hip, p.knee, 6.6, 4.9)], [INK.skin, taper(p.knee, p.ankle, 4.9, 3)],
      [INK.shoe, taper([p.ankle[0], p.ankle[1] + 1], [p.ankle[0] + p.s * 3, p.ankle[1] + 2], 3.4, 3)],
      [INK.shorts, taper(p.hip, mixPt(p.hip, p.knee, 0.7), 7.4, 6.6)],
      ...paint(move, {
        quads: strip(p.hip, p.knee, 0.25, 0.92, p.s * -1.8, 4.4, 3), inner_thighs: strip(p.hip, p.knee, 0.25, 0.85, p.s * 4, 2.7, 2),
        hips: strip(p.hip, p.knee, 0.05, 0.6, p.s * -3.2, 4, 3.2)
      })
    ]),
    [INK.skin, taper([x, 44 + top], [x, 30 + top], 4.4, 4)],
    [INK.top, `M${n1(x - 14)} ${n1(40 + top)}q14 -4 28 0q4 3 1 12l-3 28q-12 4 -24 0l-3 -28q-3 -9 1 -12Z`],
    ...sides.flatMap(p => paint(move, { upper_back: taper([x + p.s * 4.5, 40.5 + top], [x + p.s * 10, 43 + top], 2, 2.6) })),
    [INK.skin, disc([x, 27 + top], 8)], [INK.hair, hairCap([x, 27 + top], 0, 82, -82)],
    ...sides.flatMap(p => {
      const limb = [...drawArm(p.shoulder, p.arm, false), ...(move.oneSide && p.s < 0 ? [] : paint(move, armSpots(p.shoulder, p.arm)))], weight = bell(p.arm[1]);
      return bellInFront ? [...limb, ...weight] : [...weight, ...limb];
    })
  ];
}

const noBell = () => [];
const handsTogether = ([x, y], s) => armTo([x, y], [x - s * 10, y + 12], -s);
// The same stance, leaning to the other side.
const turned = (side, { x, y, feet: [a, b] }) => side ? { x: 240 - x, y, feet: [[240 - b[0], b[1]], [240 - a[0], a[1]]] } : { x, y, feet: [a, b] };
const wallAt = x => `<rect x="${x}" y="-4" width="5" height="142" rx="1.5" fill="#8A5E08" opacity=".55"/>`;
// Lying on one side, up on the forearm, with the other hand on the hip.
function sideHold(hip, shoulder, leg, toe) {
  return {
    hip, shoulder, head: 62, nearLeg: leg, farLeg: leg, nearToe: toe, farToe: toe,
    farArm: [[shoulder[0], 130.5], [shoulder[0] + 18, 130.5]], nearArm: armTo(shoulder, [hip[0] + 6, hip[1] - 6], -1)
  };
}

export const MOVES = {
  goblet_squat: {
    ...TALL, name: 'Goblet squat', track: p => p.weightAt,
    main: ['quads', 'glutes'], helps: ['hams'],
    phases: [['Lower', 3, 0, 1], ['Stand up', 1, 1, 0]],
    pose: t => gobletPose(mixPt([112, 77], [95, 106], t), mix(3, 28, t), 112)
  },
  floor_press: {
    ...LOW, name: 'Floor press', props: MAT, track: p => p.weightAt,
    main: ['chest'], helps: ['triceps', 'shoulders'],
    phases: [['Lower', 2, 0, 1], ['Pause', 1, 1, 1], ['Press', 1, 1, 0]],
    pose(t) {
      const hip = [130, 126], shoulder = [94, 125.5];
      // Elbows travel out towards the viewer at about 45°, so the upper arm looks shorter as it lowers.
      const lift = mix(88, -13, t) * Math.PI / 180;
      const elbow = [shoulder[0] + Math.cos(lift) * 13, shoulder[1] - Math.sin(lift) * LIMB.upperArm];
      const hand = [elbow[0], elbow[1] - LIMB.forearm];
      return {
        hip, shoulder, head: 271, weightAt: hand, bell: bellEnd(hand), bellInFront: true,
        nearLeg: legTo(hip, [162, ANKLE_Y]), farLeg: legTo(hip, [168, ANKLE_Y]),
        nearArm: [elbow, hand], farArm: [elbow, hand]
      };
    }
  },
  single_arm_row: {
    ...TALL, box: '20 34 200 110', height: 140, name: 'Single-arm row', props: CHAIR, track: p => p.weightAt,
    main: ['back'], helps: ['biceps'], oneSide: true,
    phases: [['Pull to hip', 1, 0, 1], ['Lower', 2, 1, 0]],
    pose(t) {
      const hip = [98, 83], shoulder = from(hip, 72, LIMB.torso);
      const hand = mixPt([131, 109], [113, 89], t);
      const nearArm = armTo(shoulder, hand, 1);
      return {
        hip, shoulder, head: 78, weightAt: nearArm[1], bell: bellSide(nearArm[1], 90),
        nearLeg: legTo(hip, [82, ANKLE_Y]), farLeg: legTo(hip, [112, ANKLE_Y]),
        nearArm, farArm: armTo(shoulder, [150, 104], 1)
      };
    }
  },
  plank: {
    ...LOW, name: 'Forearm plank', props: MAT,
    guide: 'M53 122.5L186 97.5',
    main: ['belly'], helps: ['lower_back'],
    phases: [['Breathe in', 3, 0, 1], ['Breathe out', 3, 1, 0]],
    pose(t) {
      const shoulder = [160, 111], down = 259.4;
      const hip = from(shoulder, down, LIMB.torso), leg = [from(hip, down, LIMB.thigh), from(hip, down, LIMB.thigh + LIMB.shin)];
      const arm = [[160, 130.5], [178, 130.5]];
      return { hip, shoulder, head: 84, breath: t * 1.3, nearLeg: leg, farLeg: leg, nearToe: 172, farToe: 172, nearArm: arm, farArm: arm };
    }
  },
  dead_bug: {
    ...LOW, name: 'Dead bug', props: MAT,
    main: ['belly'], helps: ['quads'],
    phases: [['Extend', 2, 0, 1, 0], ['Return', 2, 1, 0, 0], ['Other side', 2, 0, 1, 1], ['Return', 2, 1, 0, 1]],
    pose(t, side) {
      const hip = [124, 126], shoulder = [88, 125.5];
      const a = side ? 0 : t, b = side ? t : 0;
      const arm = v => straightArm(shoulder, mix(2, -78, v));
      const leg = v => legAt(hip, mix(4, 82, v), mix(94, 86, v));
      return {
        hip, shoulder, head: 271, nearArm: arm(a), farArm: arm(b), nearLeg: leg(b), farLeg: leg(a),
        nearToe: mix(12, 2, b), farToe: mix(12, 2, a)
      };
    }
  },
  rdl: {
    ...TALL, name: 'Romanian deadlift', track: p => p.weightAt,
    main: ['glutes', 'lower_back'], helps: ['hams'],
    phases: [['Hinge back', 3, 0, 1], ['Stand up', 1, 1, 0]],
    pose(t) {
      const hip = mixPt([112, 77], [93, 82], t), lean = mix(2, 76, t);
      const shoulder = from(hip, lean, LIMB.torso);
      const arm = straightArm(shoulder, mix(171, 190, t));
      return {
        hip, shoulder, head: lean * 0.95, weightAt: arm[1], bell: bellEnd(arm[1]), bellInFront: true,
        nearLeg: legTo(hip, [112, ANKLE_Y]), farLeg: legTo(hip, [117, ANKLE_Y]), nearArm: arm, farArm: arm
      };
    }
  },
  ohp: {
    ...TALL, box: '20 -10 200 154', name: 'Overhead press',
    main: ['shoulders'], helps: ['triceps'],
    phases: [['Press', 1, 0, 1], ['Lower', 2, 1, 0]],
    // Front view, so it gives the arms, weights and stance.
    front: t => [
      (shoulder, s) => armTo(shoulder, [120 + s * (mix(24, 15, t) + Math.sin(Math.PI * t) * 6), mix(42, 8.5, t)], s),
      hand => bellSide(hand, 90)]
  },
  reverse_lunge: {
    ...TALL, name: 'Reverse lunge', track: p => p.weightAt,
    main: ['glutes'], helps: ['quads'],
    phases: [['Step back', 2, 0, 1], ['Drive up', 1, 1, 0]],
    pose(t) {
      const hip = mixPt([122, 77], [98, 104], t), lean = mix(2, 8, t);
      const shoulder = from(hip, lean, LIMB.torso), arm = straightArm(shoulder, mix(178, 180, t));
      const back = mixPt([119, ANKLE_Y], [65, 126], t);
      back[1] -= Math.sin(Math.PI * t) * 9;
      return {
        hip, shoulder, head: lean * 0.5, weightAt: arm[1], bell: bellSide(arm[1], 90),
        nearLeg: legTo(hip, [124, ANKLE_Y]), farLeg: legTo(hip, back), farToe: mix(90, 138, Math.min(1, t * 1.6)),
        nearArm: arm, farArm: arm
      };
    }
  },
  box_squat: {
    ...TALL, name: 'Box squat', track: p => p.weightAt,
    props: chairBehind(0),
    main: ['glutes'], helps: ['quads'],
    phases: [['Sit back', 3, 0, 1], ['Stand up', 1, 1, 0]],
    pose: t => gobletPose(mixPt([115, 77], [89, 100], t), mix(3, 30, t), 116)
  },
  glute_bridge: {
    ...LOW, name: 'Glute bridge', props: MAT, track: p => p.weightAt,
    main: ['glutes'], helps: ['hams'],
    phases: [['Lift hips', 1, 0, 1], ['Squeeze', 1, 1, 1], ['Lower', 2, 1, 0]],
    pose(t) {
      const shoulder = [90, 125.5], up = mix(90, 62, t);
      const hip = from(shoulder, up, LIMB.torso);
      const weightAt = from(from(shoulder, up, 32), up - 90, 14);
      const arm = armTo(shoulder, weightAt, -1);
      return {
        hip, shoulder, head: 271, weightAt, bell: bellEnd(weightAt), bellInFront: true,
        nearLeg: legTo(hip, [155, ANKLE_Y]), farLeg: legTo(hip, [160, ANKLE_Y]), nearArm: arm, farArm: arm
      };
    }
  },
  raised_push_up: {
    ...TALL, box: '20 34 200 110', height: 140, name: 'Raised push-up', props: CHAIR,
    main: ['chest'], helps: ['triceps', 'shoulders'],
    phases: [['Lower', 2, 0, 1], ['Push', 1, 1, 0]],
    pose(t) {
      const ankle = [50, 129], up = mix(54, 69, t);
      const at = len => from(ankle, up, len);
      const hip = at(LIMB.shin + LIMB.thigh), shoulder = at(LIMB.shin + LIMB.thigh + LIMB.torso);
      const leg = [at(LIMB.shin), ankle];
      // The elbow flares towards the viewer, so the upper arm looks shorter as the chest drops.
      const arm = [mixPt([138, 90], [138, 86], t), [150, 104]];
      return { hip, shoulder, head: up + 4, nearLeg: leg, farLeg: leg, nearToe: 150, farToe: 150, nearArm: arm, farArm: arm };
    }
  },
  two_arm_row: {
    ...TALL, box: '20 34 200 110', height: 140, name: 'Two-arm row', track: p => p.weightAt,
    main: ['back'], helps: ['biceps'],
    phases: [['Pull to waist', 1, 0, 1], ['Lower', 2, 1, 0]],
    pose(t) {
      const hip = [94, 82], shoulder = from(hip, 62, LIMB.torso);
      const arm = armTo(shoulder, mixPt([126, 102], [109, 83], t), 1);
      return {
        hip, shoulder, head: 66, weightAt: arm[1], bell: bellSide(arm[1], 90),
        nearLeg: legTo(hip, [112, ANKLE_Y]), farLeg: legTo(hip, [117, ANKLE_Y]), nearArm: arm, farArm: arm
      };
    }
  },
  lateral_raise: {
    ...TALL, name: 'Lateral raise',
    main: ['shoulders'], helps: ['upper_back'],
    phases: [['Raise', 1, 0, 1], ['Lower', 3, 1, 0]],
    front: t => [(shoulder, s) => straightArm(shoulder, s * mix(170, 93, t)), bellEnd, true]
  },
  split_squat: {
    ...TALL, name: 'Split squat', track: p => p.weightAt,
    main: ['quads', 'glutes'], helps: ['hams'],
    phases: [['Lower', 2, 0, 1], ['Drive up', 1, 1, 0]],
    pose(t) {
      const hip = mixPt([102, 84], [98, 104], t), lean = mix(2, 6, t);
      const shoulder = from(hip, lean, LIMB.torso), arm = straightArm(shoulder, 180);
      return {
        hip, shoulder, head: lean * 0.5, weightAt: arm[1], bell: bellSide(arm[1], 90),
        nearLeg: legTo(hip, [126, ANKLE_Y]), farLeg: legTo(hip, [66, 126]), farToe: 138, nearArm: arm, farArm: arm
      };
    }
  },
  air_squat: {
    ...TALL, name: 'Bodyweight squat', track: p => p.hip,
    main: ['quads', 'glutes'], helps: ['calves'],
    phases: [['Lower', 3, 0, 1], ['Stand up', 1, 1, 0]],
    pose(t) {
      const p = gobletPose(mixPt([112, 77], [93, 106], t), mix(3, 32, t), 112), arm = straightArm(p.shoulder, mix(174, 88, t));
      return { ...p, bell: [], nearArm: arm, farArm: arm };
    }
  },
  push_up: {
    ...LOW, name: 'Push-up', props: MAT,
    main: ['chest'], helps: ['triceps', 'shoulders'],
    phases: [['Lower', 2, 0, 1], ['Push', 1, 1, 0]],
    pose(t) {
      const ankle = [52, 128], up = mix(68.5, 84, t), at = len => from(ankle, up, len);
      const hip = at(LIMB.shin + LIMB.thigh), shoulder = at(LIMB.shin + LIMB.thigh + LIMB.torso), leg = [at(LIMB.shin), ankle];
      // The elbow flares towards the viewer, so the upper arm looks shorter at the bottom.
      const arm = [mixPt([139, 112], [130, 115], t), [140, 130.5]];
      return { hip, shoulder, head: up + 6, nearLeg: leg, farLeg: leg, nearToe: 160, farToe: 160, nearArm: arm, farArm: arm };
    }
  },
  hip_bridge: {
    ...LOW, name: 'Hip bridge', props: MAT, track: p => p.hip,
    main: ['glutes'], helps: ['hams'],
    phases: [['Lift hips', 1, 0, 1], ['Squeeze', 1, 1, 1], ['Lower', 2, 1, 0]],
    pose(t) {
      const shoulder = [90, 125.5], hip = from(shoulder, mix(90, 62, t), LIMB.torso), arm = straightArm(shoulder, 96);
      return { hip, shoulder, head: 271, nearLeg: legTo(hip, [155, ANKLE_Y]), farLeg: legTo(hip, [160, ANKLE_Y]), nearArm: arm, farArm: arm };
    }
  },
  march: {
    ...TALL, name: 'March on the spot',
    main: ['quads'], helps: ['belly'],
    phases: [['Knee up', 0.5, 0, 1, 0], ['Down', 0.5, 1, 0, 0], ['Other knee', 0.5, 0, 1, 1], ['Down', 0.5, 1, 0, 1]],
    pose(t, side) {
      const hip = [114, 77], shoulder = from(hip, 2, LIMB.torso), up = side ? 0 : t, farUp = side ? t : 0;
      const leg = (v, x) => legTo(hip, mixPt([x, ANKLE_Y], [x + 15, 107], v)), arm = v => armTo(shoulder, mixPt([113, 76], [137, 55], v), -1);
      return { hip, shoulder, head: 1, nearLeg: leg(up, 112), farLeg: leg(farUp, 116), nearToe: 90 + up * 18, farToe: 90 + farUp * 18, nearArm: arm(farUp), farArm: arm(up) };
    }
  },
  arm_circles: {
    ...TALL, box: '20 -10 200 154', name: 'Arm circles',
    main: ['shoulders'], helps: ['triceps'],
    phases: [['Circle', 2, 0, 1]],
    front(t) {
      const turn = 2 * Math.PI * t;
      return [(shoulder, s) => { const hand = [shoulder[0] + s * (33 + 3 * Math.cos(turn)), shoulder[1] - 13 * Math.sin(turn)]; return [mixPt(shoulder, hand, 0.52), hand]; }, () => []];
    }
  },
  hip_hinge: {
    ...TALL, name: 'Hip hinge',
    main: ['glutes'], helps: ['hams'],
    phases: [['Hinge back', 2, 0, 1], ['Stand up', 1, 1, 0]],
    pose(t) {
      const p = MOVES.rdl.pose(t), arm = armTo(p.shoulder, from(p.hip, mix(2, 76, t), 5), 1);
      return { ...p, bell: [], nearArm: arm, farArm: arm };
    }
  },
  step_back_lunge: {
    ...TALL, name: 'Bodyweight reverse lunge', track: p => p.hip,
    main: ['quads', 'glutes'], helps: ['hams'],
    phases: [['Step back', 2, 0, 1], ['Drive up', 1, 1, 0]],
    pose(t) {
      const p = MOVES.reverse_lunge.pose(t), arm = armTo(p.shoulder, [p.hip[0] + 5, p.hip[1] - 6], 1);
      return { ...p, bell: [], nearArm: arm, farArm: arm };
    }
  },
  back_raise: {
    ...LOW, name: 'Superman raise', props: MAT,
    main: ['glutes', 'lower_back'], helps: ['hams', 'back'],
    phases: [['Lift', 1, 0, 1], ['Hold', 2, 1, 1], ['Lower', 2, 1, 0]],
    pose(t) {
      const hip = [108, 126.5], shoulder = from(hip, mix(90, 78, t), LIMB.torso), arm = straightArm(shoulder, mix(94, 76, t));
      const leg = [from(hip, mix(269, 279, t), LIMB.thigh), from(hip, mix(269, 279, t), LIMB.thigh + LIMB.shin)];
      return { hip, shoulder, head: mix(90, 80, t), nearLeg: leg, farLeg: leg, nearToe: mix(262, 272, t), farToe: mix(262, 272, t), nearArm: arm, farArm: arm };
    }
  },
  band_row: {
    ...TALL, box: '20 34 200 110', height: 140, name: 'Band row', track: p => p.nearArm[1],
    main: ['back'], helps: ['biceps'],
    phases: [['Pull to waist', 1, 0, 1], ['Lower', 2, 1, 0]],
    pose(t) { const p = MOVES.two_arm_row.pose(t); return { ...p, bell: bandLine([115, 135], p.nearArm[1]) }; }
  },
  band_press: {
    ...TALL, box: '20 -10 200 154', name: 'Band overhead press',
    main: ['shoulders'], helps: ['triceps'],
    phases: [['Press', 1, 0, 1], ['Lower', 2, 1, 0]],
    front: t => [
      (shoulder, s) => armTo(shoulder, [120 + s * (mix(24, 15, t) + Math.sin(Math.PI * t) * 6), mix(42, 8.5, t)], s),
      hand => bandLine([120 + Math.sign(hand[0] - 120) * 14, 135], hand)]
  },
  band_rdl: {
    ...TALL, name: 'Band Romanian deadlift', track: p => p.nearArm[1],
    main: ['glutes'], helps: ['hams'],
    phases: [['Hinge back', 3, 0, 1], ['Stand up', 1, 1, 0]],
    pose(t) { const p = MOVES.rdl.pose(t); return { ...p, bell: bandLine([115, 135], p.nearArm[1]) }; }
  },
  band_pull_apart: {
    ...TALL, name: 'Band pull-apart',
    main: ['upper_back'], helps: ['shoulders'],
    phases: [['Pull apart', 1, 0, 1], ['Return', 2, 1, 0]],
    // The arms start out pointing at the viewer, so they look short.
    front: t => [(shoulder, s) => {
      const hand = [120 + s * mix(11, 49, t), mix(53, 48, t)];
      return [mixPt(shoulder, hand, 0.53), hand];
    }, hand => bandLine([120, hand[1]], hand), true]
  },
  kb_squat: {
    ...TALL, name: 'Kettlebell goblet squat', track: p => p.weightAt,
    main: ['quads', 'glutes'], helps: ['hams'],
    phases: [['Lower', 3, 0, 1], ['Stand up', 1, 1, 0]],
    pose(t) { const p = MOVES.goblet_squat.pose(t); return { ...p, bell: kettle([p.weightAt[0], p.weightAt[1] - 6], 180) }; }
  },
  kb_deadlift: {
    ...TALL, name: 'Kettlebell deadlift', track: p => p.weightAt,
    main: ['glutes'], helps: ['hams', 'back'],
    phases: [['Hinge back', 3, 0, 1], ['Stand up', 1, 1, 0]],
    pose(t) { const p = MOVES.rdl.pose(t); return { ...p, bell: kettle(p.nearArm[1], 180) }; }
  },
  kb_row: {
    ...TALL, box: '20 34 200 110', height: 140, name: 'Kettlebell row', track: p => p.weightAt,
    main: ['back'], helps: ['biceps'],
    phases: [['Pull to waist', 1, 0, 1], ['Lower', 2, 1, 0]],
    pose(t) { const p = MOVES.two_arm_row.pose(t); return { ...p, bell: kettle(p.nearArm[1], 180) }; }
  },
  kb_swing: {
    ...TALL, name: 'Kettlebell swing', track: p => p.weightAt,
    main: ['glutes', 'shoulders'], helps: ['hams'],
    phases: [['Swing up', 1, 0, 1], ['Swing back', 1, 1, 0]],
    pose(t) {
      const hip = mixPt([94, 84], [112, 77], t), lean = mix(58, 1, t), shoulder = from(hip, lean, LIMB.torso);
      const angle = mix(212, 96, t), arm = straightArm(shoulder, angle);
      return {
        hip, shoulder, head: lean * 0.7, weightAt: arm[1], bell: kettle(arm[1], angle),
        nearLeg: legTo(hip, [112, ANKLE_Y]), farLeg: legTo(hip, [117, ANKLE_Y]), nearArm: arm, farArm: arm
      };
    }
  },
  dead_hang: {
    ...TALL, name: 'Dead hang', props: PULL_BAR,
    main: ['forearms'],
    phases: [['Breathe in', 3, 0, 1], ['Breathe out', 3, 1, 0]],
    pose: t => hangPose(0, 168, 240, t * 1.3)
  },
  pull_up: {
    ...TALL, box: '20 -12 200 156', name: 'Pull-up', props: PULL_BAR, track: p => p.shoulder,
    main: ['back'], helps: ['biceps'],
    phases: [['Pull up', 1, 0, 1], ['Lower', 3, 1, 0]],
    pose: t => hangPose(t, 168, 240)
  },
  knee_raise: {
    ...TALL, name: 'Hanging knee raise', props: PULL_BAR,
    main: ['belly'], helps: ['waist'],
    phases: [['Lift knees', 1, 0, 1], ['Lower', 2, 1, 0]],
    pose: t => hangPose(0, mix(168, 78, t), mix(238, 186, t))
  },
  front_squat: {
    ...TALL, name: 'Front squat', track: p => p.weightAt,
    main: ['quads', 'glutes'], helps: ['belly'],
    phases: [['Lower', 3, 0, 1], ['Stand up', 1, 1, 0]],
    pose(t) {
      const lean = mix(2, 20, t), p = gobletPose(mixPt([112, 77], [97, 107], t), lean, 112);
      const hand = from(p.shoulder, lean + 72, 11), arm = armTo(p.shoulder, hand, 1);
      return { ...p, weightAt: hand, bell: bellSide(from(hand, lean - 90, 3), lean + 90), nearArm: arm, farArm: arm };
    }
  },
  pause_squat: {
    ...TALL, name: 'Pause squat', track: p => p.hip,
    main: ['quads', 'glutes'], helps: ['calves'],
    phases: [['Lower', 3, 0, 1], ['Hold', 3, 1, 1], ['Stand up', 1, 1, 0]],
    pose: t => MOVES.air_squat.pose(t)
  },
  chair_single_squat: {
    ...TALL, name: 'Single-leg squat to chair', props: chairBehind(0), track: p => p.hip,
    main: ['glutes'], helps: ['quads'], oneSide: true,
    phases: [['Sit back', 3, 0, 1], ['Stand up', 1, 1, 0]],
    pose(t) {
      const p = gobletPose(mixPt([113, 77], [89, 100], t), mix(4, 34, t), 114), arm = straightArm(p.shoulder, mix(120, 88, t));
      return { ...p, bell: [], nearArm: arm, farArm: arm, farLeg: legAt(p.hip, mix(150, 96, t), mix(160, 90, t)), farToe: mix(70, 10, t) };
    }
  },
  single_leg_rdl: {
    ...TALL, name: 'Single-leg Romanian deadlift', track: p => p.weightAt,
    main: ['glutes'], helps: ['hams', 'lower_back'], oneSide: true,
    phases: [['Hinge', 3, 0, 1], ['Stand up', 1, 1, 0]],
    pose(t) {
      const hip = mixPt([112, 77], [106, 79], t), lean = mix(2, 78, t), shoulder = from(hip, lean, LIMB.torso);
      const arm = straightArm(shoulder, mix(172, 184, t)), back = mix(186, 262, t);
      return {
        hip, shoulder, head: lean * 0.95, weightAt: arm[1], bell: bellEnd(arm[1]), bellInFront: true, nearArm: arm, farArm: arm,
        nearLeg: legTo(hip, [112, ANKLE_Y]), farLeg: legAt(hip, back, back + mix(14, 2, t)), farToe: mix(110, 176, t)
      };
    }
  },
  single_leg_bridge: {
    ...LOW, name: 'Single-leg bridge', props: MAT, track: p => p.hip,
    main: ['glutes'], helps: ['hams'], oneSide: true,
    phases: [['Lift hips', 1, 0, 1], ['Squeeze', 1, 1, 1], ['Lower', 2, 1, 0]],
    pose(t) {
      const shoulder = [84, 125.5], hip = from(shoulder, mix(90, 62, t), LIMB.torso), arm = straightArm(shoulder, 96), up = mix(56, 60, t);
      return { hip, shoulder, head: 271, nearLeg: legTo(hip, [148, ANKLE_Y]), farLeg: legAt(hip, up, up + 2), farToe: up - 80, nearArm: arm, farArm: arm };
    }
  },
  bulgarian_split_squat: {
    ...TALL, name: 'Bulgarian split squat', props: chairBehind(-36), track: p => p.weightAt,
    main: ['quads', 'glutes'], helps: ['hams'],
    phases: [['Lower', 3, 0, 1], ['Drive up', 1, 1, 0]],
    pose(t) {
      const hip = mixPt([108, 80], [101, 104], t), lean = mix(5, 16, t), shoulder = from(hip, lean, LIMB.torso), arm = straightArm(shoulder, 180);
      return {
        hip, shoulder, head: lean * 0.5, weightAt: arm[1], bell: bellSide(arm[1], 90), nearArm: arm, farArm: arm,
        nearLeg: legTo(hip, [126, ANKLE_Y]), farLeg: legTo(hip, [60, 104]), farToe: 256
      };
    }
  },
  lunge_knee_drive: {
    ...TALL, name: 'Lunge to knee drive', track: p => p.hip,
    main: ['quads', 'glutes'], helps: ['hams'],
    phases: [['Knee up', 1, 0, 1], ['Hold', 1, 1, 1], ['Step back', 2, 1, 0]],
    pose(t) {
      const hip = mixPt([98, 104], [122, 77], t), lean = mix(8, 1, t), shoulder = from(hip, lean, LIMB.torso);
      const foot = mixPt([65, 126], [144, 100], t);
      foot[1] += Math.sin(Math.PI * t) * 6;
      return {
        hip, shoulder, head: lean * 0.5, nearLeg: legTo(hip, [124, ANKLE_Y]), farLeg: legTo(hip, foot), farToe: mix(138, 90, Math.min(1, t * 1.6)),
        nearArm: armTo(shoulder, from(shoulder, mix(200, 120, t), 26), -1), farArm: armTo(shoulder, from(shoulder, mix(120, 200, t), 26), -1)
      };
    }
  },
  close_push_up: {
    ...LOW, name: 'Close-hand push-up', props: MAT,
    main: ['chest', 'triceps'], helps: ['shoulders'],
    phases: [['Lower', 3, 0, 1], ['Push', 1, 1, 0]],
    pose(t) {
      const p = MOVES.push_up.pose(t), arm = armTo(p.shoulder, [136, 130.5], 1);
      return { ...p, nearArm: arm, farArm: arm };
    }
  },
  single_arm_press: {
    ...TALL, box: '20 -10 200 154', name: 'Single-arm overhead press',
    main: ['shoulders'], helps: ['triceps'], oneSide: true,
    phases: [['Press', 1, 0, 1], ['Lower', 2, 1, 0]],
    front: t => [
      (shoulder, s) => s > 0 ? armTo(shoulder, [120 + mix(24, 15, t) + Math.sin(Math.PI * t) * 6, mix(42, 8.5, t)], 1) : armTo(shoulder, [109, 73], 1),
      hand => hand[0] > 120 ? bellSide(hand, 90) : []]
  },
  feet_raised_push_up: {
    ...LOW, name: 'Feet-raised push-up', props: MAT + chairBehind(-36),
    main: ['chest'], helps: ['triceps', 'shoulders'],
    phases: [['Lower', 2, 0, 1], ['Push', 1, 1, 0]],
    pose(t) {
      const ankle = [52, 101], up = mix(86, 100, t), at = len => from(ankle, up, len);
      const hip = at(LIMB.shin + LIMB.thigh), shoulder = at(LIMB.shin + LIMB.thigh + LIMB.torso), leg = [at(LIMB.shin), ankle];
      const arm = [mixPt([144, 112], [134, 113], t), [144, 130.5]];
      return { hip, shoulder, head: up + 6, nearLeg: leg, farLeg: leg, nearToe: 165, farToe: 165, nearArm: arm, farArm: arm };
    }
  },
  pike_push_up: {
    ...TALL, box: '20 34 200 110', height: 140, name: 'Pike push-up', props: MAT,
    main: ['shoulders'], helps: ['triceps'],
    phases: [['Lower', 3, 0, 1], ['Push', 1, 1, 0]],
    pose(t) {
      const hip = mixPt([94, 76], [101, 81], t), shoulder = from(hip, mix(126, 140, t), LIMB.torso);
      const leg = legTo(hip, [72, 128]), arm = [mixPt([130.5, 114], [121, 121], t), [138, 130.5]]; // elbows flare towards the viewer
      return { hip, shoulder, head: mix(136, 132, t), nearLeg: leg, farLeg: leg, nearToe: 130, farToe: 130, nearArm: arm, farArm: arm };
    }
  },
  gorilla_row: {
    ...TALL, box: '20 34 200 110', height: 140, name: 'Gorilla row',
    main: ['back'], helps: ['biceps'],
    phases: [['Pull', 1, 0, 1, 0], ['Lower', 2, 1, 0, 0], ['Switch', 1, 0, 1, 1], ['Lower', 2, 1, 0, 1]],
    pose(t, side) {
      const hip = [92, 95], shoulder = from(hip, 84, LIMB.torso);
      const arm = v => armTo(shoulder, mixPt([129, 127.5], [111, 101], v), 1), near = arm(side ? 0 : t), far = arm(side ? t : 0);
      return {
        hip, shoulder, head: 78, nearArm: near, farArm: far, bell: bellSide(near[1], 90), farBell: bellSide(far[1], 90),
        nearLeg: legTo(hip, [110, ANKLE_Y]), farLeg: legTo(hip, [115, ANKLE_Y])
      };
    }
  },
  superman_pull: {
    ...LOW, name: 'Superman pull', props: MAT,
    main: ['back'], helps: ['shoulders', 'lower_back'],
    phases: [['Pull in', 1, 0, 1], ['Hold', 1, 1, 1], ['Reach', 2, 1, 0]],
    pose(t) {
      // The elbows come out to the sides, towards the viewer, so the bent arm looks short.
      const p = MOVES.back_raise.pose(1), [elbow, hand] = straightArm(p.shoulder, 78);
      const arm = [mixPt(elbow, from(p.shoulder, 248, 14), t), mixPt(hand, from(p.shoulder, 150, 7), t)];
      return { ...p, nearArm: arm, farArm: arm };
    }
  },
  renegade_row: {
    ...LOW, name: 'Plank row', props: MAT,
    main: ['back'], helps: ['biceps', 'belly'],
    phases: [['Pull', 1, 0, 1, 0], ['Lower', 2, 1, 0, 0], ['Switch', 1, 0, 1, 1], ['Lower', 2, 1, 0, 1]],
    pose(t, side) {
      const p = MOVES.push_up.pose(0);
      const arm = v => armTo(p.shoulder, mixPt([p.shoulder[0] + 1, 128], [p.shoulder[0] - 17, 111], v), 1), near = arm(side ? 0 : t), far = arm(side ? t : 0);
      return { ...p, nearArm: near, farArm: far, bell: bellSide(near[1], 90), farBell: bellSide(far[1], 90) };
    }
  },
  plank_tap: {
    ...LOW, name: 'Plank shoulder tap', props: MAT,
    main: ['belly'], helps: ['shoulders'],
    phases: [['Tap', 1, 0, 1, 0], ['Down', 1, 1, 0, 0], ['Switch', 1, 0, 1, 1], ['Down', 1, 1, 0, 1]],
    pose(t, side) {
      const p = MOVES.push_up.pose(0), [x, y] = p.shoulder;
      const arm = v => [mixPt([140, 112], [x + 6, y + 15], v), mixPt([140, 130.5], [x - 3, y + 6], v)];
      return { ...p, nearArm: arm(side ? 0 : t), farArm: arm(side ? t : 0) };
    }
  },
  leg_lower: {
    ...LOW, name: 'Lying leg lower', props: MAT,
    main: ['belly'], helps: ['quads'],
    phases: [['Lower', 3, 0, 1], ['Raise', 2, 1, 0]],
    pose(t) {
      const hip = [118, 126], shoulder = [82, 125.5], up = mix(6, 78, t), leg = legAt(hip, up, up + 3), arm = straightArm(shoulder, 96);
      return { hip, shoulder, head: 271, nearLeg: leg, farLeg: leg, nearToe: up - 80, farToe: up - 80, nearArm: arm, farArm: arm };
    }
  },
  hollow_hold: {
    ...LOW, name: 'Hollow hold', props: MAT,
    main: ['belly'], helps: ['quads'],
    phases: [['Breathe in', 2, 0, 1], ['Breathe out', 2, 1, 0]],
    pose(t) {
      const hip = [122, 126.5], shoulder = from(hip, 283, LIMB.torso), arm = straightArm(shoulder, 292), leg = legAt(hip, 73, 75);
      return { hip, shoulder, head: 302, breath: t * 1.3, nearLeg: leg, farLeg: leg, nearToe: -8, farToe: -8, nearArm: arm, farArm: arm };
    }
  },
  bird_dog: {
    ...LOW, name: 'Bird dog', props: MAT,
    main: ['belly'], helps: ['glutes'],
    phases: [['Reach', 2, 0, 1, 0], ['Return', 2, 1, 0, 0], ['Other side', 2, 0, 1, 1], ['Return', 2, 1, 0, 1]],
    pose(t, side) {
      const hip = [113, 100], shoulder = from(hip, 85, LIMB.torso);
      const a = side ? 0 : t, b = side ? t : 0;
      const arm = v => straightArm(shoulder, mix(179, 86, v));
      const leg = v => legAt(hip, mix(180, 266, v), mix(268, 266, v));
      return {
        hip, shoulder, head: 97, nearArm: arm(a), farArm: arm(b), nearLeg: leg(b), farLeg: leg(a),
        nearToe: mix(268, 190, b), farToe: mix(268, 190, a)
      };
    }
  },
  // No equipment.
  wall_sit: {
    ...TALL, name: 'Wall sit', props: wallAt(82),
    main: ['quads'], helps: ['glutes'],
    phases: [['Breathe in', 3, 0, 1], ['Breathe out', 3, 1, 0]],
    pose(t) {
      const hip = [95, 105], shoulder = from(hip, 0, LIMB.torso), leg = x => legTo(hip, [x, ANKLE_Y]), arm = armTo(shoulder, [114, 98], 1);
      return { hip, shoulder, head: 2, breath: t * 1.3, nearLeg: leg(124), farLeg: leg(128), nearArm: arm, farArm: arm };
    }
  },
  wide_squat: {
    ...TALL, name: 'Wide squat',
    main: ['quads'], helps: ['inner_thighs'],
    phases: [['Lower', 3, 0, 1], ['Stand up', 1, 1, 0]],
    front: t => [handsTogether, noBell, true, { y: mix(80, 104, t), feet: [[92, ANKLE_Y], [148, ANKLE_Y]] }]
  },
  standing_hinge: {
    ...TALL, name: 'Standing hip hinge',
    main: ['glutes'], helps: ['hams'],
    phases: [['Hinge back', 3, 0, 1], ['Stand up', 1, 1, 0]],
    pose: t => MOVES.hip_hinge.pose(t)
  },
  single_leg_reach: {
    ...TALL, name: 'Single-leg reach', track: p => p.nearArm[1],
    main: ['glutes'], helps: ['hams', 'lower_back'], oneSide: true,
    phases: [['Reach down', 3, 0, 1], ['Stand up', 1, 1, 0]],
    pose: t => ({ ...MOVES.single_leg_rdl.pose(t), bell: [] })
  },
  bridge_march: {
    ...LOW, name: 'Bridge march', props: MAT,
    main: ['glutes'], helps: ['hams'],
    phases: [['Lift a foot', 1, 0, 1, 0], ['Down', 1, 1, 0, 0], ['Other foot', 1, 0, 1, 1], ['Down', 1, 1, 0, 1]],
    pose(t, side) {
      const p = MOVES.hip_bridge.pose(1), leg = (x, v) => legTo(p.hip, mixPt([x, ANKLE_Y], [x - 7, 103], v));
      return { ...p, nearLeg: leg(155, side ? 0 : t), farLeg: leg(160, side ? t : 0) };
    }
  },
  still_lunge: {
    ...TALL, name: 'Bodyweight split squat', track: p => p.hip,
    main: ['quads', 'glutes'], helps: ['hams'],
    phases: [['Lower', 2, 0, 1], ['Drive up', 1, 1, 0]],
    pose(t) {
      const p = MOVES.split_squat.pose(t), arm = armTo(p.shoulder, [p.hip[0] + 5, p.hip[1] - 6], 1);
      return { ...p, bell: [], nearArm: arm, farArm: arm };
    }
  },
  side_lunge: {
    ...TALL, name: 'Side lunge',
    main: ['quads'], helps: ['inner_thighs'],
    phases: [['Step out', 2, 0, 1, 0], ['Back', 1, 1, 0, 0], ['Other side', 2, 0, 1, 1], ['Back', 1, 1, 0, 1]],
    front: (t, side) => [handsTogether, noBell, true, turned(side, { x: mix(120, 86, t), y: mix(76.4, 101, t), feet: [[mix(109, 68, t), ANKLE_Y - Math.sin(Math.PI * t) * 5], [131, ANKLE_Y]] })]
  },
  cossack_squat: {
    ...TALL, name: 'Cossack squat',
    main: ['quads'], helps: ['inner_thighs'],
    phases: [['Lower', 3, 0, 1, 0], ['Rise', 1, 1, 0, 0], ['Other side', 3, 0, 1, 1], ['Rise', 1, 1, 0, 1]],
    front: (t, side) => [handsTogether, noBell, true, turned(side, { x: mix(120, 95, t), y: mix(84, 108, t), feet: [[86, ANKLE_Y], [154, ANKLE_Y]] })]
  },
  side_leg_raise: {
    ...TALL, name: 'Side leg raise', props: wallAt(160),
    main: ['hips'],
    phases: [['Lift', 1, 0, 1], ['Lower', 2, 1, 0]],
    front: t => [(shoulder, s) => armTo(shoulder, s > 0 ? [159, 66] : [106, 76], 1), noBell, true, { y: 76.4, feet: [from([114, 76.4], mix(185, 228, t), 56.8), [131, ANKLE_Y]] }]
  },
  calf_raise: {
    ...TALL, name: 'Calf raise', props: wallAt(149), track: p => p.hip,
    main: ['calves'],
    phases: [['Rise up', 1, 0, 1], ['Hold', 1, 1, 1], ['Lower', 2, 1, 0]],
    pose(t) {
      const y = mix(ANKLE_Y, 125, t), hip = [113, y - 56], shoulder = from(hip, 2, LIMB.torso), leg = x => legTo(hip, [x, y]), arm = armTo(shoulder, [147, 54], 1);
      return { hip, shoulder, head: 1, nearLeg: leg(111), farLeg: leg(115), nearToe: mix(90, 128, t), farToe: mix(90, 128, t), nearArm: arm, farArm: arm };
    }
  },
  wall_push_up: {
    ...TALL, name: 'Wall push-up', props: wallAt(149),
    main: ['chest'], helps: ['triceps', 'shoulders'],
    phases: [['Lower', 2, 0, 1], ['Push', 1, 1, 0]],
    pose(t) {
      const ankle = [80, 131], up = mix(19, 33, t), at = len => from(ankle, up, len);
      const hip = at(LIMB.shin + LIMB.thigh), shoulder = at(LIMB.shin + LIMB.thigh + LIMB.torso), leg = [at(LIMB.shin), ankle], arm = armTo(shoulder, [146, 50], 1);
      return { hip, shoulder, head: up - 4, nearLeg: leg, farLeg: leg, nearToe: 104, farToe: 104, nearArm: arm, farArm: arm };
    }
  },
  knee_push_up: {
    ...LOW, name: 'Knee push-up', props: MAT,
    main: ['chest'], helps: ['triceps', 'shoulders'],
    phases: [['Lower', 2, 0, 1], ['Push', 1, 1, 0]],
    pose(t) {
      const knee = [70, 129], up = mix(63, 83, t), hip = from(knee, up, LIMB.thigh), shoulder = from(knee, up, LIMB.thigh + LIMB.torso);
      const leg = [knee, from(knee, 286, LIMB.shin)], arm = [mixPt([133, 115], [122, 117], t), [134, 130.5]]; // elbows flare towards the viewer
      return { hip, shoulder, head: up + 6, nearLeg: leg, farLeg: leg, nearToe: 330, farToe: 330, nearArm: arm, farArm: arm };
    }
  },
  floor_dip: {
    ...TALL, box: '20 34 200 110', height: 140, name: 'Floor dip', props: MAT,
    main: ['triceps'], helps: ['shoulders'],
    phases: [['Lower', 2, 0, 1], ['Push', 1, 1, 0]],
    pose(t) {
      const hip = mixPt([112, 119], [112, 124], t), shoulder = from(hip, mix(-37, -56, t), LIMB.torso), arm = armTo(shoulder, [88, 130.5], 1);
      return { hip, shoulder, head: mix(-6, -12, t), nearLeg: legTo(hip, [152, ANKLE_Y]), farLeg: legTo(hip, [156, ANKLE_Y]), nearArm: arm, farArm: arm };
    }
  },
  archer_push_up: {
    ...LOW, name: 'Archer push-up', props: MAT,
    main: ['chest'], helps: ['triceps', 'shoulders'],
    phases: [['Lower', 3, 0, 1], ['Push', 1, 1, 0]],
    pose(t) {
      const p = MOVES.push_up.pose(t), hand = [172, 130.5];
      return { ...p, farArm: [mixPt(p.shoulder, hand, 0.53), hand] };
    }
  },
  doorway_row: {
    ...TALL, name: 'Doorway row', props: wallAt(154),
    main: ['back'], helps: ['biceps'],
    phases: [['Pull in', 1, 0, 1], ['Lean back', 3, 1, 0]],
    pose(t) {
      const ankle = [148, ANKLE_Y], up = mix(-19, -5, t), at = len => from(ankle, up, len);
      const hip = at(LIMB.shin + LIMB.thigh), shoulder = at(LIMB.shin + LIMB.thigh + LIMB.torso), leg = [at(LIMB.shin), ankle], arm = armTo(shoulder, [155, 54], 1);
      return { hip, shoulder, head: up + 6, nearLeg: leg, farLeg: leg, nearArm: arm, farArm: arm };
    }
  },
  wall_slide: {
    ...TALL, box: '20 -10 200 154', name: 'Wall slide', props: '<rect x="66" y="-4" width="108" height="142" fill="#8A5E08" opacity=".14"/>',
    main: ['shoulders'], helps: ['triceps'],
    phases: [['Slide up', 2, 0, 1], ['Slide down', 2, 1, 0]],
    front: t => [(shoulder, s) => { const elbow = from(shoulder, s * mix(104, 38, t), LIMB.upperArm); return [elbow, from(elbow, s * mix(6, 16, t), LIMB.forearm)]; }, noBell]
  },
  elbow_press: {
    ...LOW, name: 'Lying elbow press', props: MAT,
    main: ['back'], helps: ['shoulders'],
    phases: [['Press up', 1, 0, 1], ['Hold', 2, 1, 1], ['Lower', 2, 1, 0]],
    pose(t) {
      const hip = [130, 126], shoulder = from(hip, mix(270.8, 289, t), LIMB.torso), arm = [[104, 129.5], [104, 111.5]];
      return { hip, shoulder, head: mix(271, 296, t), nearLeg: legTo(hip, [162, ANKLE_Y]), farLeg: legTo(hip, [167, ANKLE_Y]), nearArm: arm, farArm: arm };
    }
  },
  y_raise: {
    ...LOW, name: 'Lying Y raise', props: MAT, track: p => p.nearArm[1],
    main: ['back'], helps: ['shoulders'],
    phases: [['Lift', 1, 0, 1], ['Hold', 1, 1, 1], ['Lower', 2, 1, 0]],
    pose(t) {
      const hip = [104, 126.5], shoulder = from(hip, 85, LIMB.torso), arm = straightArm(shoulder, mix(97, 66, t)), leg = [from(hip, 269, LIMB.thigh), from(hip, 269, LIMB.thigh + LIMB.shin)];
      return { hip, shoulder, head: 88, nearLeg: leg, farLeg: leg, nearToe: 262, farToe: 262, nearArm: arm, farArm: arm };
    }
  },
  knee_side_plank: {
    ...LOW, name: 'Knee side plank lift', props: MAT, track: p => p.hip,
    main: ['waist'], helps: ['shoulders', 'glutes'],
    phases: [['Lift hips', 1, 0, 1], ['Hold', 1, 1, 1], ['Lower', 2, 1, 0]],
    pose(t) {
      const hip = mixPt([99, 125], [97, 111], t), knee = [73, 129], leg = [knee, from(knee, 264, LIMB.shin)];
      return sideHold(hip, [130, 110.5], leg, 250);
    }
  },
  side_plank: {
    ...LOW, name: 'Side plank lift', props: MAT, track: p => p.hip,
    main: ['waist'], helps: ['shoulders', 'glutes'],
    phases: [['Lift hips', 1, 0, 1], ['Hold', 1, 1, 1], ['Lower', 2, 1, 0]],
    pose(t) {
      const hip = mixPt([106, 125], [105, 112], t), ankle = [50, 129];
      return sideHold(hip, [140, 110.5], [mixPt(hip, ankle, 0.51), ankle], 110);
    }
  },
  mountain_climber: {
    ...LOW, name: 'Slow mountain climber', props: MAT,
    main: ['belly'], helps: ['quads'],
    phases: [['Knee in', 1, 0, 1, 0], ['Back', 1, 1, 0, 0], ['Other knee', 1, 0, 1, 1], ['Back', 1, 1, 0, 1]],
    pose(t, side) {
      const p = MOVES.push_up.pose(0), hip = [106, 99], back = legTo(hip, [54, 127]);
      const leg = v => v ? legAt(hip, mix(240, 128, v), mix(241, 262, v) + Math.sin(Math.PI * v) * 14) : back;
      const near = side ? 0 : t, far = side ? t : 0, toe = v => mix(160, 235, Math.min(1, v * 4));
      return { ...p, hip, nearLeg: leg(near), farLeg: leg(far), nearToe: toe(near), farToe: toe(far) };
    }
  },
  bicycle_crunch: {
    ...LOW, name: 'Bicycle crunch', props: MAT,
    main: ['belly'], helps: ['waist'],
    phases: [['Knee in', 1, 0, 1, 0], ['Back', 1, 1, 0, 0], ['Other knee', 1, 0, 1, 1], ['Back', 1, 1, 0, 1]],
    pose(t, side) {
      const hip = [122, 126.5], shoulder = from(hip, mix(284, 294, t), LIMB.torso), head = mix(296, 308, t);
      const leg = (tuck, reach) => legAt(hip, mix(8, -18, tuck) + 66 * reach, mix(92, 78, tuck) - 14 * reach);
      const hand = from(shoulder, head - 14, 15), arm = lift => [from(shoulder, 350 + lift * 25, 16), hand];
      return {
        hip, shoulder, head, nearLeg: side ? leg(0, t) : leg(t, 0), farLeg: side ? leg(t, 0) : leg(0, t),
        nearToe: 0, farToe: 0, nearArm: arm(side ? t : 0), farArm: arm(side ? 0 : t)
      };
    }
  },
  standing_march: {
    ...TALL, name: 'Standing march',
    main: ['quads'], helps: ['belly'],
    phases: [['Knee up', 1, 0, 1, 0], ['Down', 1, 1, 0, 0], ['Other knee', 1, 0, 1, 1], ['Down', 1, 1, 0, 1]],
    pose: (t, side) => MOVES.march.pose(t, side)
  },
  // The cool-down. The figure eases into each stretch and stays there.
  quad_stretch: {
    ...TALL, ...STRETCH, name: 'Front of thigh stretch', props: wallAt(149),
    main: ['quads'], oneSide: true,
    pose(t) {
      const hip = [113, 77], shoulder = from(hip, 2, LIMB.torso), leg = legAt(hip, mix(182, 186, t), mix(180, 344, t));
      return {
        hip, shoulder, head: 1, nearLeg: leg, farLeg: legTo(hip, [115, ANKLE_Y]), nearToe: mix(90, 290, t),
        nearArm: armTo(shoulder, mixPt([111, 78], [leg[1][0] - 2, leg[1][1] - 3], t), -1), farArm: armTo(shoulder, [147, 58], 1)
      };
    }
  },
  hamstring_stretch: {
    ...TALL, ...STRETCH, name: 'Back of thigh stretch',
    main: ['hams'], helps: ['calves'], oneSide: true,
    pose(t) {
      const hip = mixPt([115, 79.5], [97, 90], t), shoulder = from(hip, mix(4, 72, t), LIMB.torso), leg = legTo(hip, [134, ANKLE_Y]);
      const arm = armTo(shoulder, mixPt([119, 80], [122, 111], t), 1);
      return { hip, shoulder, head: mix(4, 78, t), nearLeg: leg, farLeg: legTo(hip, [100, ANKLE_Y]), nearArm: arm, farArm: arm };
    }
  },
  glute_stretch: {
    ...TALL, ...STRETCH, name: 'Seated hip stretch', props: chairBehind(0),
    main: ['glutes'], oneSide: true,
    // The bent knee points at the viewer, so that thigh and shin look short.
    pose(t) {
      const hip = [90, 102], shoulder = from(hip, mix(3, 42, t), LIMB.torso), far = legTo(hip, [119, ANKLE_Y]), ankle = [far[0][0] + 2, far[0][1] - 7], knee = [106, 101];
      return {
        hip, shoulder, head: mix(3, 48, t), nearLeg: [knee, ankle], farLeg: far, nearToe: 55,
        nearArm: armTo(shoulder, [105, 96], 1), farArm: armTo(shoulder, [ankle[0] - 2, ankle[1] - 3], 1)
      };
    }
  },
  chest_stretch: {
    ...TALL, ...STRETCH, name: 'Chest stretch',
    main: ['chest'], helps: ['shoulders'],
    pose(t) {
      const hip = mixPt([112, 77], [115, 77], t), shoulder = from(hip, mix(2, -5, t), LIMB.torso), arm = straightArm(shoulder, mix(183, 238, t));
      return { hip, shoulder, head: mix(1, -14, t), breath: t * 1.3, nearLeg: legTo(hip, [111, ANKLE_Y]), farLeg: legTo(hip, [116, ANKLE_Y]), nearArm: arm, farArm: arm };
    }
  },
  back_stretch: {
    ...TALL, ...STRETCH, name: 'Upper back stretch',
    main: ['back'], helps: ['shoulders'],
    pose(t) {
      const hip = mixPt([112, 77], [106, 78], t), shoulder = from(hip, mix(2, 14, t), LIMB.torso), arm = straightArm(shoulder, mix(174, 92, t));
      return { hip, shoulder, head: mix(2, 58, t), nearLeg: legTo(hip, [111, ANKLE_Y]), farLeg: legTo(hip, [116, ANKLE_Y]), nearArm: arm, farArm: arm };
    }
  },
  shoulder_stretch: {
    ...TALL, ...STRETCH, name: 'Shoulder stretch',
    main: ['shoulders'], oneSide: true,
    front: t => [(shoulder, s) => s > 0 ? straightArm(shoulder, mix(174, 263, t)) : armTo(shoulder, mixPt([106, 79], [117, 54], t), 1), noBell]
  },
  triceps_stretch: {
    ...TALL, ...STRETCH, box: '20 -10 200 154', name: 'Back of arm stretch',
    main: ['triceps'], oneSide: true,
    front: t => [(shoulder, s) => {
      if (s < 0) return armTo(shoulder, mixPt([106, 79], [127, 17], Math.max(0, t * 2 - 1)), -1);
      const elbow = from(shoulder, mix(172, 4, t), LIMB.upperArm);
      return [elbow, from(elbow, mix(176, 292, t), mix(LIMB.forearm, 13, t))];
    }, noBell]
  }
};

// Everything to draw at one moment of a move.
export const partsAt = (move, t, side = 0) => move.front ? frontFigure(move, ...move.front(t, side)) : figure(move.pose(t, side), move);

// Exercises that name two movements let you switch between them.
export const DEMO_VARIANTS = { plank_deadbug: ['plank', 'dead_bug'], deadbug_birddog: ['dead_bug', 'bird_dog'] };
