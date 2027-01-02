// Top-down pictures of the finished dishes, drawn in code. The default export takes the ID of a meal and gives an <svg> that fills its box.
// Every picture is made once from a fixed seed and kept. Each call gets its own ids, so copies can share a page.
// Light comes from the top left. Sizes are in the 200 x 200 box.
export default (() => {
  const TAU = Math.PI * 2, SHADE = '#1d0c03';
  const f = v => String(Math.round(v * 10) / 10).replace(/^(-?)0\./, '$1.');
  const xy = p => f(p[0]) + ' ' + f(p[1]);
  const r1 = v => Math.round(v * 10) / 10;
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

  // Smooth closed shape and smooth open line through points. Shapes are written with short relative steps:
  // corners sit on a 0.2 grid, so the halfway points are exact and "t" can follow on by itself.
  const rel = (a, b) => { const u = f(a), v = f(b); return u + (v[0] === '-' || (v[0] === '.' && u.includes('.')) ? '' : ' ') + v; };
  const shape = p => {
    const g = p.map(q => [grid(q[0]), grid(q[1])]), m = g.map((q, i) => mid(q, g[(i + 1) % g.length])), s = m.at(-1);
    return `M${xy(s)}q${rel(g[0][0] - s[0], g[0][1] - s[1])}${gap(rel(m[0][0] - s[0], m[0][1] - s[1]))}t` + m.slice(1).map((q, i) => rel(q[0] - m[i][0], q[1] - m[i][1])).reduce((d, t) => d + gap(t)).trim() + 'z';
  };
  const gap = t => t[0] === '-' ? t : ' ' + t;
  const grid = v => Math.round(v * 5) / 5;
  const line = p => {
    const g = p.map(q => [grid(q[0]), grid(q[1])]);
    if (g.length < 3) return `M${xy(g[0])}l${rel(g[1][0] - g[0][0], g[1][1] - g[0][1])}`;
    let was = g[0], d = `M${xy(was)}q${rel(g[1][0] - was[0], g[1][1] - was[1])}`;
    for (let i = 1; i < g.length - 1; i++) { const to = i === g.length - 2 ? g.at(-1) : mid(g[i], g[i + 1]), t = rel(to[0] - was[0], to[1] - was[1]); d += i === 1 ? gap(t) : 't' + t; was = to; }
    return d;
  };
  // Straight sides with rounded corners.
  const corners = (p, r) => {
    const near = (q, o) => { const d = Math.hypot(o[0] - q[0], o[1] - q[1]), t = Math.min(r / d, .5); return [r1(q[0] + (o[0] - q[0]) * t), r1(q[1] + (o[1] - q[1]) * t)]; };
    let was, d = '';
    p.forEach((q, i) => { const a = near(q, p.at(i - 1)), b = near(q, p[(i + 1) % p.length]); d += (was ? `l${rel(a[0] - was[0], a[1] - was[1])}` : `M${xy(a)}`) + `q${rel(q[0] - a[0], q[1] - a[1])}${gap(rel(b[0] - a[0], b[1] - a[1]))}`; was = b; });
    return d + 'z';
  };
  const oval = (x, y, rx, ry = rx) => `M${f(x - rx)} ${f(y)}a${f(rx)} ${f(ry)} 0 1 0 ${f(rx * 2)} 0a${f(rx)} ${f(ry)} 0 1 0 ${f(-rx * 2)} 0Z`;
  // Row by row, so the steps between points stay short.
  const tidy = p => p.map(q => [Math.floor(q[1] / 9), q]).sort((a, b) => a[0] - b[0] || (a[0] % 2 ? b[1][0] - a[1][0] : a[1][0] - b[1][0])).map(q => q[1]);
  // Tiny dots, drawn as very short strokes.
  const dots = p => { let was = [0, 0]; return tidy(p).map(q => { const a = [r1(q[0]), r1(q[1])], t = `m${rel(a[0] - was[0], a[1] - was[1])}h0`; was = a; return t; }).join(''); };
  const many = (n, at) => Array.from({ length: n }, () => at());
  // Moves points from a food's own space (centre 0,0) to its place in the picture.
  const place = (x, y, rot = 0, s = 1) => { const a = rot * Math.PI / 180, c = Math.cos(a) * s, d = Math.sin(a) * s; return p => [x + p[0] * c - p[1] * d, y + p[0] * d + p[1] * c]; };

  // Drawing kit for one picture. Ids are capitals after "~", and "~" becomes a new prefix in small letters on every call.
  function kit(seed) {
    let state = seed * 7919 % 2147483647, n = 0;
    const defs = [], out = [], known = {};
    const rand = () => (state = state * 16807 % 2147483647) / 2147483647;
    const id = () => { let s = '', v = n++; do s = String.fromCharCode(65 + v % 26) + s; while ((v = Math.floor(v / 26) - 1) >= 0); return '~' + s; };
    const stops = s => s.split(' ').map((t, i, all) => { const c = t.match(/^[^:/]+/)[0], at = t.match(/:([\d.]+)/)?.[1], o = t.match(/\/([\d.]+)/)?.[1]; return `<stop offset="${at ?? f(i / (all.length - 1))}" stop-color="${c}"${o ? ` stop-opacity="${o}"` : ''}/>`; }).join('');
    const once = (key, make) => known[key] ||= (i => (defs.push(make(i)), `url(#${i})`))(id());
    const k = {
      rand, id, defs, out,
      r: (a, b) => a + rand() * (b - a),
      pick: a => a[Math.floor(rand() * a.length)],
      add: s => { out.push(s); },
      // Colours are "colour/opacity:offset" with spaces between. Opacity and offset can be left out.
      lin: (s, x2 = 1, y2 = 1) => once(`l${s}${x2}${y2}`, i => `<linearGradient id="${i}" x2="${x2}" y2="${y2}">${stops(s)}</linearGradient>`),
      rad: (s, cx = .34, cy = .28, r = .85) => once(`r${s}${cx}${cy}${r}`, i => `<radialGradient id="${i}" cx="${cx}" cy="${cy}" r="${r}">${stops(s)}</radialGradient>`),
      across: (s, a, b) => once(`a${s}${a}${b}`, i => `<linearGradient id="${i}" gradientUnits="userSpaceOnUse" x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}">${stops(s)}</linearGradient>`),
      def: d => { const i = id(); defs.push(`<path id="${i}" d="${d}"/>`); return i; },
      clip: d => { const i = id(); defs.push(`<clipPath id="${i}"><path d="${d}"/></clipPath>`); return i; },
      sprite: s => { const i = id(); defs.push(`<g id="${i}">${s}</g>`); return i; },
      put: (i, x, y, rot = 0, s = 1) => k.add(`<use href="#${i}" transform="translate(${f(x)} ${f(y)})${rot ? ` rotate(${Math.round(rot)})` : ''}${s !== 1 ? ` scale(${Math.round(s * 100) / 100})` : ''}"/>`),
      // Drawn inside a clip.
      within: (d, draw) => { k.add(`<g clip-path="url(#${k.clip(d)})">`); draw(); k.add('</g>'); }
    };
    // Even but natural random points in an oval. `keep` can refuse a point.
    k.area = (x, y, rx, ry = rx, rot = 0, keep) => {
      const m = place(x, y, rot), past = [];
      return () => {
        let best, far = -1;
        for (let t = 0; t < 14 && !(t > 5 && best); t++) {
          const a = rand() * TAU, q = Math.sqrt(rand()), p = m([Math.cos(a) * q * rx, Math.sin(a) * q * ry]);
          if (keep && !keep(p)) continue;
          const d = Math.min(...past.slice(-60).map(o => (o[0] - p[0]) ** 2 + (o[1] - p[1]) ** 2), 1e9);
          if (d > far) { far = d; best = p; }
        }
        best ||= [-50, -50];
        past.push(best);
        return best;
      };
    };
    k.blob = (x, y, rx, ry = rx, { n = 9, j = .1, rot = 0 } = {}) => {
      const m = place(x, y, rot), o = rand() * TAU;
      return shape(Array.from({ length: n }, (_, i) => { const a = o + i / n * TAU, q = 1.05 + k.r(-j, j); return m([Math.cos(a) * rx * q, Math.sin(a) * ry * q]); }));
    };
    // Soft shadow under a shape: a few wide, faint copies.
    k.shadow = (i, h = 1, o = 1) => k.add(`<g transform="translate(${f(h * 1.3)} ${f(h * 2)})" fill="${SHADE}" stroke="${SHADE}" stroke-linejoin="round">${(h < .75 ? [[0, .22], [3, .14]] : h > 1.55 ? [[0, .11], [1.4, .08], [2.8, .07], [4.2, .05], [5.6, .04], [7, .03]] : [[0, .16], [2, .11], [4, .08], [6.4, .05]]).map(([w, q]) => `<use href="#${i}" stroke-width="${f(w * h)}" opacity="${f(q * o * 100) / 100}"/>`).join('')}</g>`);
    // One piece of food: shadow, thickness, colour, then a darker lower edge and a lighter upper edge.
    k.piece = (d, { fill, h = 1, depth = 0, side, lo = .22, hi = .45, w = 4, loC = '#3a1605', hiC = '#fff', edge, inner } = {}) => {
      const i = k.def(d), use = a => k.add(`<use href="#${i}" ${a}/>`);
      if (h) k.shadow(i, h);
      if (depth) { const steps = Math.ceil(depth / 1.2); k.add(`<g fill="${side}" stroke="${side}" stroke-width=".4">`); for (let s = steps; s; s--) use(`y="${f(depth * s / steps)}" x="${f(depth * .45 * s / steps)}"`); k.add('</g>'); }
      use(`fill="${fill}"${edge ? ` stroke="${edge}" stroke-width=".7"` : ''}`);
      if (inner || lo || hi) {
        const c = id(); defs.push(`<clipPath id="${c}"><use href="#${i}"/></clipPath>`);
        k.add(`<g clip-path="url(#${c})">`); inner?.();
        if (w < 4) k.add(`<g fill="none" stroke-width="${f(w)}">` + (lo ? `<use href="#${i}" x="${f(-w * .3)}" y="${f(-w * .4)}" stroke="${loC}" opacity="${f(lo * 13) / 10}"/>` : '') + (hi ? `<use href="#${i}" x="${f(w * .3)}" y="${f(w * .36)}" stroke="${hiC}" stroke-width="${f(w * .55)}" opacity="${f(hi * 9) / 10}"/>` : '') + '</g>');
        else if (lo) k.add(`<g fill="none" stroke="${loC}" transform="translate(${f(-w * .28)} ${f(-w * .36)})"><use href="#${i}" stroke-width="${f(w * 1.7)}" opacity="${lo * .5}"/><use href="#${i}" stroke-width="${f(w * .8)}" opacity="${lo}"/></g>`);
        if (hi && w >= 4) k.add(`<g fill="none" stroke="${hiC}" transform="translate(${f(w * .24)} ${f(w * .3)})"><use href="#${i}" stroke-width="${f(w * .9)}" opacity="${f(hi * 40) / 100}"/><use href="#${i}" stroke-width="${f(w * .35)}" opacity="${f(hi * 70) / 100}"/></g>`);
        k.add('</g>');
      }
      return i;
    };
    k.stroke = (d, c, w, o) => k.add(`<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"${o ? ` opacity="${o}"` : ''}/>`);
    k.fill = (d, c, o) => k.add(`<path d="${d}" fill="${c}"${o ? ` opacity="${o}"` : ''}/>`);
    // Heaped grains or shreds: layers of short strokes, each with its own shade and shine.
    k.heap = ({ at, n, layers = 5, len = [2, 3], w: width = 1.8, colors, shade, shine = '#fff', so = .5, bend = 0, lift = 1, ang, cut }) => {
      k.add(`<g fill="none"${cut ? '' : ' stroke-linecap="round"'}>`);
      for (let l = 0; l < layers; l++) {
        let d = '', was = [0, 0];
        for (const p of tidy(Array.from({ length: Math.round(n / layers) }, at))) {
          const a = ang === undefined ? rand() * TAU : ang + k.r(-.6, .6), q = k.r(...len), dx = Math.cos(a) * q, dy = Math.sin(a) * q, b = bend * k.r(-1, 1) * q;
          const to = [r1(p[0]), r1(p[1])], end = [r1(dx), r1(dy)];
          d += `m${rel(to[0] - was[0], to[1] - was[1])}` + (bend ? `q${rel(dx / 2 - dy / q * b, dy / 2 + dx / q * b)}${gap(rel(...end))}` : `l${rel(...end)}`);
          was = [to[0] + end[0], to[1] + end[1]];
        }
        const i = k.def(d), w = Array.isArray(width) ? width[l % width.length] : width;
        k.add(`<use href="#${i}" x="${f(w * .22 * lift)}" y="${f(w * .34 * lift)}" stroke="${shade}" stroke-width="${f(w * 1.25)}"/><use href="#${i}" stroke="${colors[l % colors.length]}" stroke-width="${w}"/>` + (so ? `<use href="#${i}" x="${f(-w * .16)}" y="${f(-w * .2)}" stroke="${shine}" stroke-width="${f(w * .3)}" opacity="${so}"/>` : ''));
      }
      k.add('</g>');
    };
    // Soft lumps (curds, egg, tomato, leaf): a shadow, a body and a lighter top on each.
    k.lumps = ({ at, n, layers = 3, size = [3, 5], flat = .75, colors, top, shade = SHADE, so = .35, to = .8, n2 = 7, j = .22, gloss = 0 }) => {
      for (let l = 0; l < layers; l++) {
        let d = '', t = '', g = '';
        for (const [x, y] of many(Math.round(n / layers), at)) {
          const q = k.r(...size), rot = rand() * 180;
          d += k.blob(x, y, q, q * flat, { n: n2, j, rot });
          t += k.blob(x - q * .12, y - q * .16, q * .62, q * flat * .56, { n: 5, j: .2, rot });
          if (gloss) g += `M${f(x - q * .45)} ${f(y - q * .2)}q${f(q * .15)} ${f(-q * .3)} ${f(q * .5)} ${f(-q * .26)}`;
        }
        const i = k.def(d), c = colors[l % colors.length];
        k.add(`<use href="#${i}" x=".7" y="1.1" fill="${shade}" opacity="${so}"/><use href="#${i}" fill="${c}"/>`);
        k.fill(t, Array.isArray(top) ? top[l % top.length] : top, to);
        if (gloss) k.stroke(g, '#fff', .8, gloss);
      }
    };
    // Bright drops and streaks on wet food.
    k.wet = (at, n, c = '#fff', o = .6, len = [2, 5], w = 1) => { let d = ''; for (let i = 0; i < n; i++) { const [x, y] = at(), q = k.r(...len); d += `M${xy([x, y])}q${f(q * .3)} ${f(-q * .45)} ${f(q)} ${f(-q * .5)}`; } k.stroke(d, c, w, o); };
    // Oil floating on a soup or stew.
    k.oil = (at, n, size, c, rim, o = .75) => { k.add(`<g fill="none" stroke-linecap="round" opacity="${o}">`); [[.15, .5], [.5, .32], [1, .18]].forEach(([q, part]) => { const i = k.def(dots(many(Math.max(1, Math.round(n * part)), at))), w = 2 * (size[0] + (size[1] - size[0]) * q); k.add(`<use href="#${i}" stroke="${rim}" stroke-width="${f(w + .9)}"/><use href="#${i}" x=".3" y=".3" stroke="${c}" stroke-width="${f(w)}"/>`); }); k.add('</g>'); };
    // Everything drawn by fn, kept as one sprite.
    k.keep = fn => { const from = out.length; fn(); return k.sprite(out.splice(from).join('')); };
    return k;
  }

  /* ---------- Plates, bowls and leaves ---------- */
  const X = 100, Y = 98, R = 93;
  function ground(k, r = R, x = X, y = Y, h = 4) { k.fill(oval(x + h * .5, y + h, r + 1), k.rad(`${SHADE}/.55 ${SHADE}/.5:.9 ${SHADE}/0`, .5, .5, .5)); }
  function plate(k, { x = X, y = Y, r = R, well = .81, rim = '#fdfcf9 #f1eee7 #d9d4c9', floor = '#eeeae2 #f8f6f1 #ffffff', band, line, edge = '#bdb6a8', speck, glaze = .8, h = 4 } = {}) {
    ground(k, r, x, y, h);
    const c = (q, a) => k.add(`<circle cx="${x}" cy="${y}" r="${f(q)}" ${a}/>`), w = r * well;
    c(r, `fill="${k.lin(rim)}" stroke="${edge}" stroke-width=".8"`);
    c(r - 1.6, `fill="none" stroke="${k.lin('#fff/.95 #fff/.1:.5 #000/.12')}" stroke-width="1.6"`);
    c(r - .4, `fill="${k.rad('#fff/0:.8 #fff/.3:.87 #fff/0:.94 #1d0c03/.16', .5, .5, .5)}"`);
    if (band) c(r - band[1] / 2 - (band[2] || 0), `fill="none" stroke="${band[0]}" stroke-width="${band[1]}"`);
    if (line) c(line[1], `fill="none" stroke="${line[0]}" stroke-width="${line[2]}"`);
    c(w + 2.2, `fill="${k.lin('#000/.16 #000/.03:.5 #fff/.7')}"`);
    c(w, `fill="${k.lin(floor)}"`);
    c(w - 2, `fill="none" stroke="${k.lin('#000/.1 #000/0:.45')}" stroke-width="4"`);
    if (speck) { k.stroke(dots(many(70, k.area(x, y, r - 3))), speck, 1.1, .5); }
    if (glaze) { k.stroke(arc(x, y, r * .9, 203, 246), '#fff', f(r * .026), glaze); k.stroke(arc(x, y, r * .9, 252, 256), '#fff', f(r * .022), glaze); }
  }
  // Shade cast by a rim onto the food inside it, with a thin light on the far side.
  const lipShade = (k, x, y, r, w = 6) => k.add(`<circle cx="${x}" cy="${y}" r="${f(r - w * .4)}" fill="none" stroke="${k.lin('#1d0c03/.42 #1d0c03/.1:.45 #1d0c03/0:.6')}" stroke-width="${w}"/><circle cx="${x}" cy="${y}" r="${f(r - .8)}" fill="none" stroke="${k.lin('#fff/0:.6 #fff/.5')}" stroke-width="1.2"/>`);
  function arc(x, y, r, a, b) { const p = t => [x + r * Math.cos(t * TAU / 360), y + r * Math.sin(t * TAU / 360)]; return `M${xy(p(a))}A${f(r)} ${f(r)} 0 ${b - a > 180 ? 1 : 0} 1 ${xy(p(b))}`; }
  // Deep bowl. Returns the radius of the food inside.
  function bowl(k, { x = X, y = Y, r = R, wall = .13, rim = '#fff #e9e4da #c4bcae', inside = '#cfc7b8 #efeae0 #fff', edge = '#a79d8c', band, h = 4, glaze = .8 } = {}) {
    ground(k, r, x, y, h);
    const c = (q, a) => k.add(`<circle cx="${x}" cy="${y}" r="${f(q)}" ${a}/>`), lip = Math.max(3, r * .055), food = r * (1 - wall);
    c(r, `fill="${k.lin(rim)}" stroke="${edge}" stroke-width=".8"`);
    if (band) c(r - lip * .5, `fill="none" stroke="${band}" stroke-width="${f(lip)}"`);
    c(r - lip * .4, `fill="none" stroke="${k.lin('#fff/.8 #fff/0:.45')}" stroke-width="${f(lip * .4)}"`);
    c(r - lip, `fill="${k.lin(inside)}"`);
    if (glaze) k.stroke(arc(x, y, r - lip * .55, 205, 250), '#fff', f(lip * .35), glaze);
    return food;
  }
  // The black clay grinding bowl, with its rough ridges on the inside.
  function asanka(k, { x = X, y = Y, r = R, clay = '#75594c #46332b:.45 #241814', h = 4 } = {}) {
    ground(k, r, x, y, h);
    const c = (q, a) => k.add(`<circle cx="${x}" cy="${y}" r="${f(q)}" ${a}/>`);
    c(r, `fill="${k.lin(clay)}" stroke="#1a110d" stroke-width=".6"`);
    c(r - 2.4, `fill="none" stroke="${k.lin('#d3b3a0/.9 #a98672/.25:.4 #000/.2')}" stroke-width="1.8"`);
    c(r * .9, `fill="${k.lin('#150d0a #34241d:.6 #5c463b')}"`);
    for (const q of [.875, .85, .825]) c(r * q, `fill="none" stroke="${k.lin('#000/.5 #8d6f60/.6')}" stroke-width=".9" stroke-dasharray="2.2 1.3"`);
    k.stroke(arc(x, y, r * .955, 196, 250), '#f3dccd', f(r * .016), .7);
    return r * .81;
  }
  function calabash(k, { x = X, y = Y, r = R } = {}) {
    ground(k, r, x, y, 4);
    const c = (q, a) => k.add(`<circle cx="${x}" cy="${y}" r="${f(q)}" ${a}/>`);
    c(r, `fill="${k.lin('#d9a45a #a8682b:.5 #6b3a14')}" stroke="#5a2f10" stroke-width=".7"`);
    c(r - 1.7, `fill="none" stroke="${k.lin('#ffe3ad #e2b06a:.5 #a9702f')}" stroke-width="2.6"`);
    c(r - 3.2, `fill="${k.lin('#8a5a28 #c48f4f:.5 #e9c288')}"`);
    return r * .86;
  }
  // Woven straw tray with coloured rings, as made around Bolgatanga.
  function basket(k, { colors = ['#e6c78c', '#b5382a', '#e6c78c', '#e6c78c', '#2e5f57', '#e6c78c', '#d99a2b', '#e6c78c'], r = R } = {}) {
    ground(k, r);
    k.add(`<circle cx="${X}" cy="${Y}" r="${r}" fill="#7c5a2c"/>`);
    let i = 0;
    for (let q = r - 3; q > 8; q -= 5.4, i++) {
      const c = colors[i % colors.length], turn = i % 2 * 2.6;
      k.add(`<g fill="none"><circle cx="${X}" cy="${Y}" r="${f(q)}" stroke="${c}" stroke-width="4.9"/><circle cx="${X}" cy="${Y}" r="${f(q)}" stroke="#4a2c0c" stroke-width="4.9" stroke-dasharray=".8 4.4" stroke-dashoffset="${turn}" opacity=".45"/><circle cx="${X}" cy="${Y}" r="${f(q + .8)}" stroke="#fff" stroke-width="1.3" stroke-dasharray="2.6 2.6" stroke-dashoffset="${turn - 1.4}" opacity=".32"/></g>`);
    }
    k.fill(oval(X, Y, r), k.lin('#fff/.18 #fff/0:.4 #2a1200/.32'));
    k.add(`<circle cx="${X}" cy="${Y}" r="${r - 1}" fill="none" stroke="${k.lin('#f3dcae #a87a3a')}" stroke-width="2.6" stroke-dasharray="4 1"/>`);
  }
  function board(k, { d = oval(X, Y, R), wood = '#d59a5c #b87a3e:.55 #8f5626', grain = '#6e3b14' } = {}) {
    ground(k);
    k.piece(d, { fill: k.lin(wood), h: 0, w: 5, hi: .5, lo: .3, edge: '#6b3a16', inner: () => {
      let g = '', t = '';
      for (let y = -4; y < 205; y += k.r(5, 9)) { const a = k.r(-4, 4), b = k.r(-5, 5); (k.rand() < .5 ? g += `M-2 ${f(y)}q50 ${f(a)} 102 ${f(b)}t102 ${f(a)}` : t += `M-2 ${f(y)}q50 ${f(b)} 102 ${f(a)}t102 ${f(b)}`); }
      k.stroke(g, grain, 1.1, .28); k.stroke(t, grain, .6, .4);
    } });
  }
  // A big green leaf. Points run from the stalk to the tip.
  function leaf(k, { x = X, y = Y, rot = 0, l = 96, w = 62, fill = '#8cb653 #4f8a35:.5 #2c5a20', vein = '#c4dc8b', ribs = 11, tears = 0, h = 1.4 } = {}) {
    const m = place(x, y, rot), up = [], down = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8, q = Math.sin(Math.PI * Math.min(1, t * .94 + .05)) ** .62 * w * (1 + k.r(-.03, .03)); up.push([-l + t * 2 * l, -q]); down.unshift([-l + t * 2 * l, q]); }
    k.piece(shape([...up, [l * 1.1, 0], ...down].map(m)), { fill: k.lin(fill), h, w: 4, hi: .4, lo: .25, loC: '#0c2408', edge: '#2f5a20', inner: () => {
      let a = '';
      for (let i = 1; i < ribs; i++) { const u = -l + i / ribs * 2 * l; for (const s of [-1, 1]) { const p = [[u, 0], [u + l * .16, s * w * .5], [u + l * .24, s * w * 1.05]]; a += line(p.map(m)); } }
      if (a) { const i = k.def(a); k.add(`<g fill="none"><use href="#${i}" x="1" y="1.4" stroke="#1f4715" stroke-width="2.4" opacity=".22"/><use href="#${i}" stroke="${vein}" stroke-width=".7" opacity=".55"/></g>`); }
      k.stroke(line([[-l, 0], [0, 1.5], [l, 0]].map(m)), '#2c5a20', 3.6, .4); k.stroke(line([[-l, 0], [0, .8], [l, 0]].map(m)), vein, 1.8, .9);
    } });
  }

  /* ---------- Foods ---------- */
  function banku(k, x, y, r, tone = '#fffaec #f1e5cb:.45 #cdb68d') {
    k.piece(k.blob(x, y, r, r * .95, { n: 10, j: .025 }), { fill: k.rad(tone, .36, .3, .78), h: r / 16, w: r * .26, lo: .16, hi: .5, loC: '#7a5a26', inner: () => {
      const m = place(x, y, -20, r / 30);
      k.stroke(line([[-20, 6], [-6, 11], [10, 9]].map(m)), '#a88b57', f(r * .05), .3); k.stroke(line([[-19, 8.4], [-6, 13.2], [9, 11.4]].map(m)), '#fff', f(r * .035), .6);
      k.stroke(line([[4, -19], [15, -12], [20, 0]].map(m)), '#a88b57', f(r * .045), .2);
    } });
    k.fill(k.blob(x - r * .34, y - r * .42, r * .27, r * .13, { rot: -38 }), '#fff', .75);
  }
  function eggHalf(k, x, y, rot = 0, s = 1, yolk = '#ffd24a #f8ae22:.6 #e08a12') {
    const m = place(x, y, rot, s), q = m([1.6, 0]);
    k.piece(shape([[-17, 0], [-14.5, -10], [-4, -14.6], [9, -12], [17, -6], [18.6, 0], [17, 6], [9, 12], [-4, 14.6], [-14.5, 10]].map(m)), { fill: k.rad('#fff #fdfaf2:.6 #ddd3c2'), h: s, depth: 1.6 * s, side: '#d8cdb9', w: 3 * s, lo: .13, hi: .9 });
    k.piece(k.blob(q[0] - 2.4 * s, q[1], 8.6 * s, 8.3 * s, { j: .03 }), { fill: k.rad(yolk, .38, .32, .75), h: 0, w: 2.2 * s, lo: .2, hi: .5, loC: '#a04a00', edge: '#f3c766' });
    const g = place(q[0] - 5.4 * s, q[1] - 3.4 * s, -35, s); k.stroke(line([[-2.4, 0], [0, -1], [2.6, 0]].map(g)), '#fff', f(1.5 * s), .8);
  }
  function eggWhole(k, x, y, rot, s = 1, tone = '#fff #fbf7ee:.5 #d3c6b1') {
    const m = place(x, y, rot, s);
    k.piece(shape([[-17, 0], [-14.5, -10], [-4, -14.6], [9, -12], [17, -6], [18.6, 0], [17, 6], [9, 12], [-4, 14.6], [-14.5, 10]].map(m)), { fill: k.rad(tone, .34, .28, .8), h: s * 1.1, w: 5 * s, lo: .14, hi: .8 });
    k.fill(k.blob(x - 5 * s, y - 6 * s, 4.6 * s, 2.2 * s, { rot: -35 }), '#fff', .95);
  }
  // Round slices, kept as small sprites because they repeat.
  const cucumber = k => k.cuc ||= (() => {
    let seeds = ''; for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, p = [Math.cos(a), Math.sin(a)]; seeds += `M${xy([p[0] * 3.1, p[1] * 3.1])}L${xy([p[0] * 5, p[1] * 5])}`; }
    return k.sprite(`<circle cx="1" cy="1.6" r="11.4" fill="${SHADE}" opacity=".2"/><circle cx=".6" cy=".9" r="11" fill="#1f4d1c"/><circle r="10.8" fill="${k.lin('#4f9440 #245a20')}"/><circle r="9.5" fill="${k.rad('#f4fadd #d9ecae:.6 #a9cf77', .42, .38, .7)}"/><circle r="6.1" fill="#eef7cf" stroke="#bfdc8e" stroke-width=".6"/><path d="${seeds}" stroke="#a9c877" stroke-width="1.5" stroke-linecap="round"/><path d="M-7.4-3.4A8.2 8.2 0 0 1-2-8" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity=".85"/>`);
  })();
  const tomatoSlice = k => k.tom ||= (() => {
    let gel = '', seeds = ''; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + .3, m = place(Math.cos(a) * 6.3, Math.sin(a) * 6.3, a * 360 / TAU); gel += shape([[-2.4, 0], [-1, -2.6], [2, -3], [3, 0], [2, 3], [-1, 2.6]].map(m)); for (const p of [[-.4, -1.2], [1.3, .2], [-.3, 1.3]]) { const q = m(p); seeds += `M${xy(q)}h.1`; } }
    return k.sprite(`<circle cx="1" cy="1.7" r="12.4" fill="${SHADE}" opacity=".22"/><circle cx=".5" cy=".8" r="12" fill="#8f1509"/><circle r="11.8" fill="${k.lin('#ee4a2b #bf2010')}"/><circle r="10.4" fill="${k.rad('#ff8a66 #f25a3a:.6 #dc3a20', .4, .36, .7)}"/><path d="${gel}" fill="#d8331a"/><path d="${seeds}" stroke="#ffdf9b" stroke-width="1.5" stroke-linecap="round"/><circle r="1.8" fill="#ffb394" opacity=".8"/><path d="M-8-4A9 9 0 0 1-2.4-8.7" fill="none" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity=".7"/>`);
  })();
  function tomatoWedge(k, x, y, rot = 0, s = 1) {
    const m = place(x, y, rot, s);
    k.piece(shape([[-15, -1], [-8, -8], [0, -10.4], [8, -8], [15, -1], [11, 4], [0, 7], [-11, 4]].map(m)), { fill: k.lin('#ff7550 #e33a1e:.6 #b81d0c'), h: s * .8, w: 2.4 * s, lo: .25, hi: .35, inner: () => {
      k.fill(shape([[-9, 0], [-5, -4.6], [-1.6, -4.4], [-1.8, 2.4], [-6, 3]].map(m)) + shape([[9, 0], [5, -4.6], [1.6, -4.4], [1.8, 2.4], [6, 3]].map(m)), '#ff9a5e', .75);
      k.stroke([[-6, -1], [-4, -2.6], [-3.4, .8], [6, -1], [4, -2.6], [3.4, .8]].map(p => `M${xy(m(p))}h.1`).join(''), '#ffeab3', f(1.7 * s));
      k.stroke(line([[-14, -1], [-8, -7.6], [0, -9.6], [8, -7.6], [14, -1]].map(m)), '#a5150a', f(1.3 * s), .7);
    } });
  }
  function onionRing(k, x, y, r, rot = 0, c = '#b0578e') {
    const m = place(x, y, rot), o = [[-r, 0], [-r * .7, -r * .6], [0, -r * .84], [r * .7, -r * .6], [r, 0], [r * .7, r * .6], [0, r * .84], [-r * .7, r * .6]], i = k.def(shape(o.map(m)));
    k.add(`<g fill="none"><use href="#${i}" x=".7" y="1.2" stroke="${SHADE}" stroke-width="2.6" opacity=".25"/><use href="#${i}" stroke="${c}" stroke-width="2.6"/><use href="#${i}" x="-.2" y="-.2" stroke="#fbeef6" stroke-width="1.5"/></g>`);
  }
  function avocadoSlice(k, x, y, rot = 0, s = 1) {
    const m = place(x, y, rot, s), out = [[-25, 3], [-19, -9], [-7, -15], [7, -15], [19, -9], [25, 3]];
    k.piece(shape([...out, [16, 2], [6, -3], [-6, -3], [-16, 2]].map(m)), { fill: k.across('#7fa63a #cfdc78:.35 #f6efae', m([0, -15]), m([0, -1])), h: s * .8, w: 2 * s, lo: .12, hi: .4, loC: '#5a6a10', inner: () => k.stroke(line(out.map(p => m([p[0] * .97, p[1] * .95 + .4]))), '#5f8a2a', f(1.5 * s), .85) });
  }
  function avocadoHalf(k, x, y, rot = 0, s = 1, stone = true) {
    const m = place(x, y, rot, s), o = [[-36, 0], [-33, -10], [-20, -14.5], [-4, -20], [14, -24], [29, -18], [35, 0], [29, 18], [14, 24], [-4, 20], [-20, 14.5], [-33, 10]], c = m([11, 0]);
    k.piece(shape(o.map(m)), { fill: k.lin('#4d6b2a #2c4418:.6 #172509'), h: s * 1.4, w: 3 * s, lo: .3, hi: .3 });
    k.piece(shape(o.map(p => m([p[0] * .92, p[1] * .89]))), { fill: k.rad('#fbf4bb #f0eb9c:.45 #c9da6c:.75 #7faa38', .56, .5, .62), h: 0, w: 2.6 * s, lo: .16, hi: .35, loC: '#4a5a08' });
    if (stone) {
      k.fill(oval(c[0], c[1], 13.6 * s), '#d9cf74', .7);
      k.piece(k.blob(c[0], c[1], 12.4 * s, 12 * s, { j: .02 }), { fill: k.rad('#c98a50 #8a4d22:.5 #4a240c', .34, .3, .8), h: .5 * s, w: 4 * s, lo: .3, hi: .25 });
      k.fill(k.blob(c[0] - 4 * s, c[1] - 5 * s, 3.4 * s, 1.8 * s, { rot: -40 }), '#fff', .75);
    } else k.piece(oval(c[0], c[1], 12 * s), { fill: k.lin('#8f9a3a #ccca70:.45 #f6f0ae:.85 #fffbd2'), h: 0, w: 3 * s, lo: 0, hi: .25, inner: () => k.fill(oval(c[0], c[1], 12 * s), k.rad('#6f7a22/.35 #6f7a22/.1:.6 #fff/.1', .42, .42, .5)) });
  }
  // Curly lettuce.
  function lettuce(k, x, y, r, rot = 0, tone = '#d8ec8e #93c34a:.5 #5c9a30') {
    const n = k.turn = (k.turn || 0) + 1, set = k.let ||= [];
    k.put(set[n > 2 ? n % 2 : 0] ||= k.keep(() => lettuceLeaf(k, 0, 0, 34, 0, tone)), x, y, rot, r / 34);
  }
  function lettuceLeaf(k, x, y, r, rot, tone) {
    const m = place(x, y, rot), p = Array.from({ length: 26 }, (_, i) => { const a = i / 26 * TAU, q = r * (i % 2 ? 1.1 : .9) * k.r(.94, 1.06); return m([Math.cos(a) * q, Math.sin(a) * q * .8]); });
    k.piece(shape(p), { fill: k.rad(tone, .4, .4, .65), h: r / 26, w: r * .12, lo: .2, hi: .5, loC: '#1d4a10', inner: () => {
      let v = ''; for (const a of [-2.4, -1.5, -.7, 0, .7, 1.5, 2.4]) v += line([[-r * .75, 0], [Math.cos(a) * r * .3 - r * .2, Math.sin(a) * r * .3], [Math.cos(a) * r, Math.sin(a) * r * .8]].map(m));
      k.stroke(v, '#4f8a2a', 2, .2); k.stroke(v, '#f0f8c8', .9, .75);
    } });
  }
  // Boiled yam: thick, floury slices with a cut side.
  function yam(k, x, y, rot = 0, s = 1, kind = 0) {
    const m = place(x, y, rot, s);
    const p = [[[-24, -13], [-8, -17], [12, -16], [25, -9], [26, 7], [12, 15], [-10, 16], [-25, 10]], [[-22, 12], [-24, -4], [-14, -15], [2, -18], [17, -13], [24, 0], [22, 13]], [[-20, -14], [16, -16], [23, 12], [-22, 14]]][kind];
    k.piece(corners(p.map(m), 7 * s), { fill: k.rad('#fffdf4 #fbf3df:.55 #ecdcb8', .38, .32, .8), h: s, depth: 5 * s, side: k.lin('#e3d0a4 #c9b07c'), w: 2.4 * s, lo: .1, hi: .9, loC: '#8a6a2c', inner: () => {
      const at = k.area(x, y, 22 * s, 13 * s, rot); let a = '', b = ''; for (let i = 0; i < 16; i++) { const q = at(); a += `M${xy(q)}l${f(k.r(-2, 2))} ${f(k.r(.6, 2))}`; b += `M${xy(at())}h.1`; }
      k.stroke(a, '#d9c594', .7, .7); k.stroke(b, '#fff', 1.6, .9);
      k.stroke(line([[-16, 5], [-5, 8], [8, 7]].map(m)), '#dcc899', .8, .6);
    } });
  }
  // Boiled plantain, cut lengthways: glossy yellow with a soft seam of tiny seeds.
  function plantain(k, x, y, rot = 0, s = 1, tone = '#ffe27a #f7bf37:.5 #d98f14') {
    const m = place(x, y, rot, s);
    k.piece(shape([[-31, -3], [-26, -10], [-10, -12.5], [8, -12], [24, -8], [31, 1], [27, 8], [10, 9.5], [-8, 9], [-25, 7]].map(m)), { fill: k.across(tone, m([0, -12]), m([0, 11])), h: s, depth: 4 * s, side: '#c67d12', w: 3 * s, lo: .16, hi: .6, loC: '#8a4a00', inner: () => {
      const c = [[-26, -1.6], [-9, -2.6], [9, -2.2], [27, .6]];
      k.stroke(line(c.map(m)), '#fff0ad', f(4.6 * s), .65); k.stroke(line(c.map(m)), '#c97f14', f(.9 * s), .5);
      k.stroke(Array.from({ length: 9 }, (_, i) => `M${xy(m([-21 + i * 5.2, -2.2 + (i % 2 ? 1.6 : -1.2)]))}h.1`).join(''), '#7a4a12', f(1.1 * s), .75);
      k.stroke(line([[-22, -7.4], [-8, -9.6], [5, -9.4]].map(m)), '#fff', f(1.5 * s), .7);
    } });
  }
  // Ripe plantain slice with browned edges.
  function plantainFried(k, x, y, rot = 0, s = 1) {
    const m = place(x, y, rot, s);
    k.piece(shape([[-19, 1], [-15, -8.5], [-3, -12], [11, -10], [19, -2], [16, 7], [4, 11], [-11, 9]].map(m)), { fill: k.rad('#ffd65c #f5ab25:.5 #cf6f0e:.8 #8f3f08', .46, .42, .62), h: s, depth: 3 * s, side: '#7a3507', w: 2.6 * s, lo: .22, hi: .45, inner: () => {
      const at = k.area(x, y, 14 * s, 8 * s, rot); let d = ''; for (let i = 0; i < 6; i++) { const q = at(); d += k.blob(q[0], q[1], k.r(1.2, 3) * s, k.r(.8, 1.8) * s, { n: 6, j: .3, rot }); } k.fill(d, '#a8500a', .4);
      k.stroke([-8, -2, 4, 10].map(u => `M${xy(m([u, k.r(-1.6, 1.6)]))}h.1`).join(''), '#6b3206', f(1.2 * s), .7);
      k.stroke(line([[-12, -4], [-6, -7.6], [3, -8]].map(m)), '#fff', f(1.5 * s), .7);
    } });
  }
  function rice(k, at, n, waakye) {
    k.heap(waakye ? { at, n, layers: 6, len: [3, 4.4], w: 2.6, colors: ['#7d4030', '#98573f', '#ab6c4e', '#8c4a34', '#ba8260', '#a0603f', '#b37553'], shade: '#542819', shine: '#f0c6a4', so: .5 } : { at, n, layers: 6, len: [2.8, 4.2], w: 2.5, colors: ['#ebe1cd', '#f6f0e2', '#fffdf6', '#f1e8d6', '#fffefa', '#f8f3e7', '#ffffff'], shade: '#c9b999', so: 0 });
  }
  const bean = (k, c, eye) => { const body = shape([[-5, 0], [-4, -3], [0, -3.8], [4.4, -3], [5.2, .4], [3.4, 3.2], [0, 2.4], [-3.4, 3.2]]);
    return k.sprite(`<path d="${body}" transform="translate(.7 1.1)" fill="#3a0f02" opacity=".5"/><path d="${body}" fill="${c}"/>${eye ? '<ellipse cx="-.3" cy="1.3" rx="1.4" ry=".9" fill="#35120a"/>' : ''}<path d="M-2.8-1.5Q-.8-2.6 1.6-2.1" fill="none" stroke="#fff" stroke-width=".8" stroke-linecap="round" opacity=".7"/>`); };
  function groundnuts(k, at, n, s = 1, skin = true) {
    const b = shape([[-5.6, 0], [-4.6, -3.4], [-.4, -4], [3.6, -2.8], [6.2, -.4], [3.8, 2.8], [0, 3.8], [-4.4, 3.4]]), g = [skin ? '#f1c8a8 #d28d66:.55 #9c5433' : '#f7dda6 #dcab63:.6 #a8712e', skin ? '#e6b08c #c07755:.55 #87432a' : '#f2d394 #cf9a50:.6 #96602a', '#fff1d0 #f0cf94:.6 #c28f4c'];
    const ids = g.map((c, i) => k.sprite(`<path d="${b}" transform="translate(.9 1.5)" fill="${SHADE}" opacity=".35"/><path d="${b}" fill="${k.rad(c, .35, .25, .85)}"/>` + (i === 2 ? '<path d="M-4 .3Q0 .9 4.600-.2" fill="none" stroke="#b07b38" stroke-width=".8"/><path d="M3.400-.8l1.600.4" stroke="#fff8e2" stroke-width="1.400" stroke-linecap="round"/>' : '<path d="M-3.600 1.200Q0 2.600 4 .8" fill="none" stroke="#fff" stroke-width=".5" opacity=".3"/>') + '<path d="M-3.400-1.500Q-1.400-2.800 1-2.500" fill="none" stroke="#fff" stroke-width="1.100" stroke-linecap="round" opacity=".7"/>'));
    many(n, at).forEach((p, i) => k.put(ids[i % 5 === 4 ? 2 : i % 2], p[0], p[1], k.r(-80, 80), s * k.r(.9, 1.1)));
  }
  const okra = k => k.okr ||= (() => {
    const star = r => shape(Array.from({ length: 10 }, (_, i) => { const a = i / 10 * TAU, q = i % 2 ? r * .9 : r * 1.1; return [Math.cos(a) * q, Math.sin(a) * q]; }));
    let holes = '', seeds = ''; for (let i = 0; i < 5; i++) { const a = i / 5 * TAU, p = [Math.cos(a) * 3.5, Math.sin(a) * 3.5]; holes += oval(p[0], p[1], 1.5); seeds += `M${xy(p)}h.1`; }
    return k.sprite(`<path d="${star(7)}" transform="translate(.8 1.3)" fill="#2a1204" opacity=".45"/><path d="${star(7)}" fill="${k.lin('#7fae3c #3f7420')}"/><path d="${star(5.6)}" fill="#d3e59a"/><path d="${holes}" fill="#8fb650"/><path d="${seeds}" stroke="#fbf6dc" stroke-width="1.9" stroke-linecap="round"/><path d="M-4.6-3.2Q-3.4-5.2-1-5.8" fill="none" stroke="#fff" stroke-width=".9" stroke-linecap="round" opacity=".8"/>`);
  })();
  // Small Ghanaian garden eggs, whole.
  function gardenEgg(k, x, y, rot, s = 1) {
    const m = place(x, y, rot, s);
    k.piece(shape([[-12, 0], [-10, -8], [0, -11], [10, -8], [14, 0], [10, 8], [0, 11], [-10, 8]].map(m)), { fill: k.rad('#fffbe0 #f3e2a0:.55 #d0a94e'), h: s, w: 4 * s, lo: .2, hi: .5, inner: () => k.stroke([-6, 0, 6].map(v => line([[-9, v * .5], [2, v * 1.2], [12, v * .4]].map(m))).join(''), '#b7c46a', f(1.1 * s), .5) });
    k.piece(shape([[-19, -1.4], [-13, -2], [-11, -7], [-7, -5], [-3, -6], [-5, -1], [-2, 3], [-7, 4], [-10, 7], [-13, 2], [-19, 1.6]].map(m)), { fill: k.lin('#8fb04a #4b7324'), h: .4 * s, w: 1.4 * s, hi: .3 });
    k.fill(k.blob(...m([3, -5]), 3.4 * s, 1.5 * s, { rot: rot - 10 }), '#fff', .8);
  }
  // Grilled chicken. kind 0 is a drumstick, 1 a thigh.
  function chicken(k, x, y, rot = 0, s = 1, kind = 0, boiled) {
    const m = place(x, y, rot, s);
    if (!kind) k.piece(shape([[-20, -4], [-38, -3.4], [-45, -6.6], [-50, -4], [-48.5, 0], [-50, 4], [-45, 6.6], [-38, 3.4], [-20, 4]].map(m)), { fill: k.lin('#fff8ea #e9d8b8:.5 #b79a6c'), h: s, w: 2 * s, hi: .6 });
    const body = kind ? [[-32, -2], [-26, -16], [-10, -22], [8, -21], [26, -17], [33, -3], [27, 13], [10, 20], [-8, 17], [-24, 14]] : [[-31, -5], [-16, -12], [2, -21], [22, -23], [37, -13], [40, 4], [31, 18], [12, 22], [-6, 15], [-20, 9], [-31, 5]];
    k.piece(shape(body.map(m)), { fill: k.rad(boiled ? '#fccb86 #e8994a:.45 #bd6325:.8 #80380c' : '#f0a94c #cf7426:.4 #98430f:.75 #5a2106', .36, .28, .85), h: s * 1.3, w: 5 * s, lo: .32, hi: .35, hiC: '#ffe2a6', inner: () => {
      const at = k.area(x, y, 34 * s, 19 * s, rot); let a = '', b = '', c = '';
      for (let i = 0; i < 9; i++) { const q = at(); a += k.blob(q[0], q[1], k.r(3, 7) * s, k.r(2, 4) * s, { n: 7, j: .3, rot: rot + 20 }); }
      for (let i = 0; i < 8; i++) { const q = at(); b += k.blob(q[0], q[1], k.r(2, 5) * s, k.r(1, 2.6) * s, { n: 6, j: .3, rot }); }
      c = dots(many(26, at));
      k.fill(a, boiled ? '#c8702a' : '#6d2707', .3); k.fill(b, boiled ? '#fff0cc' : '#ffc46a', .38);
      if (boiled) return k.stroke([-14, 2, 16].map(u => line([[u - 9, 7], [u + 4, 3], [u + 17, 5]].map(m))).join(''), '#a85a20', f(1.1 * s), .45);
      k.stroke([-19, -5, 9, 23].map(u => line([[u - 7, 24], [u + 1, 0], [u + 9, -25]].map(m))).join(''), '#2e1004', f(3.4 * s), .5);
      k.stroke([-19, -5, 9, 23].map(u => line([[u - 5.2, 24], [u + 2.8, 0], [u + 10.8, -25]].map(m))).join(''), '#ffcf86', f(.8 * s), .45);
      k.stroke(c, '#3d1503', f(1 * s), .6);
    } });
    k.stroke(line([[-14, -8.5], [0, -15], [12, -18]].map(m)) + line([[20, -17], [26, -15]].map(m)), '#fff3d6', f(1.9 * s), .75);
  }
  // Whole fish, head to the left. kind: tilapia or mackerel.
  function fish(k, x, y, rot = 0, s = 1, kind = 'tilapia') {
    const m = place(x, y, rot, s), til = kind === 'tilapia', T = p => p.map(m);
    const skin = til ? '#3b2a1e #7d5a34:.3 #a9803f:.55 #6d4a26:.85 #3a2413' : '#2e1b0e #6e421a:.28 #c98a35:.58 #e0ab55:.72 #8a5420';
    const fin = k.across(til ? '#2a1a10 #7a5530' : '#3a210e #a8712e', m([0, -40]), m([0, 0]));
    const tail = til ? [[54, -8], [66, -11], [82, -24], [86, -20], [82, -7], [81, 3], [84, 14], [87, 23], [82, 26], [66, 12], [54, 9]] : [[62, -4], [72, -6], [90, -21], [92, -17], [83, -2], [83, 2], [93, 15], [90, 20], [72, 6], [62, 4]];
    const body = til ? [[-76, 4], [-70, -7], [-56, -21], [-36, -32], [-10, -37], [16, -33], [38, -21], [56, -10], [64, -7], [64, 8], [56, 11], [38, 21], [14, 31], [-12, 34], [-38, 29], [-60, 19], [-72, 11]] : [[-78, 2], [-70, -6], [-54, -13], [-30, -18], [-4, -18.5], [22, -14], [46, -7], [66, -4], [68, 4], [46, 7], [22, 14], [-4, 18.5], [-30, 18], [-54, 13], [-70, 8]];
    k.piece(shape(T(tail)), { fill: fin, h: s, w: 2 * s, inner: () => k.stroke([-16, -9, -2, 5, 12, 18].map(v => line(T([[60, v * .3], [74, v * .7], [90, v * 1.25]]))).join(''), '#1c0f07', f(.9 * s), .5) });
    if (til) {
      const top = [[-40, -26], [-32, -41], [-16, -46], [6, -46], [26, -41], [42, -33], [50, -24], [44, -14], [0, -26]], low = [[8, 26], [18, 40], [34, 36], [48, 24], [48, 14], [20, 20]];
      for (const p of [top, low]) k.piece(shape(T(p)), { fill: fin, h: s, w: 2 * s, inner: () => k.stroke((p === top ? [-34, -24, -14, -4, 6, 16, 26, 36] : [16, 24, 32, 40]).map(u => line(T(p === top ? [[u, -22], [u + 3, -34], [u + 6, -50]] : [[u, 18], [u + 5, 42]]))).join(''), '#1c0f07', f(1 * s), .55) });
    }
    k.piece(shape(T(body)), { fill: k.across(skin, m([0, til ? -36 : -18]), m([0, til ? 33 : 18])), h: s * 1.5, w: 5 * s, lo: .35, hi: .3, hiC: '#ffdf9e', inner: () => {
      let a = '', b = '';
      if (til) for (let u = -32; u < 56; u += 8) for (let v = -28; v < 32; v += 7) { const q = u + (Math.round(v / 7) % 2) * 4; a += line(T([[q, v - 3.6], [q + 4.2, v], [q, v + 3.6]])); }
      else for (let u = -34; u < 60; u += 7) a += line(T([[u, -19], [u + 3, -13], [u - 1, -8], [u + 2.6, -3]]));
      k.stroke(a, til ? '#f0c987' : '#1f1007', f((til ? .8 : 2.2) * s), til ? .4 : .5);
      k.stroke(line(T([[-34, -5], [0, -4], [60, 0]])), til ? '#2a180c' : '#ffe0a0', f(.9 * s), .5);
      const at = k.area(...m([8, 0]), (til ? 52 : 56) * s, (til ? 27 : 13) * s, rot); for (let i = 0; i < 9; i++) { const q = at(); b += k.blob(q[0], q[1], k.r(4, 9) * s, k.r(2, 4.5) * s, { n: 7, j: .3, rot }); } k.fill(b, '#1c0d05', til ? .34 : .22);
      // Head: darker, with a gill cover.
      k.fill(shape(T(til ? [[-84, 5], [-70, -30], [-44, -36], [-36, -10], [-40, 14], [-50, 32], [-70, 26]] : [[-84, 2], [-70, -16], [-52, -20], [-44, 0], [-52, 20], [-70, 14]])), '#2b1a0e', .38);
      k.stroke(line(T(til ? [[-46, -30], [-36, -12], [-37, 10], [-48, 26]] : [[-54, -14], [-46, -4], [-47, 7], [-55, 14]])), '#1b0e06', f(1.8 * s), .8); k.stroke(line(T(til ? [[-44, -30], [-34, -12], [-35, 10], [-46, 26]] : [[-52, -14], [-44, -4], [-45, 7], [-53, 14]])), '#ffdca0', f(.8 * s), .55);
      k.stroke(line(T([[-80, til ? 4 : 2], [-73, til ? 6 : 3], [-68, til ? 10 : 5]])), '#120905', f(1.4 * s), .8);
    } });
    if (til) for (const u of [-18, 6, 29]) {
      const h = u > 20 ? 13 : 20;
      k.fill(shape(T([[u - 7, h], [u - 7.6, 2], [u + 1, -h], [u + 6.4, -h + 1], [u + 2.4, 0], [u - 3, h]])), '#1d0d05'); k.fill(shape(T([[u - 5.4, h - 3], [u - 4.6, 0], [u + 2, -h + 3], [u + 4.4, -h + 4], [u + .8, 1], [u - 3.4, h - 4]])), k.lin('#fff0d2 #dfae6c'));
    }
    k.piece(shape(T(til ? [[-33, 2], [-20, -4], [-6, 1], [-4, 9], [-14, 13], [-28, 10]] : [[-42, 3], [-32, 1], [-20, 7], [-24, 11], [-36, 9]])), { fill: k.lin('#a87a40 #51331a'), h: .6 * s, w: 1.6 * s, inner: () => k.stroke([2, 6, 10].map(v => line(T([[-30, 4 + v * .3], [-6, v]]))).join(''), '#23130a', f(.8 * s), .55) });
    const e = m(til ? [-58, -7] : [-65, -3]), er = (til ? 3.8 : 2.8) * s;
    k.fill(oval(e[0], e[1], er), '#1a0e07'); k.fill(oval(e[0], e[1], er * .74), '#8f7a55'); k.fill(oval(e[0], e[1], er * .5), '#e9dfc6');
    k.stroke(line(T(til ? [[-30, -24], [-8, -30], [14, -26]] : [[-30, -9], [-4, -11], [24, -8]])), '#fff1d0', f(1.7 * s), .5);
  }
  // Tail end of a smoked mackerel: bronze skin, pale flesh where it was broken.
  function fishTail(k, x, y, rot = 0, s = 1) {
    const m = place(x, y, rot, s), T = p => p.map(m);
    k.piece(shape(T([[44, -4], [54, -6], [70, -20], [73, -16], [65, -2], [65, 2], [74, 15], [71, 19], [54, 6], [44, 4]])), { fill: k.across('#3a210e #a8712e:.5 #6b431b', m([0, -20]), m([0, 18])), h: s, w: 2 * s, inner: () => k.stroke([-14, -7, 0, 7, 14].map(v => line(T([[48, v * .2], [60, v * .7], [74, v * 1.3]]))).join(''), '#1c0f07', f(.8 * s), .5) });
    k.piece(shape(T([[-40, -13], [-30, -18.5], [-6, -19.5], [18, -14], [38, -7], [52, -3.6], [52, 3.6], [38, 7], [18, 14], [-6, 19], [-30, 18], [-40, 13], [-43, 0]])), { fill: k.across('#2b190c #6b3f18:.3 #c58732:.58 #e6b45c:.75 #94591f', m([0, -19]), m([0, 19])), h: s * 1.4, w: 4.6 * s, lo: .3, hi: .35, hiC: '#ffe2a0', inner: () => {
      k.stroke([-20, -12, -4, 4, 12, 20, 28, 36].map(u => line(T([[u, -20], [u + 3.4, -13], [u - .8, -8], [u + 2.8, -3]]))).join(''), '#1a0d05', f(2.6 * s), .6);
      k.stroke(line(T([[-30, .6], [10, 1], [50, 0]])), '#ffe3a6', f(1 * s), .55);
      k.fill(shape(T([[-31, -22], [-28, -10], [-31, -2], [-27, 8], [-30, 22], [-50, 20], [-50, -20]])), k.lin('#fff0d2 #e9c48d'));
      k.stroke([[[-35, -14], [-33, -7], [-36, -1]], [[-34, 4], [-33, 9], [-35, 15]], [[-39, -9], [-38, 0], [-40, 9]]].map(p => line(T(p))).join(''), '#b98545', f(1.1 * s), .8);
    } });
    k.stroke(line(T([[-20, -11], [-2, -13], [14, -10]])), '#fff3d2', f(1.8 * s), .6);
  }
  // Grilled mackerel fillet, skin up: steel blue with dark wavy bars and grill marks.
  function fillet(k, x, y, rot = 0, s = 1) {
    const m = place(x, y, rot, s), T = p => p.map(m);
    k.piece(shape(T([[-48, -6], [-34, -14], [-10, -17.5], [16, -15], [38, -8], [50, -1], [40, 7], [16, 13], [-12, 15], [-36, 12], [-49, 5]])), { fill: k.across('#33434a #60777a:.28 #b9a878:.5 #e9c98a:.72 #b07a38', m([0, -17]), m([0, 14])), h: s * 1.3, depth: 3 * s, side: '#e3cba0', w: 4 * s, lo: .25, hi: .45, hiC: '#fff4d8', inner: () => {
      let a = ''; for (let u = -44; u < 48; u += 6) a += line(T([[u, -19], [u + 3.4, -13], [u - .6, -8], [u + 3, -3], [u + .6, 0]])); k.stroke(a, '#16211f', f(2.3 * s), .75);
      k.stroke(line(T([[-46, 1], [0, 1.6], [48, 0]])), '#fff4d6', f(1 * s), .7);
      k.stroke([-30, -12, 6, 24].map(u => line(T([[u - 8, 20], [u + 10, -20]]))).join(''), '#241007', f(3.4 * s), .5);
      const at = k.area(x, y, 44 * s, 11 * s, rot); const c = dots(many(24, at)); k.stroke(c, '#b5301a', f(1.2 * s), .8);
    } });
    k.stroke(line(T([[-32, -10], [-10, -13], [12, -11.4]])), '#fff', f(1.6 * s), .6);
  }
  // Grilled wagashi: cheese with a red-brown skin and white cut sides.
  function wagashi(k, x, y, rot = 0, s = 1, w = 13, l = 13, bars = 2) {
    const m = place(x, y, rot, s);
    k.piece(corners([[-l, -w], [l, -w * .96], [l * .98, w], [-l * .97, w * .97]].map(m), 3 * s), { fill: k.rad('#f8c77c #e2934a:.5 #b45f22', .36, .3, .85), h: s, depth: 7 * s, side: k.lin('#fffdf6 #efe3cb'), w: 2.4 * s, lo: .25, hi: .55, hiC: '#ffe2b8', inner: () => {
      const at = k.area(x, y, l * s, w * s, rot); let a = ''; for (let i = 0; i < 6; i++) { const q = at(); a += k.blob(q[0], q[1], k.r(1.6, 4) * s, k.r(1, 2.4) * s, { n: 6, j: .3 }); } k.fill(a, '#fff0cc', .5);
      let b = ''; for (let i = 0; i < bars; i++) { const u = -l + (i + .5) * 2 * l / bars; b += line([[u - 3, w + 2], [u + 3, -w - 2]].map(m)); } k.stroke(b, '#4a1c06', f(2.6 * s), .55);
    } });
  }
  // Bean fritter: rough, golden and round.
  function koose(k, x, y, r) {
    k.piece(k.blob(x, y, r, r * .94, { n: 13, j: .07 }), { fill: k.rad('#f8c15c #df8f2e:.45 #b05c14:.8 #7a3608', .38, .32, .75), h: r / 14, w: r * .28, lo: .28, hi: .4, hiC: '#ffe9b0', inner: () => {
      const at = k.area(x, y, r * .85); let a = '', b = '', c = '';
      for (let i = 0; i < 9; i++) { const q = at(); a += k.blob(q[0], q[1], r * k.r(.1, .22), r * k.r(.07, .13), { n: 6, j: .35, rot: k.r(0, 180) }); }
      for (let i = 0; i < 8; i++) { const q = at(); b += k.blob(q[0], q[1], r * k.r(.08, .18), r * k.r(.05, .1), { n: 6, j: .3 }); }
      for (let i = 0; i < 7; i++) c += `M${xy(at())}l${f(k.r(-1.4, 1.4))} 1`;
      k.fill(a, '#7a3608', .4); k.fill(b, '#ffe19a', .6); k.stroke(c, '#c2281a', 1.1, .85);
    } });
  }
  function banana(k, x, y, r, rot = 0) {
    k.piece(k.blob(x, y, r, r * .96, { n: 9, j: .035 }), { fill: k.rad('#fffbe4 #fbeeb8:.6 #efd27c', .42, .38, .65), h: r / 13, depth: r * .16, side: '#dcb95c', w: r * .22, lo: .1, hi: .8, loC: '#8a5a00', inner: () => {
      const m = place(x, y, rot, r / 12); let a = '', b = '';
      for (let i = 0; i < 3; i++) { const t = i / 3 * TAU, c = [Math.cos(t), Math.sin(t)]; a += line([[0, 0], [c[0] * 6, c[1] * 6]].map(m)); for (const q of [-.5, .5]) b += `M${xy(m([Math.cos(t + q) * 3.6, Math.sin(t + q) * 3.6]))}h.1`; }
      k.stroke(a, '#e3bf62', f(r * .09), .7); k.stroke(b, '#6d4516', f(r * .12), .85);
    } });
  }
  // A cut cube of soft fruit.
  function cube(k, x, y, rot, s, tone, side, inner) {
    const m = place(x, y, rot, s), j = () => k.r(-1.4, 1.4);
    k.piece(corners([[-9 + j(), -9 + j()], [9 + j(), -8 + j()], [9 + j(), 9 + j()], [-9 + j(), 8 + j()]].map(m), 3 * s), { fill: tone, h: s * .8, depth: 4.4 * s, side, w: 2.4 * s, lo: .12, hi: .7, inner: inner && (() => inner(m)) });
  }
  const pawpawCube = (k, x, y, rot, s = 1) => cube(k, x, y, rot, s, k.lin('#ffb066 #f9843a:.55 #ea6420'), '#d9531a', m => k.stroke(line([[-5, -5], [0, -6], [4, -5]].map(m)), '#fff', f(1.3 * s), .6));
  // Pineapple wedge: narrow core end, fibres spreading to the outer edge.
  function pineapple(k, x, y, rot, s = 1) {
    const m = place(x, y, rot, s);
    k.piece(corners([[-6, -11], [6, -11], [13, 9], [5, 11.5], [-5, 11.5], [-13, 9]].map(m), 3 * s), { fill: k.lin('#fff3ae #ffdc4c:.5 #f5b920'), h: s * .8, depth: 4 * s, side: '#e3a013', w: 2.4 * s, lo: .12, hi: .7, inner: () => {
      k.stroke([-1, -.6, -.2, .2, .6, 1].map(u => line([[u * 4.4, -8], [u * 7 + .6, 1], [u * 10.6, 10]].map(m))).join(''), '#e9a81a', f(1 * s), .55); k.stroke([-.8, -.4, 0, .4, .8].map(u => line([[u * 4.4, -9], [u * 9, 6]].map(m))).join(''), '#fffbd8', f(.8 * s), .8);
    } });
  }
  function orangeSegment(k, x, y, rot, s = 1) {
    const m = place(x, y, rot, s);
    k.piece(shape([[-17, 3], [-13, -7], [0, -12], [13, -7], [17, 3], [9, 6], [0, 7], [-9, 6]].map(m)), { fill: k.rad('#ffc258 #ff9a1f:.6 #ee7608'), h: s * .8, w: 2 * s, lo: .16, hi: .5, edge: '#ffe0a4', inner: () => { k.stroke([-12, -8, -4, 0, 4, 8, 12].map(u => line([[u * .5, 5], [u * .8, -2], [u * 1.05, -8]].map(m))).join(''), '#ffdc92', f(1 * s), .75); k.stroke(line([[-8, -6], [0, -9], [6, -8]].map(m)), '#fff', f(1.3 * s), .7); } });
  }
  // Bed of dark leafy stew: chopped cocoyam leaf with palm oil showing through.
  function kontomire(k, at, n, light, top) {
    const g = light ? ['#2c5a1a', '#376b20', '#477f29', '#3f7625', '#5a9235'] : ['#1f4616', '#28561c', '#336725', '#2c5e20', '#40782d'], shade = light ? '#1c3f10' : '#122c0a';
    if (!top) k.heap({ at, n: n * .8, layers: 2, len: [5, 11], w: [9, 7.4], bend: .4, colors: g, shade, so: 0, cut: 1 });
    k.lumps({ at, n: n * .4, layers: 3, size: [3.8, 8], flat: .6, colors: g.slice(1), top: light ? '#7fb04a' : '#558a3a', shade: '#0b1a05', so: .5, to: .5, n2: 5, j: .3 });
    k.heap({ at, n: n * (top ? 2 : .8), layers: 3, len: [2.5, 7], w: [4.4, 3.4, 2.6], bend: .4, colors: g.slice(2), shade, shine: light ? '#a9d06c' : '#7fb356', so: .4, lift: .6, cut: 1 });
    if (!top) k.wet(at, 10, '#f2ffd8', .5, [2, 4], .9);
  }
  // Soft scrambled egg: loose folds with darker creases.
  function eggFolds(k, at, n, size, shade = '#b06a08') {
    k.lumps({ at, n, layers: 4, size, flat: .7, colors: ['#eda927', '#f5bb36', '#fbca4a', '#ffd862'], top: ['#f8c644', '#fdd25c', '#ffdf78', '#ffea9c'], shade, so: .45, to: .75, n2: 9, j: .3, gloss: .4 });
    k.heap({ at, n: n * .7, layers: 1, len: [4, 9], w: .9, bend: .7, colors: ['#d98d14'], shade: '#fff0b0', so: 0 });
  }
  function base(k, d, tone, edge) { k.piece(d, { fill: tone, h: .8, w: 5, lo: .3, hi: .15, edge }); }
  // Small bits: chopped tomato, onion, pepper.
  const dark = (c, q = .5) => '#' + [1, 3, 5].map(i => Math.round(parseInt(c.slice(i, i + 2), 16) * q).toString(16).padStart(2, '0')).join('');
  const bits = (k, at, n, c, size = [1.6, 2.8]) => {
    let d = '', t = '';
    for (const [x, y] of many(n, at)) { const q = k.r(...size) * 1.1, a = k.rand() * 3, p = [0, 1, 2, 3].map(i => { const u = a + i * TAU / 4 + k.r(-.3, .3), w = q * k.r(.85, 1.2); return [x + Math.cos(u) * w, y + Math.sin(u) * w * .85]; }); d += p.map((v, i) => i ? `l${rel(r1(v[0]) - r1(p[i - 1][0]), r1(v[1]) - r1(p[i - 1][1]))}` : `M${xy(v)}`).join('') + 'z'; t += `M${f(x - q * .5)} ${f(y - q * .1)}l${rel(q * .5, -q * .36)}`; }
    const i = k.def(d);
    k.add(`<g stroke-width="1.4" stroke-linejoin="round"><use href="#${i}" x=".5" y="1" fill="${dark(c[0], .4)}" stroke="${dark(c[0], .4)}" opacity=".7"/><use href="#${i}" fill="${c[0]}" stroke="${c[0]}"/></g>`); k.stroke(t, c[1], .9, .9);
  };
  const seg = (x, y, rx, ry) => p => ((p[0] - x) / rx) ** 2 + ((p[1] - y) / ry) ** 2 > 1;

  /* ---------- Dishes ---------- */
  // Hot liquid in a vessel: colour, floating oil, shade from the rim, then whatever `draw` puts in it.
  function soupA(k, x, y, r, tone, oil, draw) {
    k.within(oval(x, y, r), () => {
      k.fill(oval(x, y, r), k.rad(tone, .4, .36, .72)); const at = k.area(x, y, r - 3);
      if (oil) { k.oil(at, 26, [1, 4.4], oil[0], oil[1], .7); k.oil(k.area(x, y, r - 1, r - 1, 0, p => Math.hypot(p[0] - x, p[1] - y) > r * .8), 28, [1.4, 4.6], oil[0], oil[1], .8); }
      lipShade(k, x, y, r); draw?.(at); k.wet(k.area(x, y, r - 10), 8, '#fff', .7, [3, 8], 1.2);
    });
  }
  // Smooth turned dough: fufu, tuo zaafi, konkonte, akple. `pool` is the colour of the soup it sits in.
  const doughA = { fufu: ['#fffbe6 #f8eac0:.5 #cfae6c', '#a8803a'], tz: ['#fffef4 #f6edcf:.5 #cdbb8c', '#a08a50'], millet: ['#cbbba6 #a5927c:.5 #695645', '#4a3828'], konkonte: ['#bb8157 #8d5430:.5 #4e2811', '#331505'], akple: ['#fff3b4 #f6dc7e:.5 #cba040', '#a5781c'] };
  function ballA(k, x, y, r, kind, pool, flat = .94) {
    const [tone, crease] = doughA[kind], dim = kind === 'konkonte' || kind === 'millet', m = place(x, y, -14, r / 30);
    if (pool) { k.fill(k.blob(x + 1, y + 2, r * 1.1, r * flat * 1.1, { j: .03 }), pool, .55); }
    k.piece(k.blob(x, y, r, r * flat, { n: 11, j: .018 }), { fill: k.rad(tone, .36, .3, .78), h: r / 17, w: r * .24, lo: .2, hi: dim ? .28 : .55, loC: crease, inner: () => {
      const a = line([[-1, 25], [11, 17], [18, 4], [17, -9]].map(m)), b = line([[-26, 3], [-20, 13], [-11, 19]].map(m));
      k.stroke(a, crease, f(r * .06), .3); k.stroke(line([[1.4, 26], [13.4, 18], [20.4, 5], [19.4, -8]].map(m)), '#fff', f(r * .04), dim ? .25 : .7); k.stroke(b, crease, f(r * .05), .2);
    } });
    k.fill(k.blob(x - r * .32, y - r * .42, r * .32, r * .13, { rot: -34 }), '#fff', dim ? .42 : .85); k.fill(oval(x - r * .66, y - r * .06, r * .05, r * .09), '#fff', dim ? .35 : .7);
  }
  // Boiled meat on or off the bone. bone: 0 none, 1 round cut bone, 2 bone sticking out.
  const meatsA = { goat: ['#e2a26c #b36a3c:.5 #6b3216', '#6b3115', '#f3c79a'], mutton: ['#c98d66 #96593a:.5 #52281a', '#5a2614', '#eec09a'], beef: ['#c4774a #914825:.5 #4c1d0c', '#4a1a08', '#eeb084'], bush: ['#94593c #633321:.5 #2c1009', '#280d05', '#d59a74'] };
  function meatA(k, x, y, rot, s, kind = 'goat', bone = 0) {
    const m = place(x, y, rot, s), [tone, low, high] = meatsA[kind];
    if (bone === 2) { k.piece(shape([[12, -4.4], [26, -4], [33, -7], [37, -3], [35.6, 0], [37, 4], [32, 6.4], [26, 3.6], [12, 4]].map(m)), { fill: k.lin('#fffaf0 #ecdcc0:.5 #b89c70'), h: s * .8, w: 1.8 * s, hi: .6 }); }
    k.piece(shape([[-22, -5], [-15, -14], [-2, -15], [9, -17], [21, -9], [22, 4], [14, 13], [1, 13], [-10, 16], [-21, 8]].map(p => m([p[0] + k.r(-1.8, 1.8), p[1] + k.r(-1.8, 1.8)]))), { fill: k.rad(tone, .36, .28, .85), h: s * 1.1, depth: 3 * s, side: low, w: 3.6 * s, lo: .3, hi: .4, hiC: '#ffe6c4', inner: () => {
      const at = k.area(x, y, 19 * s, 11 * s, rot), g = () => { const p = at(), q = place(p[0], p[1], rot + k.r(-14, 14), s), l = k.r(4, 8); return line([[-l, 0], [0, k.r(-2, 2)], [l, 0]].map(q)); };
      k.fill(many(3, at).map(p => k.blob(p[0], p[1], 6 * s, 3 * s, { n: 6, j: .3, rot })).join(''), low, .28); k.stroke(many(8, g).join(''), low, f(1.2 * s), .42); k.stroke(many(6, g).join(''), high, f(1 * s), .5);
      if (kind !== 'beef') k.stroke(line([[-23, -4], [-15, -13.6], [-2, -14.6], [9, -16.4], [21, -8.6]].map(m)), kind === 'bush' ? '#24100a' : '#7a4a2a', f(5 * s), .6);
    } });
    if (bone === 1) { const c = m([5, 1]); k.fill(oval(c[0], c[1], 7 * s, 6.4 * s), low, .5); k.piece(oval(c[0], c[1], 6 * s, 5.4 * s), { fill: k.lin('#fffaf0 #dcc59c'), h: 0, w: 1.4 * s }); k.fill(oval(c[0], c[1], 3 * s, 2.6 * s), '#8f4a30'); }
    k.stroke(line([[-13, -8], [-5, -10], [4, -9.4]].map(m)), '#fff', f(1.6 * s), .65);
  }
  // Guinea fowl: darker than chicken, dotted skin, coated with stew.
  function fowlA(k, x, y, rot, s, kind = 0) {
    chicken(k, x, y, rot, s, kind, true); const m = place(x, y, rot, s);
    k.within(shape((kind ? [[-32, -2], [-26, -16], [-10, -22], [8, -21], [26, -17], [33, -3], [27, 13], [10, 20], [-8, 17], [-24, 14]] : [[-31, -5], [-16, -12], [2, -21], [22, -23], [37, -13], [40, 4], [31, 18], [12, 22], [-6, 15], [-20, 9], [-31, 5]]).map(m)), () => {
      const at = k.area(...m([kind ? 0 : 8, 0]), 32 * s, 19 * s, rot); k.fill(oval(x, y, 60 * s), k.rad('#6b2408/.12 #5a1c06/.45', .4, .35, .6)); k.stroke(dots(many(26, at)), '#4a1605', 1.5, .55);
      k.lumps({ at: k.area(...m([10, 14]), 26 * s, 7 * s, rot), n: 7, layers: 1, size: [3, 6], colors: ['#b8451a'], top: '#e0703a', so: .3, gloss: .6 });
    });
    k.stroke(line([[-12, -8], [2, -14.6], [14, -17]].map(m)), '#fff3d6', f(2 * s), .75);
  }
  const berryA = k => k.brA ||= k.sprite(`<circle cx=".9" cy="1.5" r="4.7" fill="${SHADE}" opacity=".4"/><circle r="4.5" fill="${k.rad('#c9e58a #7fae3e:.5 #3d6a1a', .35, .3, .8)}" stroke="#355c16" stroke-width=".4"/><path d="M1.600 1.600l1.600 1.200M2.600.6l-.4 2.400" stroke="#f0f3c0" stroke-width=".7" stroke-linecap="round"/><path d="M-2.400-1.400Q-1.600-2.800-.2-2.900" fill="none" stroke="#fff" stroke-width="1.100" stroke-linecap="round" opacity=".9"/>`);
  const carrotA = k => k.caA ||= k.sprite(`<circle cx=".9" cy="1.6" r="7.700" fill="${SHADE}" opacity=".3"/><circle cx=".4" cy=".8" r="7.500" fill="#b8500c"/><circle r="7.400" fill="${k.rad('#ffbd66 #fb9331:.6 #e8701a', .4, .35, .7)}"/><circle r="3.400" fill="#ffc06a" stroke="#e8781c" stroke-width=".6"/><path d="M0-4.200V-6M4 1.200l1.700.5M-4 1.200l-1.700.5M2.500 3.400l1 1.400M-2.500 3.400l-1 1.400M3.600-2l1.500-.9" stroke="#ffd596" stroke-width=".8" stroke-linecap="round"/><path d="M-5-2.200Q-4-4.600-1.600-5.300" fill="none" stroke="#fff" stroke-width="1.100" stroke-linecap="round" opacity=".8"/>`);
  // Strips and rings of green pepper.
  function stripsA(k, at, n, len = [9, 13]) { k.heap({ at, n, layers: 2, len, w: 4.4, bend: .7, colors: ['#4c9a30', '#6fb843'], shade: '#1f4a12', shine: '#dcf7a8', so: .75 }); }
  function capA(k, x, y, r, rot = 0) {
    const m = place(x, y, rot), i = k.def(shape(Array.from({ length: 12 }, (_, i) => { const a = i / 12 * TAU, q = r * (i % 3 ? 1.1 : .78); return m([Math.cos(a) * q, Math.sin(a) * q]); })));
    k.add(`<g fill="none"><use href="#${i}" x=".9" y="1.6" stroke="${SHADE}" stroke-width="4.200" opacity=".28"/><use href="#${i}" stroke="#2c6a1c" stroke-width="4.200"/><use href="#${i}" x="-.3" y="-.4" stroke="#7cc44c" stroke-width="2.800"/><use href="#${i}" x="-.7" y="-.8" stroke="#dcf7b0" stroke-width=".8" opacity=".85"/></g>`);
  }
  // Curled pink shrimp.
  function shrimpA(k, x, y, rot, s = 1) {
    k.put(k.shA ||= k.keep(() => {
      const p = (a, q) => [Math.cos(a) * q, Math.sin(a) * q], out = [], inn = [], cuts = [];
      for (let i = 0; i <= 9; i++) { const t = i / 9, a = -2.9 + t * 4.3, w = 5.6 - t * 3.4; out.push(p(a, 10.5 + w)); inn.unshift(p(a, 10.5 - w)); if (i > 1 && i < 9) cuts.push(line([p(a, 10 - w), p(a + .16, 10.5), p(a, 11 + w)])); }
      k.stroke(line([p(-2.9, 11), [-15, 6], [-10, 15]]) + line([p(-2.9, 9), [-12, 5], [-4, 11]]), '#d9522c', .9);
      k.piece(shape([[0, 11], [-5, 7], [-11, 9], [-8, 13], [-12, 18], [-4, 17]].map(q => [q[0] + 4, q[1] - 1])), { fill: k.lin('#ff9a6a #d8431f'), h: .6, w: 1.4 });
      k.piece(shape([...out, ...inn]), { fill: k.rad('#ffe0cc #ffa47e:.5 #ec6540', .35, .3, .85), h: .9, w: 2.4, lo: .2, hi: .6, loC: '#a52a10', inner: () => { k.stroke(cuts.join(''), '#e2552e', 1.5, .8); k.stroke(cuts.join(''), '#fff', .5, .6); } });
      const e = p(-2.75, 12.6); k.fill(oval(e[0], e[1], 1.3), '#1a0a05');
    }), x, y, rot, s);
  }
  // Boiled red crab, seen from above.
  function crabA(k, x, y, rot, s = 1) {
    const m = place(x, y, rot, s), T = p => p.map(m), red = k.lin('#ff8a55 #df3f1c:.5 #96200a');
    for (const d of [-1, 1]) {
      const leg = [[-3, 34, -7, 42, 3], [4, 36, 4, 43, 14], [10, 33, 14, 37, 25], [15, 27, 22, 27, 33]].map(([v, a, b, c, e]) => line(T([[d * 17, v], [d * a, b], [d * c, e]]))).join('');
      k.stroke(leg, '#6d1505', f(5.2 * s)); k.stroke(leg, '#e04a22', f(3.8 * s)); k.stroke(leg, '#ffa574', f(1.1 * s), .8);
      const arm = line(T([[d * 18, -8], [d * 33, -12], [d * 32, -25]])); k.stroke(arm, '#6d1505', f(8.4 * s)); k.stroke(arm, '#e04a22', f(6.8 * s));
      k.piece(shape(T([[37, -20], [41, -30], [37, -42], [28, -48], [30, -39], [27, -35], [21, -43], [18, -36], [22, -25], [29, -18]].map(p => [d * p[0], p[1]]))), { fill: red, h: s, w: 2.6 * s, lo: .25, hi: .5, hiC: '#ffd9b8' });
      k.fill(shape(T([[28, -49], [31, -40], [27, -35], [33, -40]].map(p => [d * p[0], p[1]]))), '#3a0c04', .5);
    }
    k.piece(shape(T([[-29, -4], [-24, -14], [-13, -19], [0, -20], [13, -19], [24, -14], [29, -4], [24, 9], [13, 18], [0, 20], [-13, 18], [-24, 9]])), { fill: k.rad('#ff9a62 #e8491f:.45 #9c220a', .36, .28, .85), h: 1.4 * s, w: 4 * s, lo: .3, hi: .5, hiC: '#ffd9b8', inner: () => {
      k.stroke(line(T([[-13, -8], [-6, -3], [0, -4], [6, -3], [13, -8]])) + line(T([[-9, 9], [0, 5], [9, 9]])), '#8a1c08', f(1.4 * s), .65); k.stroke(dots(many(22, k.area(x, y, 24 * s, 16 * s, rot))), '#ffd2a8', 1.2, .7);
    } });
    for (const d of [-1, 1]) { const e = m([d * 6.5, -20]); k.fill(oval(e[0], e[1], 2.4 * s), '#1a0704'); k.fill(oval(e[0] - .6 * s, e[1] - .7 * s, .8 * s), '#fff'); }
    k.stroke(line(T([[-17, -10], [-9, -14.4], [1, -15.4]])), '#fff', f(2 * s), .7);
  }
  // Land snail out of its shell: ridged dark foot and the coiled end.
  function snailA(k, x, y, rot, s = 1) {
    const m = place(x, y, rot, s), T = p => p.map(m), c = m([16, -4]);
    const horn = line(T([[-27, -3], [-33, -7], [-37, -6]])) + line(T([[-28, 3], [-34, 3], [-38, 6]])); k.stroke(horn, '#2d1e14', f(3.4 * s)); k.stroke(horn, '#a08a70', f(1.6 * s));
    k.piece(shape(T([[-31, 3], [-29, -6], [-18, -13], [-2, -14], [12, -10], [18, 2], [12, 12], [-4, 14], [-20, 12]])), { fill: k.rad('#a08a70 #67523f:.45 #2d1e14', .36, .28, .85), h: 1.3 * s, depth: 2.6 * s, side: '#d9c096', w: 3.4 * s, lo: .3, hi: .5, hiC: '#ffeccc', inner: () => {
      const c = []; for (let v = -13; v < 15; v += 4.4) for (let u = -29; u < 14; u += 5) c.push(m([u + (Math.round(v / 4.4) % 2 ? 2.5 : 0) + k.r(-.5, .5), v])); k.stroke(dots(c.map(p => [p[0] + .8, p[1] + 1])), '#1f130b', f(3.6 * s), .6); k.stroke(dots(c), '#c9ac84', f(2.4 * s), .55); k.stroke(line(T([[-30, 4], [-12, 9], [12, 8]])), '#1f130b', f(1.6 * s), .4);
    } });
    k.piece(k.blob(c[0], c[1], 13 * s, 12 * s, { j: .03 }), { fill: k.rad('#f0cf9a #c08e54:.55 #6d4420', .36, .3, .8), h: s, w: 3 * s, lo: .25, hi: .5, inner: () => {
      const q = Array.from({ length: 15 }, (_, i) => { const t = i / 14, a = t * TAU * 1.8 + 2.6; return m([16 + Math.cos(a) * 11 * t, -4 + Math.sin(a) * 10.4 * t]); }); k.stroke(line(q), '#56300f', f(1.9 * s), .85); k.stroke(line(q.map(p => [p[0] - .9 * s, p[1] - 1.1 * s])), '#ffeac4', f(.8 * s), .7);
    } });
    k.stroke(line(T([[-22, -7], [-13, -10], [-4, -10.4]])), '#fff', f(1.8 * s), .7);
  }
  // Boiled cocoyam: greyish lilac slices with fine purple flecks.
  function cocoyamA(k, x, y, rot, s = 1, kind = 0) {
    const m = place(x, y, rot, s), p = [[[-24, -3], [-18, -14], [-2, -18], [15, -15], [25, -3], [20, 11], [4, 17], [-14, 15]], [[-21, -10], [-6, -16], [12, -14], [23, -4], [20, 12], [2, 16], [-18, 12]]][kind];
    k.piece(shape(p.map(m)), { fill: k.rad('#fffaf2 #f0e4dd:.5 #c9b3b4', .38, .32, .8), h: s, depth: 5 * s, side: k.lin('#c2aaa8 #96797c'), w: 2.4 * s, lo: .14, hi: .85, loC: '#5a3a4a', inner: () => {
      const at = k.area(x, y, 20 * s, 13 * s, rot); k.stroke(many(26, at).map(q => `M${xy(q)}l${f(k.r(-1.6, 1.6))} ${f(k.r(-1, 1))}`).join(''), '#84567a', .8, .6); k.stroke(dots(many(12, at)), '#fff', 1.6, .9); k.stroke(line([[-14, 6], [-3, 9], [10, 7]].map(m)), '#a88a98', .9, .5);
    } });
  }
  // Boiled cassava: long white pieces, split open at the end.
  function cassavaA(k, x, y, rot, s = 1) {
    const m = place(x, y, rot, s), T = p => p.map(m);
    k.piece(shape(T([[-34, -5], [-30, -12], [-12, -13], [10, -12.4], [29, -12], [36, -6], [29, -1], [35, 6], [27, 12], [6, 13], [-14, 13], [-31, 10]])), { fill: k.across('#ffffff #fbf7ea:.5 #ddd2b4', m([0, -13]), m([0, 13])), h: 1.1 * s, depth: 4 * s, side: '#c4b48c', w: 2.8 * s, lo: .12, hi: .9, loC: '#7a6430', inner: () => {
      k.stroke(line(T([[34, -1], [16, .6], [-4, -.6], [-20, .8]])), '#b39d68', f(1.7 * s), .75); k.stroke(line(T([[34, .6], [16, 2.2], [-4, 1], [-20, 2.4]])), '#fff', f(1.2 * s), .9);
      k.stroke([-7, 6].map(v => line(T([[-26, v], [-4, v + 1.4], [20, v]]))).join(''), '#d3c59c', f(.9 * s), .8);
    } });
  }
  // Fine toasted cassava grains.
  function gariA(k, at, n, s = 1) { [['#b98a40', 2.4, .9, .55], ['#e9cd8c', 2.2], ['#f3dda6', 1.9], ['#fbecc4', 1.6], ['#fff8e2', 1.1]].forEach(([c, w, q = 0, o], i) => k.stroke(dots(many(Math.round(n * [.22, .24, .22, .18, .14][i]), at).map(p => [p[0] + q, p[1] + q * 1.3])), c, f(w * s), o)); }
  // Little black clay dish of red ground pepper.
  function sauceA(k, x, y, r) {
    const b = bowl(k, { x, y, r, wall: .1, rim: '#6d5348 #3a2a23 #1d130f', inside: '#1a100c #4a3529', edge: '#1a100c', h: 2, glaze: .5 });
    k.fill(oval(x, y, b), k.rad('#ea5a2c #b52c10:.6 #741508')); k.lumps({ at: k.area(x, y, b - 3), n: r, layers: 3, size: [1.8, 3.4], colors: ['#d43c1a', '#e8562c', '#bd2a10'], top: ['#ff8a5a', '#ffab7a', '#f4663a'], gloss: .8 }); bits(k, k.area(x, y, b - 4), 5, ['#fff0dc', '#fff'], [.9, 1.5]); bits(k, k.area(x, y, b - 4), 4, ['#5c9a34', '#c4ea8a'], [.9, 1.6]);
  }
  // Kenkey: the ball lying in its opened dry corn husk.
  function kenkeyA(k, x, y, r, rot = 0) {
    const leafy = (l, w) => { const o = shape([[0, -w * .8], [l * .4, -w], [l * .8, -w * .55], [l, 0], [l * .8, w * .55], [l * .4, w], [0, w * .8]]); return [k.keep(() => k.piece(o, { fill: k.across('#fbf0c8 #e6d296:.45 #b99c58', [0, -w], [0, w]), h: 0, w: 2.4, lo: .16, hi: .6, loC: '#6b4a12', edge: '#a88a48', inner: () => {
      const g = v => v.map(q => line([[-3, q * w], [l * .5, q * w * 1.1], [l, q * w * .2]])).join(''); k.stroke(g([-.6, -.25, .1, .45, .75]), '#8f7434', .8, .55); k.stroke(g([-.42, .28]), '#fffbe0', .8, .8);
    } })), k.sprite(`<path d="${o}" fill="${SHADE}" stroke="${SHADE}" stroke-width="3" stroke-linejoin="round" opacity=".16"/>`)]; };
    const thin = leafy(40, 15.5), wide = leafy(48, 20), flap = leafy(30, 18), strip = (id, a, up, s = 1) => { const c = place(x, y, rot + a, r / 30)([up, 0]); k.put(id[1], c[0] + 1.2, c[1] + 2.2, rot + a, s * r / 30); k.put(id[0], c[0], c[1], rot + a, s * r / 30); };
    for (const [id, a, up, s] of [[thin, 156, 14], [thin, 206, 14, 1.05], [thin, -26, 14, .95], [thin, 25, 14, 1.05], [wide, 182, 10], [wide, 2, 10, .96], [wide, -92, 6, .72], [wide, 100, 6, .74]]) strip(id, a, up, s);
    k.piece(k.blob(x, y, r, r * .92, { n: 10, j: .03, rot }), { fill: k.rad('#fffaea #f0e3c2:.5 #c0a670', .36, .3, .78), h: r / 18, w: r * .22, lo: .18, hi: .5, loC: '#6b4a12', inner: () => {
      const m = place(x, y, rot + 40, r / 30); k.stroke([-12, 3, 16].map(v => line([[-26, v * .8], [-4, v * 1.15], [k.r(4, 24), v]].map(m))).join(''), '#b0935a', 1, .35); k.stroke(dots(many(22, k.area(x, y, r * .85))), '#a88748', .9, .6);
    } });
    k.fill(k.blob(x - r * .34, y - r * .42, r * .26, r * .12, { rot: -36 }), '#fff', .75); 
    strip(flap, 64, 15);
  }
  // Small crisp fried fish.
  function anchoviesA(k, list, s = 1) {
    const one = tone => k.sprite((() => { const b = shape([[-17, .4], [-13, -2.6], [-4, -3.8], [6, -3], [13, -1.2], [18, -3.6], [20, -3.4], [17.4, .4], [20, 4.2], [18, 4.2], [13, 1.6], [6, 3], [-4, 3.6], [-13, 2.6]]); return `<path d="${b}" transform="translate(.9 1.600)" fill="${SHADE}" opacity=".4"/><path d="${b}" fill="${k.lin(tone, 0, 1)}" stroke="#4a2a0c" stroke-width=".5"/><path d="M-11 .4Q0-.8 13 0" fill="none" stroke="#fff3cc" stroke-width="1" opacity=".75"/><path d="M-10.500-2.200Q-9 .2-10.400 2.200M-4 1.200l1 1.400M0 1.200l1 1.200M4 1l1 1.200" fill="none" stroke="#4a2408" stroke-width=".7" stroke-linecap="round" opacity=".7"/><path d="M-9-2.300Q-4-3.200 2-2.700" fill="none" stroke="#fff" stroke-width=".8" stroke-linecap="round" opacity=".6"/><circle cx="-13.400" cy="-.6" r="1.200" fill="#fff6dc"/><circle cx="-13.400" cy="-.6" r=".8" fill="#140a04"/>`; })());
    const set = [one('#6b4518 #c98f3c:.35 #f6d58a:.65 #a8691f'), one('#5a4a34 #a89468:.3 #f0e2ba:.65 #b07a30'), one('#7a3f10 #d98a30:.4 #f5bf62:.7 #8f4c12')];
    list.forEach(([x, y, a], i) => k.put(set[i % 3], x, y, a, s * k.r(.94, 1.1)));
  }
  // Tinned fish: sardine whole, mackerel in thick chunks. Silver skin, pale cut end.
  function tinFishA(k, x, y, rot, s, l = 30, big) {
    const m = place(x, y, rot, s), T = p => p.map(m), h = big ? 14 : 9.4, e = big ? .82 : .5;
    k.piece(shape(T([[-l, -h * .86], [-l * .5, -h * 1.05], [l * .3, -h * .95], [l, -h * e], [l * 1.06, 0], [l, h * e], [l * .3, h * .95], [-l * .5, h * 1.05], [-l, h * .86], [-l * 1.08, 0]])), { fill: k.across(big ? '#2f4350 #6c8794:.25 #dfe3dc:.55 #f0dcb8:.78 #b98f5e' : '#2c4656 #7596a5:.26 #eef3f1:.52 #dfe0d2:.75 #a59872', m([0, -h]), m([0, h])), h: 1.2 * s, w: 2.8 * s, lo: .24, hi: .5, loC: '#1a1a14', inner: () => {
      k.stroke(big ? Array.from({ length: Math.ceil(l / 3) }, (_, i) => line(T([[-l + 8 + i * 6.6, -h - 1], [-l + 11 + i * 6.6, -h * .6], [-l + 8 + i * 6.6, -h * .2]]))).join('') : dots(Array.from({ length: 7 }, (_, i) => m([-l * .55 + i * l * .24, -h * .24]))), '#16262e', f((big ? 1.8 : 1.7) * s), .65);
      k.stroke(line(T([[-l, h * .16], [0, h * .1], [l, 0]])), '#8a8f86', f(.9 * s), .6);
      k.piece(shape(T([[-l * 1.12, -h], [-l * .92, -h * .8], [-l * .84, 0], [-l * .92, h * .8], [-l * 1.12, h], [-l * 1.2, 0]])), { fill: k.lin('#ffeed6 #dcae84'), h: 0, w: 1.4 * s, edge: '#a87850' }); k.stroke(line(T([[-l * .98, -h * .6], [-l * .92, 0], [-l * .98, h * .6]])), '#a8653c', f(1.1 * s), .6);
    } });
    k.stroke(line(T([[-l * .6, -h * .56], [0, -h * .66], [l * .6, -h * .5]])), '#fff', f(1.7 * s), .8);
  }
  // Grilled tuna steak: brown crust, curved flakes, strip of dark skin.
  function tunaA(k, x, y, rot, s = 1) {
    const m = place(x, y, rot, s), T = p => p.map(m), o = [[-40, 2], [-34, -14], [-16, -23], [8, -24], [30, -17], [41, -3], [35, 11], [16, 19], [-10, 21], [-32, 15]];
    k.piece(shape(T(o)), { fill: k.rad('#f6c8a0 #da9468:.45 #a65c34:.8 #682f14', .4, .32, .8), h: 1.5 * s, depth: 5 * s, side: k.lin('#c98a62 #8a4a28'), w: 3.4 * s, lo: .28, hi: .5, hiC: '#ffe6c4', inner: () => {
      const c = [10, 18, 26, 34, 42].map(q => line(T([[-q, -22], [-q * .5 + 4, -8], [-q * .45 + 4, 6], [-q, 24]])) + line(T([[q, -22], [q * .5 + 4, -8], [q * .45 + 4, 6], [q, 24]]))).join(''); k.stroke(c, '#8a4520', f(1.2 * s), .55); k.stroke(line(T([[4, -26], [5, 0], [4, 24]])), '#7a3a18', f(2 * s), .5);
      k.stroke([-24, -8, 8, 24].map(u => line(T([[u - 9, 24], [u + 9, -26]]))).join(''), '#301204', f(3.8 * s), .58); k.stroke([-24, -8, 8, 24].map(u => line(T([[u - 6.6, 24], [u + 11.4, -26]]))).join(''), '#ffdca8', f(.9 * s), .5);
      k.stroke(line(T([[-40, 4], [-30, 15], [-10, 20.4], [16, 18.4], [36, 10]])), '#2b3136', f(9 * s), .9); k.stroke(line(T([[-38, 5], [-28, 14.6], [-10, 19], [15, 17]])), '#a9bcc4', f(1.3 * s), .7);
      k.stroke(dots(many(22, k.area(x, y, 32 * s, 16 * s, rot))), '#c2341a', 1.3, .85);
    } });
    k.stroke(line(T([[-24, -14], [-10, -19], [8, -19.6]])), '#fff', f(2 * s), .7);
  }
  function lemonA(k, x, y, rot, s = 1) {
    const m = place(x, y, rot, s), o = [[-17, 0], [-14, -9], [-5, -13], [5, -13], [14, -9], [17, 0], [8, 3], [-8, 3]];
    k.piece(shape(o.map(m)), { fill: k.lin('#ffe45c #f0b91a'), h: s, w: 2 * s, inner: () => {
      k.fill(shape(o.map(p => m([p[0] * .82, p[1] * .79]))), '#fffbe0'); for (const q of [-55, 0, 55]) { const t = place(...m([0, 1.4]), rot + q, s); k.fill(shape([[0, -1], [-3.6, -8], [0, -10.4], [3.6, -8]].map(t)), '#fbdc4e'); }
    } });
  }
  // Koobi: salted tilapia, split and dried flat, tail end.
  function koobiA(k, x, y, rot, s = 1) {
    const m = place(x, y, rot, s), T = p => p.map(m);
    k.piece(shape(T([[34, -5], [44, -8], [58, -19], [61, -14], [55, 0], [61, 14], [58, 19], [44, 8], [34, 5]])), { fill: k.lin('#c79a5c #7a5226'), h: s, w: 2 * s, inner: () => k.stroke([-12, -6, 0, 6, 12].map(v => line(T([[38, v * .2], [50, v * .7], [62, v * 1.3]]))).join(''), '#4a2c10', f(.9 * s), .6) });
    k.piece(shape(T([[-38, -18], [-22, -26], [0, -25], [20, -15], [40, -5], [40, 5], [20, 15], [0, 25], [-22, 26], [-38, 18], [-34, 6], [-40, 0], [-34, -7]])), { fill: k.across('#8f7450 #e2c184:.16 #f6e0ae:.42 #d9b06c:.52 #f3d99f:.62 #d3a660:.86 #7d5c34', m([0, -26]), m([0, 26])), h: 1.3 * s, w: 3 * s, lo: .25, hi: .5, inner: () => {
      const b = [-28, -20, -12, -4, 4, 12, 20, 28]; k.stroke(b.map(u => line(T([[u + 6, 0], [u, -10], [u - 7, -24]])) + line(T([[u + 6, 0], [u, 10], [u - 7, 24]]))).join(''), '#a8753a', f(1.3 * s), .6);
      k.stroke(line(T([[-40, 0], [0, .6], [42, 0]])), '#8a5422', f(3.6 * s), .8); k.stroke(line(T([[-40, -1], [0, -.4], [42, -1]])), '#fff0cc', f(1.2 * s), .8);
      k.stroke(dots(many(30, k.area(x, y, 32 * s, 20 * s, rot))), '#fff', 1.3, .85);
    } });
  }
  // Slice of grilled pork: dark crust, juicy middle, a thin line of fat.
  function porkA(k, x, y, rot, s = 1) {
    const m = place(x, y, rot, s), o = [[-26, -4], [-21, -12], [-4, -14], [14, -13], [26, -7], [27, 5], [18, 12], [0, 13], [-18, 12]].map(p => [p[0] + k.r(-1.5, 1.5), p[1] + k.r(-1, 1)]);
    k.piece(shape(o.map(m)), { fill: k.lin('#a04a1c #6d2a0c:.6 #3a1204'), h: 1.2 * s, depth: 3 * s, side: '#4a1a08', w: 2 * s, lo: .2, hi: .4 });
    k.piece(shape(o.map(p => m([p[0] * .88, p[1] * .8]))), { fill: k.rad('#f3c39c #dc9468:.55 #b0643a', .4, .34, .75), h: 0, w: 2 * s, lo: .22, hi: .4, inner: () => {
      const g = v => line([[-24, v], [-8, v + 2.4], [8, v - 1.6], [24, v + 1]].map(m)); k.stroke([-6, 0, 6].map(g).join(''), '#a85a34', f(1.1 * s), .6); k.stroke([-4.6, 1.4].map(g).join(''), '#ffe9d2', f(1.2 * s), .8);
      k.stroke([-12, 2, 16].map(u => line([[u - 4, 14], [u + 4, -14]].map(m))).join(''), '#4a1c08', f(2.8 * s), .5);
    } });
    k.stroke(line([[-18, -9.4], [-4, -11.4], [10, -10.8]].map(m)), '#ffe2bc', f(1.5 * s), .8);
  }
  // Gizzard: two firm dark lobes with silvery skin between.
  function gizzardA(k, x, y, rot, s = 1) {
    const m = place(x, y, rot, s);
    k.piece(shape([[-17, 0], [-14, -9], [-5, -11], [1, -7], [8, -11], [16, -7], [18, 2], [12, 10], [3, 8], [-6, 11], [-14, 8]].map(m)), { fill: k.rad('#c27a62 #8f4633:.5 #4a180e', .36, .28, .85), h: s, depth: 2.4 * s, side: '#4a180e', w: 3 * s, lo: .3, hi: .45, hiC: '#ffdcc8', inner: () => { k.fill(k.blob(...m([1, 0]), 5 * s, 7.6 * s, { rot, j: .2 }), '#ecc8c0', .4); k.stroke([[-13, -4], [-12, 3], [10, -5], [11, 3]].map(p => line([p, [p[0] + 3, p[1] - 1], [p[0] + 6, p[1]]].map(m))).join(''), '#5a2012', f(1 * s), .5); } });
    k.stroke(line([[-11, -5.4], [-7, -7.6], [-3, -6.6]].map(m)), '#fff', f(1.5 * s), .8);
  }
  // Tripe: a pale frilled sheet, gathered into folds, with a rough towel-like face.
  function tripeA(k, x, y, rot, s = 1) {
    const m = place(x, y, rot, s), T = p => p.map(m), o = Array.from({ length: 26 }, (_, i) => { const a = i / 26 * TAU, q = i % 2 ? 1.16 : .92; return [Math.cos(a) * 27 * q, Math.sin(a) * 18 * q]; });
    k.piece(shape(T(o)), { fill: k.rad('#fffaf0 #f0e1c6:.5 #bfa27a', .38, .3, .8), h: 1.2 * s, depth: 3 * s, side: '#a88860', w: 3 * s, lo: .2, hi: .7, loC: '#6b4a24', inner: () => {
      const c = many(70, k.area(x, y, 26 * s, 17 * s, rot)); k.stroke(dots(c.map(p => [p[0] + .7, p[1] + .9])), '#b89468', f(2.5 * s), .6); k.stroke(dots(c), '#fff8ea', f(2.1 * s), .9);
      const u = [-19, -7, 6, 18], g = (q, z) => u.map(v => line(T([[v * 1.25 + q, -21], [v * .9 + 3 + q, -6], [v * .8 - 2 + q, 7], [v * 1.2 + q, 21]]))).join(''); k.stroke(g(0), '#7a5228', f(2.6 * s), .5); k.stroke(g(-2.6), '#fff', f(2.2 * s), .8);
    } });
  }
  function liverA(k, x, y, rot, s = 1) {
    const m = place(x, y, rot, s);
    k.piece(corners([[-25, 1], [-13, -14], [12, -15], [25, -3], [15, 13], [-14, 13]].map(p => m([p[0] + k.r(-2, 2), p[1] + k.r(-2, 2)])), 7 * s), { fill: k.rad('#b06a50 #7d3828:.5 #45160e', .36, .28, .9), h: 1.1 * s, depth: 4 * s, side: '#54201a', w: 3 * s, lo: .25, hi: .45, hiC: '#ffd2b8', inner: () => {
      const c = [[-8, 2], [6, -4], [9, 6]].map(m); k.fill(c.map(p => oval(p[0], p[1], 2.6 * s, 1.8 * s)).join(''), '#3a100a', .75); k.stroke(line([[-20, 4], [-6, -3], [8, 2], [22, -3]].map(m)), '#4a1810', f(1.1 * s), .45);
    } });
    k.stroke(line([[-13, -8], [-3, -11], [8, -11]].map(m)), '#fff', f(1.9 * s), .6);
  }
  // Bed of thick red stew.
  function stewA(k, x, y, rx, ry, rot, tone = '#f0602a #c93a12:.6 #831a06', edge = '#e2561c') {
    base(k, k.blob(x, y, rx, ry, { n: 15, j: .05, rot }), k.rad(tone), edge); const at = k.area(x, y, rx - 3, ry - 3, rot);
    k.oil(k.area(x, y, rx, ry, rot, seg(x, y, rx * .86, ry * .86)), 22, [1.4, 3.6], '#f07a1e', '#ffbe66', .9);
    k.lumps({ at, n: 34, layers: 3, size: [3, 7], flat: .7, colors: ['#cf3d16', '#dc4c1f', '#c23410'], top: ['#ee6a36', '#f58050', '#e85a2a'], shade: '#5f1004', so: .35, to: .6, j: .3, gloss: .5 }); return at;
  }

  const turnsB = (x, y, r, turns, from = 0, n = 44, o = .06) => Array.from({ length: n }, (_, i) => { const t = i / (n - 1), a = from + t * TAU * turns; return [x + Math.cos(a) * r * (o + t * (1 - o)), y + Math.sin(a) * r * (o + t * (1 - o))]; });
  // Whole fish, head to the left: fresh tilapia, or a small smoked herring.
  function fishB(k, x, y, rot, s, smoked) {
    const m = place(x, y, rot, s), T = p => p.map(m), h = smoked ? 15 : 33;
    const fin = k.across(smoked ? '#2e1808 #8a5520' : '#4d5a55 #a9a48c', m([0, -44]), m([0, 0])), rays = (us, a, b) => k.stroke(us.map(u => line(T([[u, a], [u + 6, b]]))).join(''), '#22180f', f(.9 * s), .45);
    k.piece(shape(T(smoked ? [[54, -3], [68, -7], [84, -20], [87, -16], [77, 0], [87, 17], [84, 20], [68, 7], [54, 3]] : [[52, -8], [66, -12], [82, -23], [86, -18], [82, 0], [87, 20], [82, 25], [66, 13], [52, 9]])), { fill: fin, h: s, w: 2 * s, inner: () => k.stroke([-14, -7, 0, 7, 14].map(v => line(T([[60, v * .4], [84, v * 1.2]]))).join(''), '#22180f', f(.9 * s), .5) });
    if (!smoked) for (const [p, u, a, b] of [[[[-38, -22], [-28, -40], [-6, -45], [22, -41], [44, -30], [46, -18], [0, -24]], [-26, -14, -2, 10, 22, 34], -26, -46], [[[8, 24], [20, 40], [40, 32], [46, 16], [20, 18]], [16, 25, 34], 22, 40]]) k.piece(shape(T(p)), { fill: fin, h: s, w: 2 * s, inner: () => rays(u, a, b) });
    k.piece(shape(T(smoked ? [[-76, 1], [-62, -9], [-36, -15], [0, -15.5], [34, -10], [62, -4], [62, 4], [34, 10], [0, 15], [-36, 15], [-62, 10]] : [[-78, 4], [-64, -14], [-42, -28], [-12, -34], [18, -29], [44, -16], [64, -8], [64, 9], [44, 18], [18, 29], [-12, 32], [-42, 28], [-64, 18]])), { fill: k.across(smoked ? '#3a1f0a #8f5a1e:.28 #d99f45:.58 #f0c670:.72 #8a4f18' : '#46564f #8b9c90:.28 #d3cfb8:.55 #f3e3cb:.75 #d08a55', m([0, -h]), m([0, h])), h: s * 1.5, w: 5 * s, lo: .3, hi: .35, hiC: smoked ? '#ffe3a0' : '#fff', inner: () => {
      let a = ''; for (let u = -32; u < 58; u += smoked ? 7 : 8.5) for (let v = smoked ? -9 : -26; v < h; v += smoked ? 6 : 7.5) a += line(T([[u, v - 3], [u + 3.6, v], [u, v + 3]]));
      k.stroke(a, smoked ? '#4a270a' : '#5f6a60', f(.8 * s), .4); k.stroke(line(T([[-36, -3], [0, -3], [62, 0]])), smoked ? '#ffe6a8' : '#5b675f', f(1.1 * s), .6);
      k.fill(shape(T([[-86, 4], [-70, -h], [-46, -h - 2], [-40, -4], [-44, 12], [-54, h], [-72, h]])), smoked ? '#2b1405' : '#55635b', smoked ? .4 : .3);
      k.stroke(line(T([[-47, -h * .8], [-39, -4], [-41, 9], [-50, h * .8]])), '#22150c', f(1.7 * s), .7);
      if (!smoked) k.stroke([-16, 6, 28].map(u => line(T([[u - 3, 14], [u - 2, 0], [u + 4, -15]]))).join(''), '#6b2a14', f(3 * s), .75), k.stroke([-16, 6, 28].map(u => line(T([[u - 1.6, 13], [u - .6, 0], [u + 5.4, -14]]))).join(''), '#fff6e4', f(1.8 * s), .95);
      k.stroke(line(T([[-80, 5], [-73, 6], [-68, 9]])), '#22150c', f(1.4 * s), .8);
    } });
    if (!smoked) k.piece(shape(T([[-34, 3], [-20, -3], [-6, 3], [-14, 13], [-28, 11]])), { fill: k.lin('#c9bf9f #7d7f6d'), h: .6 * s, w: 1.6 * s });
    const e = m([-61, smoked ? -2 : -5]), q = (smoked ? 3 : 4.2) * s;
    k.fill(oval(e[0], e[1], q), smoked ? '#1a0e07' : '#e8dfc4'); k.fill(oval(e[0], e[1], q * .6), smoked ? '#d8c49a' : '#15100c'); k.fill(oval(e[0] - q * .2, e[1] - q * .2, q * .22), '#fff');
    k.stroke(line(T([[-32, -h * .66], [-6, -h * .8], [22, -h * .62]])), '#fff', f(1.8 * s), .55);
  }
  // Small round things kept as one sprite: soya beans, tiger nuts, maize, carrot, cashews.
  const seedB = (k, r, tone, more = '') => k.sprite(`<circle cx=".8" cy="1.2" r="${r}" fill="#3a1202" opacity=".5"/><circle r="${r}" fill="${k.rad(tone, .36, .3, .8)}"/>${more}<path d="M${f(-r * .55)} ${f(-r * .3)}q${f(r * .2)} ${f(-r * .4)} ${f(r * .65)} ${f(-r * .4)}" fill="none" stroke="#fff" stroke-width="1" stroke-linecap="round" opacity=".85"/>`);
  const maizeB = (k, tone) => { const d = shape([[-5.4, 0], [-4.6, -4], [0, -5], [4.4, -3.6], [6.6, 0], [4.4, 3.6], [0, 5], [-4.6, 4]]);
    return k.sprite(`<path d="${d}" transform="translate(.8 1.3)" fill="#5a3208" opacity=".45"/><path d="${d}" fill="${k.rad(tone, .36, .3, .8)}"/><path d="M4 -1.600q2 1.600 0 3.200" fill="none" stroke="#b98d4a" stroke-width="1.300" stroke-linecap="round" opacity=".7"/><path d="M-3.400-2Q-1.600-3.600 1-3.400" fill="none" stroke="#fff" stroke-width="1.200" stroke-linecap="round" opacity=".95"/>`); };
  const carrotB = k => k.car ||= k.sprite(`<circle cx=".8" cy="1.5" r="6.600" fill="#3a1202" opacity=".45"/><circle r="6.500" fill="${k.lin('#ff9d3a #e06a0c')}"/><circle r="5.200" fill="${k.rad('#ffb95e #ff962c:.7 #f58418', .4, .36, .7)}"/><circle r="2.400" fill="#ffc676" stroke="#ef8a22" stroke-width=".7"/><path d="M-4.300-2.200Q-3-4.500-.6-4.900" fill="none" stroke="#fff" stroke-width="1.100" stroke-linecap="round" opacity=".8"/>`);
  const tigerB = k => k.tig ||= ['#ecc48a #c08a4c:.55 #835022', '#dfb072 #ae7639:.55 #72431b'].map(t => { const d = shape([[-6.4, 0], [-5, -4], [-1, -5.2], [3.8, -4.2], [6.6, -.6], [4.4, 3.8], [0, 5], [-5, 3.8]]);
    return k.sprite(`<path d="${d}" transform="translate(1 1.700)" fill="${SHADE}" opacity=".4"/><path d="${d}" fill="${k.rad(t, .36, .28, .82)}"/><path d="M-3.200-3.400Q-4.200-.4-2.800 3M1-3.800Q.2-1 1.200 1.400M.4 3.800L2.400 2.200M4.200-1.800Q4.800 0 3.800 1.800" fill="none" stroke="#5f3411" stroke-width=".8" stroke-linecap="round" opacity=".5"/><path d="M-4.600-1.200Q-4-3-2-3.600M-.4-3.400L1.800-3.300" fill="none" stroke="#ffe9c4" stroke-width="1.100" stroke-linecap="round" opacity=".75"/>`); });
  const tigersB = (k, at, n, s = 1) => many(n, at).forEach((p, i) => k.put(tigerB(k)[i % 2], p[0], p[1], k.r(-70, 70), s * k.r(.88, 1.14)));
  // Smooth porridge with a stirred ridge. tone, dark ridge, light ridge.
  function porridgeB(k, x, y, r, tone, lo, hi, more) {
    k.within(oval(x, y, r), () => {
      k.fill(oval(x, y, r), k.rad(tone, .42, .38, .7));
      const i = k.def(line(turnsB(x + 2, y + 3, r * 1.06, 2.6, 2.4)));
      k.add(`<g fill="none" stroke-linecap="round"><use href="#${i}" x="1.500" y="2.300" stroke="${lo}" stroke-width="${f(r * .07)}" opacity=".3"/><use href="#${i}" stroke="${hi}" stroke-width="${f(r * .09)}" opacity=".45"/></g>`);
      more?.(); lipShade(k, x, y, r);
    });
    k.stroke(arc(x, y, r * .8, 205, 248), '#fff', f(r * .05), .6); k.stroke(arc(x, y, r * .8, 256, 261), '#fff', f(r * .045), .5);
  }
  // Poured milk: a white ribbon that thins out and melts into the food at its edge.
  function milkB(k, p, w = 5, c = '#fff') {
    const side = (q, wide) => p.map((v, i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, t = i / (p.length - 1), z = q * (w * .5 * (.12 + 1.15 * Math.sin(Math.PI * Math.min(1, t * .8 + .12)) * (1 + .3 * Math.sin(i * 1.3))) + wide); return [v[0] - (b[1] - a[1]) / d * z, v[1] + (b[0] - a[0]) / d * z]; });
    for (const [wide, o] of [[2, .16], [.9, .3], [0, .92]]) k.fill(shape([...side(1, wide), ...side(-1, wide).reverse()]), c, o);
  }
  // Spoonful of groundnut paste with a stirred top.
  function pasteB(k, x, y, rx, ry, rot = 0) {
    k.piece(k.blob(x, y, rx, ry, { n: 12, j: .035, rot }), { fill: k.rad('#e4b06a #c4873f:.6 #935722'), h: .8, w: rx * .2, lo: .25, hi: .4, inner: () => { const m = place(x, y, 0, 1), c = k.def(line(Array.from({ length: 22 }, (_, i) => { const t = i / 21, a = t * TAU * 1.7 + .6; return m([Math.cos(a) * rx * (.08 + t * .72), Math.sin(a) * ry * (.08 + t * .72)]); }))), w = rx * .15;
      k.add(`<g fill="none" stroke-linecap="round"><use href="#${c}" x="${f(w * .25)}" y="${f(w * .42)}" stroke="#6b3a0e" stroke-width="${f(w)}" opacity=".4"/><use href="#${c}" stroke="#d6a05a" stroke-width="${f(w)}"/><use href="#${c}" x="${f(-w * .14)}" y="${f(-w * .18)}" stroke="#f7d7a4" stroke-width="${f(w * .36)}" opacity=".9"/></g>`); } });
  }
  // Slice of soft white bread with a golden crust.
  function breadB(k, x, y, rot, s) {
    const m = place(x, y, rot, s), o = [[-37, 35], [-37, 2], [-42, -14], [-36, -31], [-16, -36], [16, -36], [36, -31], [42, -14], [37, 2], [37, 35]];
    k.piece(corners(o.map(m), 10 * s), { fill: k.lin('#e0a052 #b9742c:.6 #8a4d18'), h: 1.7 * s, depth: 5 * s, side: '#a8662a', w: 3 * s, lo: .22, hi: .5 });
    k.piece(corners(o.map(p => m([p[0] * .92, p[1] * .92])), 9 * s), { fill: k.rad('#fffdf6 #fdf3de:.65 #efd9b0'), h: 0, w: 2 * s, lo: .1, hi: .7, inner: () => { let a = ''; const at = k.area(x, y, 40 * s, 36 * s, rot); for (let i = 0; i < 34; i++) a += `M${xy(at())}l${f(k.r(-1.6, 1.6))} .7`; k.stroke(a, '#cfae78', 1.2, .55); } });
  }
  // Tinned sardine: silver skin, dark back, tail end cut off.
  function sardineB(k, x, y, rot, s = 1) {
    const m = place(x, y, rot, s), T = p => p.map(m);
    k.piece(shape(T([[-31, -5], [-22, -8.6], [0, -9.4], [20, -6], [33, -2.6], [33, 2.8], [20, 6], [0, 8.6], [-22, 8.4], [-31, 5]])), { fill: k.across('#33475a #6f8a9c:.28 #dfe9ec:.5 #f7f4e8:.68 #b8a98a', m([0, -9]), m([0, 9])), h: s, w: 2.6 * s, lo: .25, hi: .5, inner: () => {
      k.fill(shape(T([[-33, -8], [-27, -7], [-28, 0], [-26, 8], [-33, 8]])), '#dba98a', .9); k.stroke(line(T([[-28, -1], [0, -1.4], [32, 0]])), '#50626e', f(1 * s), .6);
      k.stroke([-18, -9, 0, 9, 18].map(u => line(T([[u, -7], [u + 2.6, -3.6], [u, -1.6]]))).join(''), '#1f2d38', f(1.3 * s), .5);
    } });
    k.stroke(line(T([[-20, -4.6], [-4, -5.8], [12, -4.6]])), '#fff', f(1.5 * s), .85);
  }
  // Thin pancake folded in four: point at 0,0, round edge to the right.
  function crepeB(k, x, y, rot, s) {
    const m = place(x, y, rot, s), fan = (r, a, b) => corners([[-4, 0], ...Array.from({ length: 7 }, (_, i) => { const t = (a + (b - a) * i / 6) * TAU / 360; return [Math.cos(t) * r * (i % 2 ? 1.02 : .99), Math.sin(t) * r]; })].map(m), 5 * s);
    k.piece(fan(82, -39, 41), { fill: k.lin('#eab765 #c98534'), h: 1.3 * s, depth: 2 * s, side: '#b87a30', w: 2 * s, lo: .25, hi: .5 }); k.piece(fan(78, -40, 37), { fill: k.lin('#f3cd84 #dca04c'), h: .4 * s, w: 2 * s, lo: .25, hi: .6 });
    k.piece(fan(73, -41, 34), { fill: k.rad('#ffe9b4 #f8d185:.5 #e0a04a', .4, .4, .7), h: .5 * s, w: 2.6 * s, lo: .22, hi: .7, inner: () => {
      const at = k.area(...m([44, -3]), 34 * s, 30 * s, rot), spot = (n, l, h, c, o) => k.fill(many(n, at).map(q => k.blob(q[0], q[1], k.r(...l) * s, k.r(...h) * s, { n: 6, j: .32 })).join(''), c, o);
      spot(9, [4, 8], [3, 5], '#c9802c', .3); spot(9, [2, 4.6], [1.4, 3], '#a75c18', .42); spot(7, [1.4, 3], [1, 2], '#fff6d8', .6); k.stroke(arc(...m([0, 0]), 67 * s, rot - 36, rot + 29), '#a75c18', f(1.6 * s), .35);
    } });
  }
  // Mango cheek, scored into cubes and turned out.
  function mangoB(k, x, y, rot, s) {
    const m = place(x, y, rot, s), o = [[-46, 2], [-42, -16], [-24, -28], [0, -32], [24, -29], [42, -17], [48, 0], [41, 18], [22, 29], [0, 32], [-24, 28], [-42, 17]];
    k.piece(shape(o.map(m)), { fill: k.lin('#d9c23c #f0a02c:.3 #e0502a:.7 #a82a1c'), h: 1.6 * s, depth: 3 * s, side: '#b5451f', w: 3 * s, lo: .25, hi: .5 });
    k.piece(shape(o.map(p => m([p[0] * .9, p[1] * .87]))), { fill: k.rad('#f08f0e #dd7806:.6 #c05c02'), h: 0, w: 2 * s, lo: .3, hi: .3 });
    const c = k.man ||= [0, 1].map(i => k.keep(() => k.piece(corners([[-6.6, -6.2], [6.4, -6.6], [6.6, 6.2], [-6.4, 6.6]], 3.4), { fill: k.lin(i ? '#ffe070 #ffc02c:.5 #f59e12' : '#ffd95e #ffb522:.5 #f0920c'), h: .6, depth: 4, side: '#d06f04', w: 1.8, lo: .1, hi: .85 })));
    for (let v = 0; v < 4; v++) for (let u = -2; u <= 2; u++) { const p = [u * 15.6 * (1 - .05 * Math.abs(v - 1.5)), (v - 1.5) * 14.4 - 1]; if ((p[0] / 45) ** 2 + (p[1] / 32) ** 2 < .92) k.put(c[(u + v) & 1], ...m(p), rot + u * 3 * (v - 1.5) + k.r(-3, 3), s * (1.06 - .06 * Math.abs(v - 1.5))); }
  }
  const cashewB = k => k.cas ||= ['#fff6e0 #f2d9ac:.55 #c99f62', '#fdecc8 #e8c68e:.55 #b98a4c'].map(t => { const d = shape([[-10, 3.6], [-10.6, -2], [-6, -6.8], [1, -7.6], [8, -5.4], [11, 0], [9.6, 4.6], [5.6, 4.6], [2.4, 2.2], [-1.4, 2], [-4.6, 5], [-8, 6]]);
    return k.sprite(`<path d="${d}" transform="translate(1.200 2)" fill="${SHADE}" opacity=".35"/><path d="${d}" fill="${k.rad(t, .4, .2, .85)}"/><path d="M-8 4.200Q-5 3.400-2.600.6T4 1.400T9 3.600" fill="none" stroke="#a87a3c" stroke-width="1" opacity=".45"/><path d="M-6.400-3Q-3.600-6.400 1-6.200" fill="none" stroke="#fff" stroke-width="1.500" stroke-linecap="round" opacity=".9"/>`); });
  // Watermelon wedge: rind on the round edge, point at the top.
  function melonB(k, x, y, rot, s) {
    const m = place(x, y, rot, s), fan = (r, w, top) => corners([[0, top], ...[1, .67, .34, 0, -.34, -.67, -1].map(t => [Math.sin(t * w) * r, Math.cos(t * w) * r])].map(m), 3 * s);
    k.piece(fan(76, .56, 0), { fill: k.lin('#4f9a3e #2c6b28:.5 #174a1a'), h: 1.5 * s, depth: 4 * s, side: '#15401a', w: 2.4 * s, lo: .2, hi: .4 });
    k.fill(fan(72, .57, 0), '#e6f2c4'); k.piece(fan(67, .575, 1), { fill: k.across('#ff7a68 #f2453c:.55 #e23a36:.85 #ff9a86', m([0, 0]), m([0, 67])), h: 0, w: 2.6 * s, lo: .12, hi: .45, loC: '#7a0a0a', inner: () => {
      const at = k.area(...m([0, 38]), 22 * s, 24 * s, rot); k.stroke(many(16, at).map(q => `M${xy(q)}l${f(k.r(-2, 2))} ${f(k.r(1, 3))}`).join(''), '#ffb3a4', f(1.2 * s), .6);
    } });
    const d = [[-8, 34], [7, 30], [0, 46], [-17, 50], [16, 48], [-7, 58], [9, 59]].map(p => { const q = m(p); return shape([[0, -4], [2.2, 0], [1.8, 2.6], [0, 3.4], [-1.8, 2.6], [-2.2, 0]].map(place(...q, rot - p[0] * 1.2, s * 1.1))); }).join('');
    k.fill(d, '#1c0d0a'); k.stroke([[-8, 34], [7, 30], [0, 46], [-17, 50], [16, 48], [-7, 58], [9, 59]].map(p => { const q = m(p); return `M${f(q[0] - .8)} ${f(q[1] - .9)}h.1`; }).join(''), '#fff', f(1.1 * s), .8);
  }
  const melonCubeB = (k, x, y, rot, s) => cube(k, x, y, rot, s, k.lin('#ff8674 #f04a40:.55 #d9302e'), '#b8221f', m => { k.fill([[-3, 1], [4, -3], [2, 5]].map(p => oval(...m(p), 1.5 * s, 2 * s)).join(''), '#1c0d0a'); k.stroke(line([[-6, -5], [-1, -6], [3, -5.4]].map(m)), '#fff', f(1.4 * s), .65); });
  // Whole peeled tangerine, seen from the top.
  function tangerineB(k, x, y, r) {
    k.piece(k.blob(x, y, r, r * .97, { n: 11, j: .03 }), { fill: k.rad('#ffc05a #ff961e:.55 #e06a06'), h: r / 16, w: r * .22, lo: .25, hi: .5, inner: () => {
      const a = Array.from({ length: 9 }, (_, i) => i / 9 * TAU + .2), c = a.map(t => line([[x, y], [x + Math.cos(t + .06) * r * .5, y + Math.sin(t + .06) * r * .5], [x + Math.cos(t) * r, y + Math.sin(t) * r]])).join('');
      k.stroke(c, '#b44e04', f(r * .13), .4); k.stroke(c, '#ffe6bd', f(r * .055), .95); k.stroke(a.map(t => { const p = q => [x + Math.cos(t + .35) * r * q, y + Math.sin(t + .35) * r * q]; return line([p(.3), p(.62)]); }).join(''), '#ffeccb', f(r * .05), .6);
    } });
    k.fill(k.blob(x, y, r * .15, r * .14, { j: .25 }), '#fff1d6'); k.stroke(arc(x, y, r * .74, 205, 235), '#fff', f(r * .1), .7);
  }
  // Apple slice lying flat: skin on the outer curve, seed hollow on the inner edge.
  function appleB(k, x, y, rot, s, green) {
    const m = place(x, y, rot, s), o = [[-29, 7], [-26, -7], [-14, -17], [0, -20], [14, -17], [26, -7], [29, 7]];
    k.piece(shape([...o, [17, 10], [6, 7], [0, 5], [-6, 7], [-17, 10]].map(m)), { fill: k.lin(green ? '#a9d24a #6da32a' : '#ea4a3a #a8161a'), h: s, depth: 2.6 * s, side: green ? '#e3dca6' : '#ecd9a4', w: 2 * s, lo: .1, hi: .45 });
    k.piece(shape([...o.map(p => [p[0] * .93, p[1] * .84 + .6]), [16, 9.4], [6, 6.6], [0, 4.6], [-6, 6.6], [-16, 9.4]].map(m)), { fill: k.rad('#fffef4 #fdf5d6:.6 #f0dfa8', .5, .3, .7), h: 0, w: 2 * s, lo: .08, hi: .7, loC: '#8a6a1c', inner: () => { k.stroke(line([[-13, 5], [-7, -2.4], [0, -4.6], [7, -2.4], [13, 5]].map(m)), '#d5c581', f(1 * s), .7); k.fill(shape([[-6, 7], [-3.6, 0], [0, -1.6], [3.6, 0], [6, 7]].map(m)), '#e6d191', .85); } });
    k.fill(shape([[-1.6, 4], [-1.9, 1.6], [0, -1.4], [1.9, 1.6], [1.6, 4]].map(m)), '#4a220c');
  }
  // Fruit cut across. Guava: thin green skin, pink flesh, ring of pale seeds.
  function guavaB(k, x, y, r) {
    k.piece(k.blob(x, y, r, r * .95, { n: 11, j: .025 }), { fill: k.lin('#dbe58a #a9c24c:.5 #6f8f2a'), h: r / 16, depth: r * .1, side: '#7c9a30', w: r * .14, lo: .2, hi: .5 });
    k.piece(k.blob(x, y, r * .92, r * .87, { n: 11, j: .02 }), { fill: k.rad('#ff9a94 #fb7f7f:.5 #ffb9a6:.82 #fdecc4', .5, .5, .53), h: 0, w: 2.4, lo: .1, hi: .5, inner: () => {
      k.fill(k.blob(x, y, r * .5, r * .46, { n: 9, j: .06 }), '#f0606c', .6); k.fill(k.blob(x, y, r * .2, r * .17), '#ffb0a8', .9);
      const p = Array.from({ length: 24 }, (_, i) => { const a = i / 24 * TAU + k.r(-.1, .1), q = r * (i % 2 ? .5 : .34) * k.r(.92, 1.08); return `M${f(x + Math.cos(a) * q)} ${f(y + Math.sin(a) * q * .94)}h.1`; }).join('');
      k.add(`<g transform="translate(.5 .8)">`); k.stroke(p, '#a8323c', 3, .5); k.add('</g>'); k.stroke(p, '#ffeec2', 2.6);
    } });
    k.stroke(arc(x, y, r * .74, 205, 245), '#fff', f(r * .07), .75);
  }
  // Alasa: orange skin and a star of flat, shiny brown seeds.
  function alasaB(k, x, y, r, whole) {
    k.piece(k.blob(x, y, r, r * .97, { n: 11, j: .03 }), { fill: k.rad('#ffc266 #f5922c:.5 #c95f10'), h: r / 15, w: r * .2, lo: .25, hi: .45 });
    if (whole) { k.stroke(dots(many(16, k.area(x, y, r * .8))), '#b5560e', 1, .5); k.fill(k.blob(x - r * .36, y - r * .42, r * .24, r * .12, { rot: -38 }), '#fff', .8); k.fill(k.blob(x + r * .1, y + r * .08, r * .14, r * .12, { j: .3 }), '#7a4a1c', .8); return; }
    k.piece(k.blob(x, y, r * .86, r * .84, { n: 11, j: .02 }), { fill: k.rad('#fff0d2 #ffd9a0:.55 #fbb765', .5, .5, .55), h: 0, w: 2.4, lo: .12, hi: .5 });
    const star = q => shape(Array.from({ length: 10 }, (_, i) => { const a = i / 10 * TAU - TAU / 4, w = r * q * (i % 2 ? .4 : 1.05); return [x + Math.cos(a) * w, y + Math.sin(a) * w]; }));
    k.fill(star(.8), '#f29a4a', .6); k.fill(star(.72), '#fff6e6', .95);
    const seed = k.keep(() => { k.piece(shape([[-6.4, 0], [-2, -3.4], [4, -3.4], [7.4, 0], [4, 3.4], [-2, 3.4]]), { fill: k.lin('#a8622c #5d2c10:.5 #2f1406'), h: .5, w: 1.6, lo: .2, hi: .3 }); k.stroke('M-2.400-1.400L3-1.700', '#fff', 1.1, .75); });
    for (let i = 0; i < 5; i++) { const a = i * 72 - 90; k.put(seed, x + Math.cos(a * TAU / 360) * r * .43, y + Math.sin(a * TAU / 360) * r * .43, a, r / 20); }
  }
  // Passion fruit: purple shell, white pith, yellow pulp with black seeds.
  function passionB(k, x, y, r) {
    k.piece(k.blob(x, y, r, r * .97, { n: 11, j: .03 }), { fill: k.lin('#8f4a86 #5a2358:.5 #2e0f30'), h: r / 14, w: r * .18, lo: .25, hi: .45 });
    k.fill(k.blob(x, y, r * .86, r * .84, { n: 11, j: .02 }), k.lin('#f3dce4 #fff6f0'));
    k.piece(k.blob(x, y, r * .72, r * .7, { n: 10, j: .04 }), { fill: k.rad('#ffd84a #f7a81c:.6 #cf7408'), h: 0, w: 3, lo: .3, hi: .3, inner: () => k.lumps({ at: k.area(x, y, r * .6), n: 14, layers: 2, size: [r * .14, r * .2], colors: ['#fdb927', '#ffc93e'], top: '#ffe486', shade: '#a85a04', so: .4, gloss: .6 }) });
    const p = many(13, k.area(x, y, r * .54)).map(q => { const a = Math.atan2(q[1] - y, q[0] - x) * 360 / TAU, m = place(q[0], q[1], a, r / 20); return shape([[-3, 0], [0, -2], [3, -.8], [3, .8], [0, 2]].map(m)); }).join(''); k.fill(p, '#1a100c');
    k.wet(k.area(x, y, r * .5), 7, '#fff', .9, [1.4, 2.8], 1);
  }
  // Wedge of soursop: spiky green skin on the outside, white stringy flesh, seeds taken out.
  function soursopB(k, x, y, rot, s) {
    const m = place(x, y, rot, s), n = 15, rim = (r, i, t = n) => { const a = Math.PI * (.04 + .92 * i / t); return [-Math.cos(a) * 52 * r, Math.sin(a) * 34 * r - 8]; };
    let d = ''; for (let i = 0; i < n; i++) { const a = m(rim(.95, i + .1)), b = m(rim(1.2, i + .62)), c = m(rim(.95, i + .95)); d += `M${xy(a)}L${xy(b)}L${xy(c)}z`; }
    k.add(`<path d="${d}" fill="#2f5a1c" stroke="#2f5a1c" stroke-width="1.400" stroke-linejoin="round"/>`);
    k.piece(shape([...Array.from({ length: 11 }, (_, i) => m(rim(1.04, i, 10))), m([30, -13]), m([0, -14]), m([-30, -13])]), { fill: k.lin('#a5c95a #5f9632:.5 #2f6420'), h: 1.3 * s, w: 3 * s, lo: .25, hi: .4 });
    k.piece(shape([...Array.from({ length: 11 }, (_, i) => m(rim(.84, i, 10))), m([28, -11]), m([0, -12]), m([-28, -11])]), { fill: k.rad('#ffffff #fbf8ea:.6 #dfe3bd', .45, .3, .7), h: 0, w: 3 * s, lo: .1, hi: .8, loC: '#5f7a2c', inner: () => {
      let a = '', b = ''; for (let i = 1; i < 12; i++) { const q = rim(.8, i, 12); a += line([[q[0] * .2, -7], [q[0] * .62 + 2, q[1] * .5], q].map(m)); b += line([[q[0] * .25 + 2, -6], [q[0] * .7 + 3, q[1] * .6]].map(m)); }
      k.stroke(a, '#cdc9a0', f(1.2 * s), .8); k.stroke(b, '#fff', f(2 * s), .9); k.fill([[-22, 3], [-6, 9], [12, 8], [25, 1]].map(p => k.blob(...m(p), 3.6 * s, 2.4 * s, { rot: rot + p[0] })).join(''), '#c9c59a', .75);
    } });
  }

  // For what people buy ready and have no photo of: a bottle and a wrapped packet.
  function boughtReady(k) {
    plate(k);
    const b = place(74, 97, 14, 1.02), at = list => list.map(b), pack = place(131, 104, 10, 1.05), on = list => list.map(pack);
    k.piece(shape(at([[-7, -62], [7, -62], [8, -38], [20, -20], [21, 10], [20, 50], [12, 57], [-12, 57], [-20, 50], [-21, 10], [-20, -20], [-8, -38]])), { fill: k.lin('#8a4a1c #5b2b0d:.55 #3a1906', 0, 0, 1, 0), h: 3.4, w: 8, lo: .35, hi: .35, inner: () => {
      k.fill(line(at([[-24, -8], [24, -8], [24, 30], [-24, 30]])) + 'Z', '#f4ead0'); k.fill(line(at([[-24, 1], [24, 1], [24, 15], [-24, 15]])) + 'Z', '#c98a1b');
      k.stroke(line(at([[-14, -14], [-14, 46]])), '#fff', 3.4, .3);
    } });
    k.piece(corners(at([[-9, -68], [9, -68], [9, -56], [-9, -56]]), 2.4), { fill: k.lin('#f1c04a #c98a1b'), h: 2, w: 3, lo: .25, hi: .5 });
    const teeth = (y, d) => Array.from({ length: 9 }, (_, i) => [-26 + i * 6.5, y + (i % 2 ? d : 0)]);
    k.piece(line(on([...teeth(-36, -4), ...teeth(36, 4).reverse()])) + 'Z', { fill: k.lin('#3f8f63 #2c6c48:.6 #1f5136'), h: 3, w: 7, lo: .3, hi: .45, inner: () => {
      k.stroke(line(on([[-28, -28], [28, -28]])) + line(on([[-28, 28], [28, 28]])), '#173f29', 1.4, .5);
      k.fill(oval(...pack([0, 0]), 17), '#f4ead0'); k.fill(oval(...pack([0, 0]), 10), '#e0972f'); k.stroke(line(on([[-19, -24], [-19, 24]])), '#fff', 3, .25);
    } });
  }

  const DISHES = {
    ready: boughtReady,
    kontomire_agushi(k) {
      const r = asanka(k);
      k.within(oval(X, Y, r), () => {
        k.fill(oval(X, Y, r), k.rad('#2c5519 #1d3f10:.6 #0f2408', .4, .35, .75)); const all = k.area(X, Y, r);
        k.oil(k.area(X, Y, r, r, 0, p => Math.hypot(p[0] - X, p[1] - Y) > r * .8), 26, [2, 5], '#d9600f', '#ff9d3a', .85);
        kontomire(k, k.area(X, Y, r - 4), 92);
        k.lumps({ at: k.area(86, 104, 56, 54), n: 20, layers: 2, size: [4, 7.4], flat: .8, colors: ['#e9d58e', '#f5e7ac'], top: '#fff8d8', shade: '#0b1a05', so: .55, gloss: .6 });
        bits(k, all, 14, ['#cf3315', '#ff8a5a'], [2.2, 3.4]); k.oil(k.area(X, Y, r - 6), 20, [1, 2.6], '#ff8f22', '#ffd27a', .9); lipShade(k, X, Y, r);
      });
      plantain(k, 135, 58, 36, 1.1); plantain(k, 151, 90, 52, 1.1); plantain(k, 146, 126, 74, 1.02);
      fishTail(k, 78, 72, -26, .98); eggHalf(k, 70, 124, -30, 1.2); eggHalf(k, 107, 142, 20, 1.14);
    },
    grilled_tilapia(k) {
      board(k); leaf(k, { rot: -38, l: 84, w: 58, ribs: 13 });
      const at = k.area(58, 142, 30, 24, 30); lettuce(k, 58, 146, 28, 200);
      k.heap({ at, n: 60, layers: 4, len: [7, 13], w: 1.8, bend: .35, colors: ['#dcebb0', '#f6f8e2', '#b9d987', '#fffef4'], shade: '#6d8f42', so: 0 });
      k.put(cucumber(k), 44, 134, 0, .92); k.put(cucumber(k), 57, 144, 20, .92); k.put(tomatoSlice(k), 73, 153, 10, .86); k.put(tomatoSlice(k), 55, 161, 40, .8);
      banku(k, 143, 140, 27); 
      fish(k, 96, 80, -14, 1.02);
      onionRing(k, 92, 74, 8, 10); onionRing(k, 107, 82, 7, 50); onionRing(k, 124, 70, 6.5, -20);
      bits(k, k.area(100, 78, 34, 12, -14), 9, ['#4f9a2c', '#a4dc6a'], [1.6, 2.6]); bits(k, k.area(100, 78, 34, 12, -14), 8, ['#d92c14', '#ff8058'], [1.6, 2.6]);
      const b = bowl(k, { x: 103, y: 160, r: 19, wall: .1, rim: '#6d5348 #3a2a23 #1d130f', inside: '#1a100c #4a3529', edge: '#1a100c', h: 2, glaze: .5 });
      k.fill(oval(103, 160, b), k.rad('#e2542a #a9270f:.6 #6d1407')); k.lumps({ at: k.area(103, 160, b - 3), n: 16, layers: 2, size: [1.6, 3], colors: ['#d43c1a', '#6fa838'], top: ['#ff8a5a', '#b9e07a'], gloss: .8 });
    },
    waakye_bowl(k) {
      plate(k, { band: ['#2f6f4f', 4, 2] }); leaf(k, { x: 98, y: 104, rot: 158, l: 80, w: 58, ribs: 10 }); leaf(k, { x: 106, y: 92, rot: 24, l: 78, w: 50, ribs: 10, fill: '#a4c765 #5f9a3e:.5 #35682a' });
      base(k, k.blob(86, 100, 47, 43, { n: 14, j: .05 }), '#64301f'); rice(k, k.area(86, 100, 50, 46), 280, true);
      const b = bean(k, k.rad('#a5543c #6b2a1c:.55 #3f140c')); const at = k.area(86, 100, 46, 42); for (let i = 0; i < 20; i++) { const p = at(); k.put(b, p[0], p[1], k.r(-80, 80), 1.05); }
      lettuce(k, 144, 128, 25, 30); k.heap({ at: k.area(140, 126, 20, 17), n: 36, layers: 3, len: [6, 11], w: 1.7, bend: .35, colors: ['#dcebb0', '#fbfbe8', '#f0943a'], shade: '#7c9a4a', so: 0 });
      k.put(cucumber(k), 150, 142, 0, .85); k.put(tomatoSlice(k), 133, 146, 0, .82);
      k.piece(k.blob(66, 128, 19, 13, { j: .14 }), { fill: k.rad('#d9552a #9c2a10:.6 #5f1406'), h: .7, w: 3 }); k.lumps({ at: k.area(66, 128, 15, 9), n: 14, layers: 2, size: [1.8, 3.4], colors: ['#c43a18', '#a52b10'], top: '#ee7a44', gloss: .7 });
      chicken(k, 128, 72, -28, .92); eggHalf(k, 74, 66, -25, 1.1); eggHalf(k, 101, 128, 15, 1.02);
    },
    garden_egg_stew(k) {
      plate(k, { rim: '#5fb0ab #2f8583:.5 #1b5e60', floor: '#e2ece7 #f3f7f3 #ffffff', edge: '#174f50', line: ['#d9efe9', 88, .9], glaze: .6 });
      yam(k, 64, 57, -28, 1.12, 0); yam(k, 108, 44, 10, 1.12, 1); yam(k, 86, 76, 6, 1.06, 2);
      base(k, k.blob(86, 124, 52, 35, { n: 15, j: .05, rot: 8 }), k.rad('#f6b04a #df7f24:.6 #a84a0e'), '#b8560f');
      const at = k.area(86, 124, 53, 36, 8);
      k.lumps({ at, n: 56, layers: 4, size: [4, 9], flat: .7, colors: ['#e08c30', '#e89a3c', '#dd8230', '#efa848'], top: ['#eda44a', '#f4b75c', '#ea9a4a', '#fad08a'], shade: '#8a3c0a', so: .22, to: .6, n2: 9, j: .34, gloss: .45 });
      const d = dots(many(46, at)); k.stroke(d, '#fff3cc', 1.4, .9); k.stroke(d, '#c98a3a', .5);
      bits(k, at, 12, ['#d02c14', '#ff7350'], [2, 3.4]); bits(k, at, 6, ['#4c8a2a', '#9ccc5a']); k.oil(at, 14, [1, 2.6], '#ff8a1e', '#ffc566', .9);
      gardenEgg(k, 44, 112, 40, .92);
      fillet(k, 132, 104, 64, 1.24); onionRing(k, 129, 96, 7.5, 20); onionRing(k, 138, 109, 6.5, 60);
    },
    chicken_light_soup(k) {
      plate(k, { band: ['#c2502c', 3, 3], line: ['#c2502c', 80, .8] });
      plantain(k, 144, 142, -38, 1); plantain(k, 162, 114, -62, .95); plantain(k, 118, 164, -14, .95);
      const r = bowl(k, { x: 86, y: 84, r: 68, wall: .12, rim: '#d98a5c #a9572f:.5 #6b2f16', inside: '#6b2f16 #a9572f:.6 #cf8054', edge: '#5a2611' });
      k.within(oval(86, 84, r), () => {
        k.fill(oval(86, 84, r), k.rad('#f78a3a #e2601d:.5 #a83409', .4, .36, .7));
        const at = k.area(86, 84, r - 3); k.oil(at, 34, [1.2, 4.6], '#ff9c3a', '#ffd085', .7); k.lumps({ at, n: 22, layers: 1, size: [1, 2.2], colors: ['#c02f10'], top: '#ff8a4c', so: .15 });
        chicken(k, 82, 70, 24, 1.04, 0, true); chicken(k, 100, 109, -14, .9, 1, true);
        k.fill(oval(86, 84, r), k.rad('#ef7a2c/0 #e2601d/0:.72 #a83409/.55', .5, .5, .5));
        gardenEgg(k, 52, 104, 60, .82);
        k.put(okra(k), 118, 70, 10, 1.1); k.put(okra(k), 70, 124, 40, 1.05); k.put(okra(k), 131, 88, 0, .95); k.put(okra(k), 62, 52, 0, 1);
        bits(k, k.area(86, 84, r - 10), 12, ['#3d7a24', '#8cc455'], [1.2, 2.2]); k.wet(k.area(86, 84, r - 8), 9, '#fff', .75, [3, 7], 1.2);
      });
      k.stroke(arc(86, 84, r - .4, 0, 359), '#7a2607', 1, .5);
    },
    egg_tomato_scramble(k) {
      plate(k, { rim: '#fbf3df #f1e4c4:.5 #d6c296', floor: '#efe4ca #faf4e4 #fffdf6', edge: '#b9a273', speck: '#a5813f' });
      base(k, k.blob(107, 114, 53, 41, { n: 15, j: .05, rot: -12 }), k.rad('#f8c23c #e9a521:.7 #c47d0e'));
      const at = k.area(107, 114, 58, 45, -12);
      eggFolds(k, at, 48, [7, 15]);
      bits(k, at, 20, ['#d9341a', '#ff8a62'], [3.6, 5.6]); bits(k, at, 14, ['#3f8a2c', '#a4dc74'], [2.8, 4.4]); k.heap({ at, n: 12, layers: 1, len: [7, 11], w: 1.8, bend: .5, colors: ['#f8e8f0'], shade: '#b06a50', so: 0 }); pepperDust(k, at, 26);
      const r = bowl(k, { x: 60, y: 57, r: 44, wall: .12, rim: '#6fa7a0 #3f7d78:.5 #265653', inside: '#d3ddd6 #f7f9f4', edge: '#1f4a48' }); oats(k, 60, 57, r);
      k.wet(k.area(56, 52, 20), 4, '#fff', .8, [4, 7], 1.4);
    },
    okro_fish_stew(k) {
      const r = asanka(k);
      k.within(oval(X, Y, r), () => {
        k.fill(oval(X, Y, r), k.rad('#b98a24 #8a6416:.55 #4a2c08', .4, .35, .75));
        const at = k.area(X, Y, r - 2);
        k.oil(k.area(X, Y, r, r, 0, p => Math.hypot(p[0] - X, p[1] - Y) > r * .82), 24, [2, 5], '#e0620f', '#ffa23e', .9);
        k.heap({ at, n: 130, layers: 4, len: [4, 9], w: [7.4, 6, 5, 4.4], bend: .4, colors: ['#6f8a24', '#86a332', '#9db944', '#7a982b'], shade: '#433a0a', shine: '#eaf0a0', so: .5, cut: 1 });
        bits(k, at, 16, ['#cf2f14', '#ff8a5a'], [2.4, 4]); k.oil(at, 18, [1, 3], '#f0801a', '#ffc566', .85);
        for (const p of many(56, k.area(88, 100, 66, 66))) k.put(okra(k), p[0], p[1], k.r(-36, 36), k.r(.95, 1.3));
        k.wet(at, 14, '#fff', .7, [4, 9], 1.1); lipShade(k, X, Y, r);
      });
      banku(k, 137, 124, 33); fishTail(k, 84, 74, -28, 1.08);
      for (const [x, y, q] of [[108, 98, 1.15], [70, 98, 1.2], [98, 84, 1]]) k.put(okra(k), x, y, q * 20, q);
      pepper(k, 74, 138, -24, 1, '#ff8a4c #dc2f12:.5 #8f1505');
    },
    chicken_cabbage_stew(k) {
      plate(k, { band: ['#24406b', 2.4, 3], line: ['#24406b', 81, .8] });
      base(k, k.blob(66, 92, 42, 48, { n: 14, j: .05, rot: 10 }), k.rad('#fbf6ea #ece1cb:.7 #cdbd9f')); rice(k, k.area(66, 92, 45, 51, 10), 440);
      base(k, k.blob(120, 126, 48, 36, { n: 15, j: .06, rot: -24 }), k.rad('#f6a54a #e27f2b:.6 #a8480f'));
      const at = k.area(120, 126, 46, 34, -24);
      k.heap({ at: k.area(119, 126, 43, 31, -24), n: 130, layers: 6, len: [7, 14], w: [5.4, 5, 4.4, 4, 3.6, 3.2], bend: .26, colors: ['#eeb055', '#e9c56a', '#dcd57f', '#f3d88c', '#f7eab2', '#d6dc84'], shade: '#bf7228', shine: '#fffef0', so: .6, lift: .55, cut: 1 });
      k.fill(oval(120, 126, 44, 32), k.rad('#ff9a3c/0:.3 #e8761a/.22', .5, .5, .5));
      bits(k, at, 14, ['#d6341a', '#ff8a62'], [3, 4.6]); bits(k, at, 9, ['#3f8a2c', '#a4dc74'], [2.4, 3.8]); k.heap({ at, n: 10, layers: 1, len: [7, 10], w: 2.4, colors: ['#f08a24'], shade: '#a8480f', shine: '#ffd08a', so: .6 }); k.wet(at, 8);
      chicken(k, 124, 74, -34, 1.2); chicken(k, 88, 56, -8, .9, 1);
    },
    wagashi_kontomire(k) {
      plate(k, { band: ['#1d5fa8', 4.6], edge: '#17457a', rim: '#ffffff #f4f5f6 #d5d9de', floor: '#e6e9ec #f6f8f9 #ffffff' });
      yam(k, 60, 56, -30, 1.14, 1); yam(k, 102, 40, 4, 1.1, 0); yam(k, 46, 96, -80, 1.06, 0);
      base(k, k.blob(113, 116, 60, 50, { n: 15, j: .06, rot: -10 }), k.rad('#2f5a1a #1f4212:.7 #10260a'), '#d9721c');
      const at = k.area(113, 116, 55, 45, -10); k.oil(k.area(113, 116, 60, 50, -10, seg(113, 116, 53, 43)), 34, [2, 4], '#e8701a', '#ffb347', .95); kontomire(k, at, 84);
      bits(k, at, 12, ['#d3381a', '#ff8a5a'], [2.4, 3.8]); k.oil(at, 16, [1, 2.6], '#ff9a2e', '#ffd27a', .9);
      wagashi(k, 94, 94, -14, 1.12, 11, 13); wagashi(k, 136, 92, 18, 1.12, 11, 12); wagashi(k, 116, 122, 8, 1.15, 11.5, 13); wagashi(k, 80, 128, 24, 1.05, 11, 12); wagashi(k, 152, 126, -22, 1.02, 11, 12);
    },
    egg_kontomire(k) {
      plate(k, { rim: '#f0b04c #d98a26:.5 #a8600f', floor: '#f3e6c9 #fcf5e4 #fffdf7', edge: '#8a4c0a', glaze: .7, speck: '#7a4208' });
      yam(k, 138, 54, 36, 1.12, 0); yam(k, 157, 96, 74, 1.08, 1); yam(k, 98, 40, 0, 1.08, 2);
      base(k, k.blob(88, 114, 62, 52, { n: 15, j: .06, rot: 10 }), k.rad('#3f6f22 #2a5216:.7 #16300b'), '#e08322');
      const at = k.area(88, 114, 56, 46, 10); k.oil(k.area(88, 114, 61, 51, 10, seg(88, 114, 55, 45)), 30, [2, 4], '#e8701a', '#ffb347', .95); kontomire(k, at, 74, true);
      eggFolds(k, k.area(88, 114, 50, 40, 10), 22, [6, 11.5], '#1d2c06');
      kontomire(k, k.area(88, 114, 50, 38, 10), 16, true, true);
      bits(k, at, 14, ['#d3381a', '#ff8a5a'], [2.8, 4.4]); k.oil(at, 14, [1, 2.6], '#ff9a2e', '#ffd27a', .9);
    },
    red_red(k) {
      plate(k, { band: ['#c8321f', 4.4], edge: '#8f1f10', rim: '#ffffff #f7f4ef #dcd5ca' });
      base(k, k.blob(86, 110, 55, 52, { n: 15, j: .05 }), k.rad('#ea6a1c #bf3c0b:.6 #7a1d04'), '#f0801f');
      const at = k.area(86, 110, 54, 51); k.oil(k.area(86, 110, 57, 54), 30, [1.6, 5], '#f58220', '#ffbe55', .9);
      const b = [bean(k, k.rad('#ffcf8a #e58f3c:.5 #ad5312'), 1), bean(k, k.rad('#f9b870 #d6772a:.5 #96400c'), 1), bean(k, k.rad('#ffd9a0 #eba04e:.5 #b8601a'))];
      for (let i = 0; i < 112; i++) { const p = at(); k.put(b[i % 3], p[0], p[1], k.r(-80, 80)); if (i === 50 || i === 90) k.oil(at, 10, [1.4, 3.6], '#e8590f', '#ff9a3c', .8); }
      bits(k, at, 12, ['#cf2a12', '#ff7048'], [2.4, 4]); k.wet(at, 12);
      plantain(k, 122, 42, 14, 1.02); plantain(k, 150, 72, 52, 1.08); plantain(k, 152, 112, 84, 1.04); // boiled, as the meal's own advice says
      eggHalf(k, 64, 74, -30, 1.24);
      k.put(cucumber(k), 131, 160, 0, 1); k.put(cucumber(k), 113, 167, 10, 1); k.put(cucumber(k), 94, 169, -10, 1);
    },
    groundnut_soup(k) {
      const r = bowl(k, { rim: '#3f6f9c #264d76:.5 #142f4e', inside: '#17324f #3c6690:.7 #6f97bb', edge: '#10263e', wall: .12 });
      k.within(oval(X, Y, r), () => {
        k.fill(oval(X, Y, r), k.rad('#e2a05a #c67a34:.5 #8a4a16', .4, .36, .72));
        const at = k.area(X, Y, r - 3); k.stroke(dots(many(120, at)), '#a8602a', 1.4, .35); k.stroke(dots(many(90, at)), '#f3c896', 1.2, .5);
        k.oil(at, 40, [1, 5.4], '#e2701f', '#f5a258', .55); k.oil(k.area(X, Y, r - 2, r - 2, 0, p => Math.hypot(p[0] - X, p[1] - Y) > r * .78), 38, [1.2, 4.4], '#e8681a', '#ffb060', .7); lipShade(k, X, Y, r); k.wet(k.area(X, Y, r - 12), 12, '#fff', .55, [4, 9], 1.2);
      });
      const ball = (x, y, q) => { k.piece(k.blob(x, y, q, q * .96, { n: 10, j: .03 }), { fill: k.rad('#fff #f7f1e4:.5 #d2c3a4', .36, .3, .8), h: 1.6, w: 7, lo: .12, hi: .4 }); rice(k, k.area(x, y, q - 3), 170); k.fill(oval(x, y, q), k.rad('#fff/.3 #fff/0:.45 #6b4a1c/.42', .36, .3, .72)); };
      ball(122, 82, 31); ball(84, 122, 30);
      eggHalf(k, 70, 70, -28, 1.12); eggHalf(k, 134, 130, 24, 1.12); gardenEgg(k, 98, 48, 20, .8); gardenEgg(k, 108, 156, 160, .76);
      k.put(okra(k), 46, 96, 10, 1.15); k.put(okra(k), 158, 104, 0, 1.1); k.put(okra(k), 52, 144, 30, 1);
    },
    hausa_koko_egg(k) {
      basket(k); const r = calabash(k, { x: 82, y: 80, r: 62 }); koko(k, 82, 80, r);
      eggWhole(k, 149, 96, 70, 1.12); eggHalf(k, 134, 132, 20, 1.18); eggHalf(k, 158, 128, 75, 1.1);
      groundnuts(k, k.area(84, 160, 30, 13, 6), 30, 1.1);
    },
    koko_koose(k) {
      plate(k, { rim: '#4c86c6 #2a62a4:.5 #17406f', floor: '#dfe6ee #f2f5f8 #ffffff', edge: '#123257', line: ['#fff', 89, 1.4], glaze: .7 });
      const r = bowl(k, { x: 78, y: 78, r: 58, wall: .12, rim: '#fff #f3f0ea #cfc8bb', band: '#2a62a4', inside: '#c9c2b4 #f4f1ea #fff', edge: '#17406f' }); koko(k, 78, 78, r);
      koose(k, 148, 88, 19); koose(k, 133, 122, 21); koose(k, 92, 154, 19); koose(k, 158, 122, 17); koose(k, 121, 153, 20);
    },
    oats_banana(k) {
      const r = bowl(k, { rim: '#f4a78e #e07f63:.5 #a94e36', inside: '#c9674c #f0a48b', edge: '#8f3e29', wall: .12 }); oats(k, X, Y, r, 1);
      [[41, 118, 14], [42, 93, 15], [53, 70, 15.5], [73, 53, 16], [97, 45, 16], [122, 49, 15.5], [143, 63, 15]].forEach(([x, y, q], i) => banana(k, x, y, q, i * 31));
      k.piece(k.blob(112, 113, 35, 29, { n: 12, j: .035, rot: -20 }), { fill: k.rad('#e0aa62 #bf803b:.6 #935722'), h: .9, w: 7, lo: .25, hi: .4, inner: () => {
        const p = Array.from({ length: 24 }, (_, i) => { const t = i / 23, a = t * TAU * 1.75 + .6; return [110 + Math.cos(a) * (3 + t * 25), 111 + Math.sin(a) * (3 + t * 20)]; }), c = k.def(line(p));
        k.add(`<g fill="none" stroke-linecap="round"><use href="#${c}" x="1.300" y="2.200" stroke="#6b3a0e" stroke-width="5" opacity=".4"/><use href="#${c}" stroke="#d29a52" stroke-width="5"/><use href="#${c}" x="-.7" y="-.9" stroke="#f4d09a" stroke-width="1.800" opacity=".9"/></g>`); } });
      groundnuts(k, k.area(88, 148, 28, 12, 12), 9, 1.1, false); groundnuts(k, k.area(118, 108, 16, 12), 5, 1.1, false);
      k.stroke(many(16, k.area(100, 104, 60)).map(p => `M${xy(p)}l${f(k.r(-2, 2))} ${f(k.r(-2, 2))}`).join(''), '#a8692c', 1.3, .7);
    },
    bread_egg_avocado(k) {
      board(k); toast(k, 68, 70, -12, 1.13); toast(k, 126, 125, -7, 1.13);
    },
    egg_avocado_salad(k) {
      const r = bowl(k, { rim: '#fff #f0ede6 #cdc6b9', wall: .11 }); k.fill(oval(X, Y, r), '#4f7a28');
      k.within(oval(X, Y, r + 2), () => { for (const [x, y, q, a] of [[52, 60, 34, 30], [142, 56, 34, 140], [150, 134, 34, 220], [58, 144, 34, -40], [100, 98, 36, 90], [100, 160, 30, 100], [32, 100, 28, 0], [100, 36, 28, 100]]) lettuce(k, x, y, q, a); });
      for (const [x, y, a] of [[43, 88, 0], [51, 105, 20], [62, 119, 40]]) k.put(cucumber(k), x, y, a, 1.15);
      for (let i = 0; i < 5; i++) avocadoSlice(k, 124 + i * 7.6, 57 + i * 9.4, 62 + i * 5, 1.08);
      tomatoWedge(k, 74, 148, 200, 1.2); tomatoWedge(k, 104, 160, 170, 1.15); tomatoWedge(k, 134, 148, 150, 1.2); tomatoWedge(k, 92, 40, 10, 1.1);
      eggHalf(k, 72, 66, -40, 1.24); eggHalf(k, 106, 78, 20, 1.24); eggHalf(k, 92, 112, -10, 1.28); eggHalf(k, 128, 118, 40, 1.2);
      onionRing(k, 62, 92, 9, 10); onionRing(k, 112, 140, 9, 30); onionRing(k, 118, 54, 7, 50);
      pepperDust(k, k.area(X, Y, 60), 34);
    },
    mackerel_avocado_salad(k) {
      plate(k, { rim: '#69757c #434e55:.5 #2a3338', floor: '#2f393f #46525a #5a6770', edge: '#8a979e', glaze: .45, speck: '#c9d3d8' });
      for (const [x, y, q, a] of [[60, 62, 28, 30], [138, 128, 30, 200], [70, 136, 28, -40], [134, 64, 26, 120], [100, 100, 34, 90]]) lettuce(k, x, y, q, a, '#c9e27c #7fb23f:.5 #437f24');
      for (const [x, y, a] of [[52, 92, 0], [57, 109, 20], [67, 124, 40], [82, 136, 0]]) k.put(cucumber(k), x, y, a, 1.02);
      for (let i = 0; i < 5; i++) avocadoSlice(k, 118 + i * 7, 128 - i * 9, 128 - i * 9, 1);
      tomatoWedge(k, 106, 152, 170, 1.1); tomatoWedge(k, 134, 146, 140, 1.05); tomatoWedge(k, 58, 66, -30, 1.1); tomatoWedge(k, 140, 56, 40, 1.05);
      fish(k, 100, 90, -24, 1, 'mackerel');
      onionRing(k, 104, 112, 9, 10); onionRing(k, 88, 118, 7, 50); onionRing(k, 122, 104, 7, 20); pepperDust(k, k.area(X, Y, 52), 26); 
      lime(k, 82, 50, 20, .9);
    },
    wagashi_salad(k) {
      plate(k, { rim: '#fbd35c #efb423:.5 #bf820c', floor: '#fff6dc #fffbf0 #ffffff', edge: '#94620a', glaze: .8 });
      lettuce(k, 128, 128, 34, 20); lettuce(k, 72, 142, 26, 100);
      for (const [x, y, a] of [[60, 136, 0], [76, 148, 20], [94, 154, 0], [112, 154, 30]]) k.put(cucumber(k), x, y, a, 1.12);
      for (const [x, y, a] of [[150, 104, 0], [150, 125, 30], [136, 143, 60]]) k.put(tomatoSlice(k), x, y, a, 1.16);
      wagashi(k, 66, 66, -24, 1.2, 17, 25, 4); wagashi(k, 120, 56, -10, 1.2, 17, 25, 4); wagashi(k, 90, 104, -16, 1.24, 17, 26, 4);
      onionRing(k, 124, 116, 9, 10); onionRing(k, 115, 126, 7, 50); pepperDust(k, k.area(96, 86, 44, 32), 26);
    },
    fruit_cup(k) {
      ground(k); const c = (q, a) => k.add(`<circle cx="${X}" cy="${Y}" r="${q}" ${a}/>`);
      c(R, `fill="${k.lin('#f4fbfd #c9e2ea:.5 #9cc2cf')}" stroke="#86aebc" stroke-width=".9"`); c(R - 3, `fill="none" stroke="${k.lin('#fff #fff/.2:.5 #6f9dad/.6')}" stroke-width="2.6"`); c(R - 7, `fill="${k.lin('#a3c8d4 #d8ecf1:.6 #fff')}"`); c(R - 11, 'fill="#d9791a"');
      k.within(oval(X, Y, R - 11), () => {
        const p = [-18, 14].map(a => k.keep(() => pawpawCube(k, 0, 0, a, 1.42))), q = [-28, 24].map(a => k.keep(() => pineapple(k, 0, 0, a, 1.42))), o = [-24, 20].map(a => k.keep(() => orangeSegment(k, 0, 0, a, 1.42)));
        const set = [p, q, o];
        for (const [x, y, c] of [[100, 32, 0], [133, 40, 1], [156, 62, 0], [167, 92, 1], [162, 124, 0], [143, 150, 1], [112, 163, 0], [80, 160, 1], [53, 145, 0], [37, 118, 1], [33, 88, 0], [44, 58, 1], [69, 38, 1], [116, 58, 0], [70, 66, 0], [58, 92, 1], [142, 90, 0], [136, 116, 1], [72, 122, 0], [102, 134, 1], [92, 84, 1], [118, 96, 0], [92, 108, 0], [84, 48, 2], [140, 70, 2], [54, 112, 2], [124, 140, 2], [108, 74, 2], [78, 96, 2], [112, 114, 1]]) k.put(set[c][k.rand() < .5 ? 0 : 1], x, y, k.r(-16, 16));
      });
      mint(k, 104, 84, -20, 1.1); k.stroke(arc(X, Y, R - 4, 200, 240), '#fff', 3.4, .95); k.stroke(arc(X, Y, R - 4, 246, 254), '#fff', 3, .8); k.stroke(arc(X, Y, R - 5, 30, 58), '#fff', 2.4, .7);
    },
    pawpaw_groundnuts(k) {
      plate(k, { rim: '#e6f1dc #c5ddb4:.5 #94b67e', floor: '#e9f2e0 #f8fbf4 #ffffff', edge: '#7a9c66', speck: '#6f9156' });
      pawpaw(k, 88, 74, -28, 1.2); pawpawSlice(k, 122, 124, -34, 1.2); pawpawSlice(k, 138, 141, -38, 1.12);
      groundnuts(k, k.area(60, 142, 28, 17, 30), 32, 1.2);
      lime(k, 161, 84, 60, .95);
    },
    plantain_groundnuts(k) {
      const p = corners([[12, 30], [150, 8], [192, 158], [48, 190]].map((q, i) => q), 3), i = k.def(p); k.shadow(i, 1.6);
      k.piece(p, { fill: k.lin('#e8cfa4 #d2b07c:.5 #b48d58'), h: 0, w: 3, hi: .6, lo: .2, edge: '#a57f4b', inner: () => {
        k.fill('M81 19L171 6L195 90L101 109Z', '#fff', .1); k.fill('M101 109L195 90L195 160L120 176Z', '#5a3510', .12); k.fill('M10 28L81 19L101 109L30 126Z', '#5a3510', .05);
        k.stroke('M81 18Q92 66 101 109T121 178M28 126Q66 116 101 109T186 92', '#8a6231', 1.1, .4); k.stroke('M82.500 18Q93.500 66 102.500 109T122.500 178M28 127.500Q66 117.500 101 110.500T186 93.500', '#fff', .9, .55);
        k.stroke('M22 60l14 9l-5 13M160 22l-8 15l15 8M176 128l-16 4l3 15M60 176l5-14l-12-9', '#8a6231', .8, .3);
        let d = ''; const at = k.area(X, Y, 100); for (let n = 0; n < 50; n++) d += `M${xy(at())}l${f(k.r(-3, 3))} ${f(k.r(-2, 2))}`; k.stroke(d, '#8a6231', .7, .4);
      } });
      roastPlantain(k, 92, 76, -20, 1.12); roastPlantain(k, 106, 114, -20, 1.1);
      groundnuts(k, k.area(78, 154, 30, 14, -14), 32, 1.15); groundnuts(k, k.area(148, 146, 16, 8, -14), 5, 1.1);
    },
    corn_coconut(k) {
      board(k, { wood: '#b8794a #93562c:.5 #683716', grain: '#3f1d08' });
      husk(k, 84, 84, -38, 1); corn(k, 78, 80, -38, 1.02); corn(k, 104, 110, -38, 1);
      coconutHalf(k, 147, 60, 31); coconut(k, 48, 138, -48, 1.12); coconut(k, 84, 163, -160, 1.12);
    },
    yoghurt_banana(k) {
      const r = bowl(k, { rim: '#8fc7a8 #5b9f7f:.5 #33694f', inside: '#4c8a6b #a9d4bc', edge: '#2a5a43', wall: .12 });
      k.within(oval(X, Y, r), () => {
        k.fill(oval(X, Y, r), k.rad('#ffffff #fbfaf6:.6 #dfdcd2', .4, .36, .75)); const q = [];
        for (let i = 0; i < 60; i++) { const t = i / 59, a = t * TAU * 2.6 + 3; q.push([106 + Math.cos(a) * (9 + t * 82), 98 + Math.sin(a) * (8 + t * 82)]); }
        const s = k.def(line(q)); k.add(`<g fill="none" stroke-linecap="round"><use href="#${s}" x="2.4" y="3.2" stroke="#b9b3a2" stroke-width="7" opacity=".28"/><use href="#${s}" x="1.4" y="2" stroke="#a9a290" stroke-width="3" opacity=".3"/><use href="#${s}" stroke="#fff" stroke-width="8"/></g>`);
        lipShade(k, X, Y, r, 5);
      });
      [[45, 84, 15], [49, 109, 15.5], [63, 131, 16.5], [85, 146, 16.5], [111, 149, 16], [135, 139, 15.5]].forEach(([x, y, q], i) => banana(k, x, y, q, i * 37)); 
      banana(k, 98, 86, 17, 20); banana(k, 122, 92, 16, 70); banana(k, 108, 109, 16.5, 120); mint(k, 112, 74, -40, 1.25);
    },
    boiled_eggs(k) {
      plate(k, { rim: '#fde3da #f3bfae:.5 #cf8f7c', floor: '#f8e6df #fff6f2 #ffffff', edge: '#b37360' });
      for (let i = 0; i < 10; i++) { const a = -.1 + i * .345; k.put(cucumber(k), X + 1 + Math.cos(a) * 58, Y + Math.sin(a) * 56, i * 20, 1.4); }
      eggWhole(k, 128, 58, 30, 1.6); eggHalf(k, 72, 60, -36, 1.7); eggHalf(k, 116, 101, 10, 1.72); eggHalf(k, 67, 106, 60, 1.62);
      for (const [x, y] of [[74, 62], [118, 101], [68, 106]]) pepperDust(k, k.area(x, y, 16, 13), 12);
    },
    avocado_tomato(k) {
      plate(k, { rim: '#e0906a #c4643c:.5 #8a3d1e', floor: '#f1dccb #faeee4 #fffaf6', edge: '#6f2d12', glaze: .6, speck: '#5a2611' });
      for (const [x, y, a, s] of [[46, 124, 225, 1.4], [70, 148, 200, 1.5], [103, 158, 180, 1.5], [135, 146, 155, 1.5], [157, 118, 120, 1.45], [162, 86, 95, 1.3]]) tomatoWedge(k, x, y, a, s);
      avocadoHalf(k, 71, 78, -56, 1.28); avocadoHalf(k, 119, 87, -56, 1.28, false); lime(k, 151, 58, 40, 1.05); pepperDust(k, k.area(108, 104, 14, 14), 14);
    },
    wagashi_bites(k) {
      const r = bowl(k, { rim: '#c08a55 #8f5a2c:.5 #5c3414', inside: '#5c3414 #8f5a2c:.6 #c79461', edge: '#4a270d', wall: .1, glaze: .5 });
      for (let i = 0; i < 17; i++) { const a = 2.9 + i * TAU / 17; k.put(cucumber(k), X + Math.cos(a) * 64, Y + Math.sin(a) * 64, i * 20, 1.4); }
      for (const [x, y, a] of [[82, 60, -20], [116, 60, 14], [56, 86, 10], [146, 86, -10], [100, 80, 6], [58, 120, -14], [146, 118, 16], [84, 108, 24], [118, 106, -8], [84, 144, 12], [120, 142, -14], [102, 126, 8]]) wagashi(k, x, y, a, 1.26, 11, 11.5);
      stick(k, 100, 76, -34); stick(k, 146, 108, -72);
    },
    palm_nut_soup(k) {
      const r = asanka(k);
      soupA(k, X, Y, r, '#e07a24 #b04a0e:.5 #5f2004', ['#f58a1e', '#ffc85a'], at => {
        k.lumps({ at, n: 26, layers: 2, size: [1, 2.4], colors: ['#8a2c08', '#e0701f'], top: '#ffa44a', so: .2 }); k.oil(at, 34, [1.6, 6], '#f7941f', '#ffd766', .9);
        meatA(k, 62, 68, -20, 1.12, 'goat', 1); meatA(k, 50, 112, 50, 1, 'goat', 0); meatA(k, 148, 78, 40, .98, 'goat', 0); fishTail(k, 106, 58, 8, .78);
        gardenEgg(k, 76, 150, 24, 1);
      });
      ballA(k, 118, 124, 38, 'fufu', '#4a1804'); gardenEgg(k, 82, 92, -20, .94);
      for (const [x, y, a, s] of [[64, 92, 0, 1.25], [122, 80, 20, 1.2], [50, 140, 40, 1.15], [84, 38, 10, 1.1], [163, 104, 0, 1.2], [104, 166, 30, 1.15]]) k.put(okra(k), x, y, a, s);
    },
    goat_light_soup(k) {
      const r = bowl(k, { band: '#2f62ad', edge: '#17386b', wall: .12 });
      soupA(k, X, Y, r, '#ff9048 #ec5d20:.5 #b32f0a', ['#ffa040', '#ffdc92'], at => {
        k.lumps({ at, n: 24, layers: 1, size: [1, 2.2], colors: ['#c02f10'], top: '#ff8a4c', so: .15 });
        meatA(k, 128, 62, -16, 1.24, 'goat', 1); meatA(k, 150, 104, 60, 1.06, 'goat', 0); meatA(k, 118, 145, 12, 1.16, 'goat', 2); meatA(k, 76, 46, 8, 1, 'goat', 0);
      });
      ballA(k, 74, 106, 41, 'fufu', '#8a2206');
      for (const [x, y] of [[97, 63], [104, 74], [94, 78], [122, 98], [132, 104], [124, 111], [131, 90], [156, 74], [163, 82], [92, 157], [82, 160], [150, 138], [158, 130], [50, 58], [107, 34]]) k.put(berryA(k), x, y, x * 7, 1.22);
    },
    tz_ayoyo(k) {
      const r = calabash(k), green = shape([[112, 4], [120, 30], [106, 60], [96, 90], [108, 122], [90, 142], [102, 162], [84, 192], [40, 196], [-4, 150], [-4, 50], [40, 0]]);
      k.within(oval(X, Y, r), () => {
        k.fill(oval(X, Y, r), k.rad('#ee5a28 #c43512:.6 #7a1806', .6, .4, .6)); const red = k.area(146, 104, 36, 70);
        k.lumps({ at: red, n: 50, layers: 3, size: [3, 7], flat: .7, colors: ['#cf3d16', '#dc4c1f', '#c23410'], top: ['#ee6a36', '#f58050', '#e85a2a'], shade: '#5f1004', so: .35, to: .6, j: .3, gloss: .5 }); k.oil(red, 22, [1.2, 3.8], '#f58a26', '#ffc870', .85);
        k.piece(green, { fill: k.rad('#5a8a2c #35621a:.55 #17330a', .4, .4, .7), h: .7, w: 4, lo: .2, hi: .3 }); const at = k.area(60, 104, 44, 68, 0, p => p[0] < 96);
        k.heap({ at, n: 90, layers: 3, len: [2, 6], w: [4.6, 3.6, 2.6], bend: .4, colors: ['#24500f', '#3f7a20', '#5b9630'], shade: '#12300a', shine: '#b4dc74', so: .4, lift: .5, cut: 1 }); k.wet(at, 16, '#f4ffd8', .75, [6, 15], 1.6); k.stroke(line([[106, 122], [89, 142], [100, 161], [86, 182]]), '#d3ee8a', 1.4, .6); lipShade(k, X, Y, r);
      });
      ballA(k, 98, 78, 44, 'tz', '#2a1204');
      meatA(k, 143, 118, 20, .92, 'beef'); meatA(k, 122, 146, -30, .9, 'beef'); meatA(k, 158, 84, 70, .8, 'beef'); bits(k, k.area(140, 130, 24, 26), 7, ['#f8dfe8', '#fff'], [1.6, 2.6]);
    },
    gobe(k) {
      plate(k, { rim: '#a9cf7a #6fa348:.5 #3f6f26', floor: '#e9f0dc #f8fbf2 #ffffff', edge: '#305a1c', line: ['#f2f9df', 88, 1], glaze: .7 });
      base(k, k.blob(92, 102, 63, 58, { n: 15, j: .05 }), k.rad('#ea7a22 #c04c0e:.6 #7a2604'), '#f08a24');
      const at = k.area(92, 102, 61, 56); k.oil(k.area(92, 102, 64, 59), 34, [1.8, 5], '#f58a1e', '#ffc85a', .9);
      const b = [bean(k, k.rad('#ffd09a #d98f50:.5 #96501f'), 1), bean(k, k.rad('#f3b476 #c0743a:.5 #7d3c14'), 1), bean(k, k.rad('#ffdcae #e2a062:.5 #a2602a'))];
      for (let i = 0; i < 92; i++) { const p = at(); k.put(b[i % 3], p[0], p[1], k.r(-80, 80), 1.16); }
      bits(k, at, 12, ['#cf2a12', '#ff7048'], [2.4, 4]); k.oil(at, 12, [1.2, 3], '#f58a1e', '#ffc85a', .9);
      k.fill(k.blob(78, 122, 40, 27, { n: 14, j: .12, rot: 14 }), k.rad('#f6e2a8/.95 #efd590/.8:.6 #e6c678/0', .5, .5, .52)); gariA(k, k.area(78, 122, 37, 25, 14), 520, 1.05); gariA(k, k.area(82, 120, 48, 34, 14), 130, 1.05);
      for (let i = 0; i < 4; i++) avocadoSlice(k, 134 + i * 7, 74 + i * 14, 52 + i * 12, 1.2);
      eggHalf(k, 62, 72, -30, 1.34); eggHalf(k, 99, 60, 10, 1.3);
    },
    konkonte_groundnut(k) {
      const r = bowl(k, { rim: '#a8cdb8 #6fa287:.5 #3b6a52', inside: '#3b6a52 #7fae95:.6 #b5d6c4', edge: '#2c523e', wall: .12 });
      soupA(k, X, Y, r, '#efb877 #d6924f:.5 #9a5a22', ['#e8781f', '#ffb766'], at => { k.stroke(dots(many(90, at)), '#a8602a', 1.4, .35); k.stroke(dots(many(70, at)), '#ffe0b4', 1.2, .6);
        meatA(k, 62, 66, -24, 1.18, 'mutton', 1); meatA(k, 58, 126, 40, 1.1, 'mutton', 0); meatA(k, 108, 46, 10, 1.06, 'mutton', 2); meatA(k, 100, 154, -10, 1.04, 'mutton', 1);
      });
      ballA(k, 118, 102, 42, 'konkonte', '#6b3a10');
    },
    ebunuebunu(k) {
      plate(k, { rim: '#fffdf6 #f3ead6 #d8caa8', band: ['#d99a2b', 3.4, 3], line: ['#d99a2b', 81, .9], edge: '#a8843c' });
      cocoyamA(k, 151, 122, 60, 1.06); cocoyamA(k, 130, 150, 24, 1.1, 1); cocoyamA(k, 94, 163, -6, 1.02); 
      const r = bowl(k, { x: 84, y: 82, r: 69, wall: .11, rim: '#8a5a3c #5f3820:.5 #33190b', inside: '#33190b #5f3820:.6 #8a5a3c', edge: '#2a1408', glaze: .55 });
      soupA(k, 84, 82, r, '#7a9c36 #517322:.5 #2a4210', 0, at => { k.stroke(dots(many(80, at)), '#28430e', 1.6, .55); k.stroke(dots(many(70, at)), '#a9c85e', 1.3, .6); k.oil(at, 10, [1.4, 3.4], '#8fb044', '#d3e58a', .5);
        fishTail(k, 84, 46, -8, .8); snailA(k, 57, 82, 12, 1.02); snailA(k, 112, 86, -24, 1.04); snailA(k, 85, 117, 6, 1.1);
      });
    },
    gboma_stew(k) {
      plate(k, { rim: '#e79a72 #c96a40:.5 #8a3d1c', floor: '#f3dfd0 #fbf0e8 #fffaf6', edge: '#6f2d12', glaze: .65 });
      base(k, k.blob(88, 112, 65, 54, { n: 15, j: .05, rot: 10 }), k.rad('#3a6a20 #264d14:.7 #132e08'), '#dc7420');
      const at = k.area(88, 112, 60, 49, 10); k.oil(k.area(88, 112, 64, 53, 10, seg(88, 112, 56, 46)), 32, [2, 4], '#e8701a', '#ffb347', .95); kontomire(k, at, 76); bits(k, at, 12, ['#d3381a', '#ff8a5a'], [2.4, 3.8]); k.oil(at, 14, [1, 2.6], '#ff9a2e', '#ffd27a', .9);
      meatA(k, 58, 92, -20, .82, 'beef'); meatA(k, 102, 142, 30, .8, 'beef'); meatA(k, 60, 134, 60, .74, 'beef');
      ballA(k, 128, 68, 38, 'akple');
      for (const [x, y, a] of [[84, 112, 0], [120, 124, 80], [84, 76, 200], [38, 112, 120], [80, 150, 40]]) shrimpA(k, x, y, a, 1.02);
    },
    okro_seafood(k) {
      const r = bowl(k, { rim: '#5f8fd0 #2f5ea8:.5 #16366d', inside: '#16366d #3f6fb8:.6 #86aade', edge: '#102a57', wall: .12 });
      k.within(oval(X, Y, r), () => {
        k.fill(oval(X, Y, r), k.rad('#a5b83c #7d942a:.55 #4a5a12', .4, .35, .75)); const at = k.area(X, Y, r - 2);
        k.heap({ at, n: 110, layers: 4, len: [4, 9], w: [7.4, 6, 5, 4.4], bend: .4, colors: ['#7fa32c', '#93b53a', '#acca50', '#86a832'], shade: '#40500e', shine: '#f0f7b0', so: .5, cut: 1 }); bits(k, at, 14, ['#cf2f14', '#ff8a5a'], [2.4, 4]); k.oil(at, 24, [1.2, 3.8], '#f0801a', '#ffc566', .85);
        for (const p of many(30, k.area(X, 102, 74, 72))) k.put(okra(k), p[0], p[1], k.r(-36, 36), k.r(1, 1.35)); k.wet(at, 12, '#fff', .7, [4, 9], 1.2); lipShade(k, X, Y, r);
      });
      banku(k, 134, 130, 34); crabA(k, 82, 82, -16, 1.04);
      for (const [x, y, a] of [[62, 142, 20], [90, 152, 100], [150, 74, 210], [140, 46, 120]]) shrimpA(k, x, y, a, 1.16);
    },
    jollof_chicken(k) {
      plate(k, { band: ['#3d8a4a', 3, 3], line: ['#3d8a4a', 81, .9], edge: '#8fa890' });
      base(k, k.blob(76, 106, 52, 54, { n: 15, j: .05, rot: 10 }), k.rad('#ee7030 #cc4a14:.6 #8f2a08'));
      const at = k.area(76, 106, 54, 57, 10); k.heap({ at, n: 380, layers: 6, len: [2.8, 4.4], w: 2.6, colors: ['#d5501a', '#e26426', '#ee7a34', '#dc5a1e', '#f58e48', '#ea7230'], shade: '#8f2c08', shine: '#ffd0a0', so: .5 }); bits(k, at, 10, ['#f79a2c', '#ffd68a'], [2, 3]); bits(k, at, 7, ['#4c8f30', '#a9dc74'], [1.4, 2.2]);
      lettuce(k, 139, 128, 30, 30); lettuce(k, 118, 156, 24, 110);
      for (const [x, y, a] of [[153, 114, 0], [155, 132, 20], [145, 148, 40]]) k.put(cucumber(k), x, y, a, 1); k.heap({ at: k.area(122, 144, 17, 13), n: 26, layers: 3, len: [8, 13], w: 2.5, bend: .35, colors: ['#f08324', '#fb9d3c', '#ffb45c'], shade: '#a8480c', shine: '#ffe2b0', so: .7 });
      chicken(k, 122, 74, -30, 1.2); chicken(k, 80, 58, -6, .84, 1);
    },
    angwamo_sardine(k) {
      plate(k, { rim: '#57b3bd #2b8593:.5 #155761', floor: '#dcebec #f1f8f8 #ffffff', edge: '#114a53', line: ['#d8f1f2', 88, 1.2], glaze: .65 });
      base(k, k.blob(80, 104, 55, 57, { n: 15, j: .05 }), k.rad('#f8e2a8 #e6c678:.6 #b98f42'));
      const at = k.area(80, 104, 57, 59); k.heap({ at, n: 440, layers: 6, len: [2.8, 4.3], w: 2.5, colors: ['#eed28c', '#f5df9f', '#fbebb8', '#f1d892', '#fdf0c6', '#f8e4a6'], shade: '#c9a252', so: 0 });
      k.heap({ at, n: 26, layers: 2, len: [7, 12], w: 2.4, bend: .7, colors: ['#8f4a14', '#bf6f22'], shade: '#5a2c08', shine: '#ffcf80', so: .7 });
      capA(k, 146, 76, 9, 10); capA(k, 158, 94, 8, 40); k.put(cucumber(k), 152, 116, 0, 1.08); k.put(cucumber(k), 146, 134, 20, 1.08); k.put(tomatoSlice(k), 131, 148, 0, 1);  onionRing(k, 134, 132, 7, 20);
      tinFishA(k, 84, 66, -12, 1.12, 34); tinFishA(k, 92, 88, -12, 1.12, 34); tinFishA(k, 88, 110, -12, 1.12, 32);
      eggHalf(k, 124, 50, 20, 1.26); sauceA(k, 88, 150, 22);
    },
    kenkey_tuna(k) {
      plate(k, { rim: '#c9d6df #9db1bf:.5 #6d8494', floor: '#e6edf1 #f6f9fa #ffffff', edge: '#546a79', speck: '#40586a', glaze: .8 });
      kenkeyA(k, 71, 68, 32, 6); 
      for (const [x, y, a] of [[46, 128, 0], [58, 144, 20], [74, 156, 40]]) k.put(tomatoSlice(k), x, y, a, 1.12);
      for (const [x, y, a] of [[66, 126, 0], [81, 138, 20], [96, 152, 40]]) k.put(cucumber(k), x, y, a, 1.12); onionRing(k, 60, 130, 8, 10); onionRing(k, 76, 146, 9, 40); onionRing(k, 90, 142, 7, 70);
      tunaA(k, 130, 98, -52, 1.16); lemonA(k, 158, 60, 50, 1); sauceA(k, 133, 151, 23);
    },
    kenkey_anchovies(k) {
      board(k, { wood: '#e8bd80 #cf9a58:.55 #a06c30', grain: '#7a4a18' }); leaf(k, { x: 104, y: 122, rot: -14, l: 78, w: 54, ribs: 9 });
      kenkeyA(k, 72, 66, 31, -24);
      anchoviesA(k, [[104, 126, -20], [122, 140, 10], [96, 144, 30], [136, 124, -50], [110, 152, -10], [86, 134, 60], [144, 138, 70], [124, 112, -10], [102, 116, 20], [126, 156, 20], [116, 132, 40], [98, 156, -50], [108, 140, -5], [130, 132, 15], [116, 120, -45], [98, 136, 5], [122, 148, -25]], 1.24);
      const egg = k.keep(() => gardenEgg(k, 0, 0, 24, 1.1)); k.put(egg, 58, 121); k.put(egg, 66, 146, -46); eggHalf(k, 126, 46, -20, 1.24); eggHalf(k, 154, 66, 40, 1.2); sauceA(k, 160, 104, 21);
    },
    koobi_abom(k) {
      plate(k, { rim: '#f7d3c4 #e3a58c:.5 #b06a50', floor: '#f8e6df #fff6f2 #ffffff', edge: '#8f4f38', glaze: .7 });
      cocoyamA(k, 160, 110, 70, 1.02); cocoyamA(k, 146, 140, 40, 1.08, 1); cocoyamA(k, 112, 160, 6, 1.02);
      const r = asanka(k, { x: 80, y: 82, r: 71 });
      k.within(oval(80, 82, r), () => {
        k.fill(oval(80, 82, r), k.rad('#e58a24 #b85c10:.6 #6d2c04', .4, .35, .75)); const at = k.area(80, 82, r - 4);
        k.lumps({ at, n: 48, layers: 3, size: [5.6, 10.4], flat: .72, colors: ['#d9b04c', '#e6c263', '#c99a38'], top: ['#f3d98a', '#faeaa8', '#e8c668'], shade: '#6b3a08', so: .4, to: .65, n2: 9, j: .32, gloss: .4 }); kontomire(k, at, 17, true, true);
        k.oil(at, 30, [1.4, 4.4], '#f07a16', '#ffc04e', .9); bits(k, at, 10, ['#d02c14', '#ff7350'], [1.8, 3]); k.heap({ at, n: 9, layers: 1, len: [6, 9], w: 1.8, bend: .6, colors: ['#f8e4ee'], shade: '#8a3a4a', so: 0 }); lipShade(k, 80, 82, r);
      });
      koobiA(k, 82, 64, -20, .94); eggHalf(k, 62, 106, -24, 1.2); eggHalf(k, 97, 110, 16, 1.16);
    },
    aboboi(k) {
      plate(k, { band: ['#2b4a86', 4.4], line: ['#2b4a86', 80, .8], edge: '#1c3260', rim: '#ffffff #f4f5f8 #d3d8e2' });
      base(k, k.blob(88, 104, 60, 58, { n: 15, j: .05 }), k.rad('#e5512a #b92f10:.6 #701404'), '#e8641f');
      const at = k.area(88, 104, 59, 57); k.oil(k.area(88, 104, 61, 59), 28, [1.6, 4.4], '#f07a1e', '#ffbe66', .9);
      const b = ['#fff0d8 #f6cda2:.5 #b9774a', '#ffe2c2 #eaae80:.5 #a35f38', '#fbcfae #d68a62:.5 #8f4428'].map((c, i) => k.sprite(`<circle cx=".9" cy="1.500" r="5.800" fill="#3a0f02" opacity=".5"/><ellipse rx="5.800" ry="5.400" fill="${k.rad(c, .36, .3, .8)}"/>${i ? '' : '<ellipse cx="1.600" cy="1" rx="1.500" ry=".8" fill="#fffaf0" stroke="#8f5440" stroke-width=".5"/>'}<path d="M-3.200-1.800Q-2-3.600.2-3.800" fill="none" stroke="#fff" stroke-width="1.200" stroke-linecap="round" opacity=".85"/>`));
      for (let i = 0; i < 88; i++) { const p = at(); k.put(b[i % 3], p[0], p[1], k.r(-50, 50), k.r(.98, 1.2)); if (i === 40 || i === 70) { k.oil(at, 9, [1.4, 3.6], '#d8431a', '#ff9450', .85); bits(k, at, 7, ['#d42c12', '#ff8058'], [2.2, 3.4]); } } k.wet(at, 10);
      base(k, k.blob(136, 70, 34, 28, { n: 13, j: .06, rot: 40 }), k.rad('#f6e6b8 #e8cf90:.6 #c4a050')); gariA(k, k.area(136, 70, 34, 28, 40), 620, 1.12); gariA(k, k.area(116, 90, 28, 22, 40), 70, 1.1);
      for (const [x, y, a] of [[158, 112, 0], [153, 130, 20], [141, 145, 40], [125, 156, 60]]) k.put(cucumber(k), x, y, a, 1.12);
    },
    guinea_fowl(k) {
      const r = bowl(k, { rim: '#f3c766 #dba236:.5 #9a6812', inside: '#9a6812 #e0ac48:.6 #f7d58a', edge: '#7a500a', wall: .12 });
      soupA(k, X, Y, r, '#cf5a2a #9c3412:.5 #571404', ['#e8782a', '#ffb866'], at => {
        k.lumps({ at, n: 30, layers: 3, size: [3, 6.4], flat: .7, colors: ['#a83c16', '#b84a1e', '#983010'], top: ['#d0602e', '#dc7442', '#c25426'], shade: '#400c02', so: .35, to: .55, j: .3, gloss: .45 }); bits(k, at, 12, ['#f3dcc8', '#fff'], [1.6, 2.6]);
        fowlA(k, 80, 62, -22, 1.04); fowlA(k, 62, 106, 14, .92, 1); fowlA(k, 88, 146, 6, .9);
      });
      ballA(k, 134, 112, 38, 'millet', '#2e0a02');
      for (const [x, y, a, s] of [[94, 92, 0, 1.25], [122, 54, 20, 1.2], [44, 80, 40, 1.15], [144, 66, 10, 1.1], [92, 116, 0, 1.2], [46, 134, 30, 1.15], [124, 160, 0, 1.15], [104, 44, 0, 1.05]]) k.put(okra(k), x, y, a, s);
    },
    grasscutter_soup(k) {
      const r = asanka(k, { clay: '#c98058 #97502e:.45 #5a2812' });
      soupA(k, X, Y, r, '#fba458 #e8762c:.5 #a63e0c', ['#f79638', '#ffd488'], at => {
        k.lumps({ at, n: 24, layers: 1, size: [1, 2.2], colors: ['#b02c0e'], top: '#ff8a4c', so: .15 });
        meatA(k, 66, 62, -28, 1.2, 'bush', 2); meatA(k, 132, 66, 24, 1.14, 'bush', 1); meatA(k, 146, 112, 70, 1.12, 'bush', 0); meatA(k, 112, 146, -12, 1.2, 'bush', 1);
      });
      ballA(k, 78, 116, 37, 'fufu', '#7a2a08'); bits(k, k.area(108, 90, 26, 24), 6, ['#f8d9c0', '#fff'], [1.4, 2.4]);
    },
    pork_domedo(k) {
      plate(k, { rim: '#6d7a70 #46534a:.5 #2a342d', floor: '#323d36 #4a574e #5f6e64', edge: '#93a398', glaze: .45, speck: '#cddad0' });
      cassavaA(k, 134, 48, 22, 1.06); cassavaA(k, 151, 80, 58, 1.04); cassavaA(k, 98, 38, -8, .9);
      const at = k.area(120, 134, 44, 30, -24); k.fill(k.blob(120, 135, 45, 31, { rot: -24 }), '#1a221c', .5);
      k.heap({ at, n: 150, layers: 6, len: [8, 15], w: [3.4, 3, 2.6], bend: .4, colors: ['#cfe09a', '#e4eebc', '#f6f9e4', '#dcebae', '#fffef4'], shade: '#6d8a44', so: 0, cut: 1 }); k.heap({ at, n: 34, layers: 2, len: [8, 13], w: 2.4, bend: .35, colors: ['#ee7f22', '#fda23e'], shade: '#a04a0c', shine: '#ffe0a8', so: .7 }); stripsA(k, at, 7, [7, 11]);
      for (const [x, y, a] of [[78, 60, -24], [70, 80, -20], [64, 100, -16], [61, 121, -12], [66, 142, -6]]) porkA(k, x, y, a, 1.3);
      onionRing(k, 88, 92, 11, 10); onionRing(k, 78, 112, 10, 50); onionRing(k, 96, 112, 9, -20); onionRing(k, 90, 74, 8, 30); onionRing(k, 90, 132, 9, 70);
    },
    gizzard_stew(k) {
      plate(k, { band: ['#b83a5a', 2.4, 3], line: ['#b83a5a', 81, .9], edge: '#b0a0a2' });
      base(k, k.blob(66, 84, 44, 46, { n: 14, j: .05, rot: 10 }), k.rad('#fbf6ea #ece1cb:.7 #cdbd9f')); rice(k, k.area(66, 84, 47, 49, 10), 400);
      const at = stewA(k, 118, 118, 55, 47, -24);
      for (const [x, y, a] of [[94, 102, -20], [126, 86, 14], [152, 108, 60], [122, 117, -8], [92, 136, 30], [138, 142, -30]]) gizzardA(k, x, y, a, 1.38);
      stripsA(k, at, 10, [10, 15]); for (const [x, y] of [[106, 80], [148, 84], [106, 122], [140, 122], [114, 146], [78, 118]]) k.put(carrotA(k), x, y, x * 3, 1); k.wet(at, 9);
    },
    offal_soup(k) {
      const r = bowl(k, { rim: '#fff #f4f0e6 #cfc6b2', band: '#c8432c', edge: '#8a2816', wall: .12 });
      soupA(k, X, Y, r, '#fb8a48 #dd5a24:.5 #9c300c', ['#ff9c42', '#ffdc92'], at => {
        k.lumps({ at, n: 24, layers: 1, size: [1, 2.2], colors: ['#b82c10'], top: '#ff8a4c', so: .15 });
        tripeA(k, 66, 66, -24, 1.16); liverA(k, 112, 48, 10, 1.1); tripeA(k, 60, 118, 44, 1.04); liverA(k, 88, 96, -30, 1.06); tripeA(k, 94, 150, 4, 1.02); liverA(k, 150, 78, 60, .96);
      });
      banku(k, 131, 122, 36);
      for (const [x, y] of [[88, 74], [96, 70], [124, 74], [131, 68], [120, 65], [42, 92], [36, 100], [84, 122], [78, 130], [88, 129], [128, 166], [146, 50], [62, 146]]) k.put(berryA(k), x, y, x * 7, 1.25);
    },
    corned_beef_stew(k) {
      plate(k, { rim: '#b9d7ec #84b2d4:.5 #4f7ea3', floor: '#e2edf5 #f4f9fc #ffffff', edge: '#3c6688', glaze: .8 });
      yam(k, 66, 52, -26, 1.14, 0); yam(k, 112, 42, 8, 1.1, 1); yam(k, 151, 70, 52, 1.06, 0);
      const at = stewA(k, 94, 116, 60, 47, 6, '#f08a4a #d2582a:.6 #8f2c0e');
      const mid = k.area(92, 116, 50, 38, 6);
      k.heap({ at: mid, n: 44, layers: 4, len: [8, 14], w: [5.4, 4.6, 4, 3.4], bend: .3, colors: ['#eec27a', '#e6da90', '#f8ebb8', '#dfe39c'], shade: '#a8562a', shine: '#fffef0', so: .6, lift: .55, cut: 1 });
      k.lumps({ at: mid, n: 54, layers: 3, size: [2.6, 6], flat: .8, colors: ['#b04e42', '#c25f50', '#9f4437'], top: ['#cf7c6a', '#dc9280', '#bf6a58'], shade: '#4a1208', so: .45, to: .7, n2: 7, j: .45 });
      k.heap({ at: mid, n: 34, layers: 1, len: [4, 8], w: 1.2, bend: .3, colors: ['#f8c4b4'], shade: '#7a2c1c', so: 0 }); for (const p of many(7, k.area(86, 116, 46, 38))) k.put(carrotA(k), p[0], p[1], p[0], 1); bits(k, at, 12, ['#da3216', '#ff8a62'], [2.6, 4]); k.wet(at, 8);
      eggHalf(k, 132, 142, 26, 1.24); eggHalf(k, 146, 114, -24, 1.2);
    },
    tin_mackerel_stew(k) {
      plate(k, { rim: '#fbf3df #f1e4c4:.5 #d6c296', floor: '#efe4ca #faf4e4 #fffdf6', edge: '#b9a273', band: ['#d9682a', 3, 3.4], line: ['#d9682a', 80, .8] });
      base(k, k.blob(134, 82, 42, 46, { n: 14, j: .05, rot: -10 }), k.rad('#fbf6ea #ece1cb:.7 #cdbd9f')); rice(k, k.area(134, 82, 44, 48, -10), 380);
      const at = stewA(k, 82, 114, 57, 46, 24); stripsA(k, at, 10, [9, 14]); k.heap({ at, n: 9, layers: 1, len: [8, 12], w: 2, bend: .7, colors: ['#f6d9d4'], shade: '#8a2c1c', so: 0 });
      tinFishA(k, 62, 92, 18, 1.12, 20, 1); tinFishA(k, 104, 110, 40, 1.12, 20, 1); tinFishA(k, 66, 132, -14, 1.1, 20, 1); tinFishA(k, 106, 146, 8, 1, 18, 1);
      for (const [x, y, a, s] of [[82, 108, 0, 1.25], [40, 110, 20, 1.2], [88, 84, 40, 1.15], [94, 132, 10, 1.2], [42, 130, 0, 1.1], [80, 154, 30, 1.2], [128, 134, 0, 1.15]]) k.put(okra(k), x, y, a, s); bits(k, at, 8, ['#e03a1c', '#ff9a72'], [2.4, 3.8]); k.wet(at, 8);
    },
    bra_soup(k) {
      const r = bowl(k, { rim: '#ffffff #f4f3ee:.5 #d3d0c6', band: '#22385e', inside: '#cfcabd #f1eee6 #fff', edge: '#16253f', wall: .12 });
      k.within(oval(X, Y, r), () => {
        k.fill(oval(X, Y, r), k.rad('#cdb266 #a08a3e:.5 #5a4a18', .4, .36, .72)); const at = k.area(X, Y, r - 3);
        k.stroke(dots(many(110, at)), '#ecd69a', 1.5, .6); k.oil(k.area(X, Y, r - 2, r - 2, 0, p => Math.hypot(p[0] - X, p[1] - Y) > r * .74), 34, [1.2, 4.2], '#d98a24', '#f7c765', .75);
        k.lumps({ at, n: 60, layers: 3, size: [5, 10], flat: .58, colors: ['#48661f', '#5a7a28', '#3b571a'], top: ['#7f9c3e', '#93ad4c', '#6b8a34'], shade: '#2a2408', so: .45, to: .5, n2: 6, j: .32 });
        k.heap({ at, n: 60, layers: 2, len: [4, 8], w: [3, 2.4], bend: .4, colors: ['#5f8029', '#7d9c3a'], shade: '#2f2a0a', shine: '#d4e08a', so: .4, cut: 1 });
        bits(k, at, 9, ['#c93a18', '#ff8f5e'], [1.8, 2.8]); k.wet(at, 12, '#fff', .6, [4, 8], 1.1); lipShade(k, X, Y, r);
      });
      banku(k, 130, 126, 35, '#fffef9 #f8f2e2:.45 #d8caa6'); fishB(k, 92, 60, -16, .76, 1); fishB(k, 78, 92, -24, .78, 1);
      k.wet(k.area(66, 130, 22, 16), 4, '#fff', .7, [4, 8], 1.2);
    },
    fante_fante(k) {
      const r = asanka(k), at = k.area(X, Y, r - 2);
      k.within(oval(X, Y, r), () => {
        k.fill(oval(X, Y, r), k.rad('#ff8a34 #e0561a:.5 #8a2406', .4, .36, .72)); k.oil(at, 40, [1.4, 5], '#ff8f26', '#ffc566', .75);
        k.lumps({ at, n: 30, layers: 2, size: [2.4, 5], flat: .7, colors: ['#d8431a', '#e55a22'], top: ['#ff8a52', '#ff9c5e'], shade: '#6a1804', so: .3, to: .6, gloss: .5 }); lipShade(k, X, Y, r);
      });
      gardenEgg(k, 54, 126, 40, 1.05); gardenEgg(k, 84, 150, 10, 1.05); gardenEgg(k, 142, 48, -40, .9);
      fishB(k, 94, 86, -14, 1);
      const pool = place(94, 86, -14), sauce = shape([[-66, 20], [-50, 19], [-34, 25], [-16, 19], [0, 25], [18, 18], [32, 22], [44, 12], [60, 14], [50, 30], [20, 42], [-14, 45], [-48, 38]].map(pool));
      k.piece(sauce, { fill: k.rad('#f27a32 #e65f1e:.6 #d44a16'), h: 0, w: 2, lo: 0, hi: .2, hiC: '#ffc98a' }); const low = k.area(84, 121, 46, 8, -14); k.oil(low, 9, [1.6, 4], '#ff8f26', '#ffc566', .8); k.lumps({ at: low, n: 10, layers: 1, size: [2.4, 4.6], flat: .7, colors: ['#d8431a'], top: '#ff8a52', shade: '#6a1804', so: .25, to: .6, gloss: .5 });
      banku(k, 143, 137, 32); for (const [x, y, q, a] of [[82, 74, 9, 10], [101, 86, 8, 50], [70, 136, 8, 20], [104, 154, 8, 40]]) onionRing(k, x, y, q, a, '#c0668f');
      bits(k, k.area(94, 80, 34, 14, -14), 9, ['#d92c14', '#ff8058'], [1.8, 3]); k.wet(k.area(80, 136, 34, 16), 7, '#fff', .75, [3, 7], 1.2);
    },
    white_bean_stew(k) {
      plate(k, { rim: '#5b5560 #35313a:.5 #1b181f', floor: '#ece7e0 #f8f5f0 #ffffff', edge: '#141117', glaze: .5, line: ['#cdb98a', 88, 1] });
      yam(k, 148, 74, 66, 1.14, 0); yam(k, 151, 118, 96, 1.12, 1); yam(k, 122, 152, 152, 1.1, 2);
      base(k, k.blob(82, 94, 56, 54, { n: 15, j: .05 }), k.rad('#f0692a #c63f12:.6 #7a1f06'), '#ef7a24');
      const at = k.area(82, 94, 53, 51); k.oil(k.area(82, 94, 57, 55, 0, seg(82, 94, 48, 46)), 30, [1.6, 4.6], '#f07a20', '#ffbe55', .9); kontomire(k, at, 26);
      const b = ['#ffffff #f7ecd0:.55 #cdb07a', '#fffdf4 #f1e2be:.55 #c2a068'].map(c => bean(k, k.rad(c)));
      many(66, at).forEach((p, i) => { k.put(b[i % 2], p[0], p[1], k.r(-80, 80), k.r(1.15, 1.35)); if (i === 34) k.oil(at, 14, [1.4, 3.4], '#e8590f', '#ff9a3c', .85); });
      kontomire(k, at, 9, false, true); bits(k, at, 12, ['#d3341a', '#ff8558'], [2.4, 3.8]); k.wet(at, 10);
    },
    soya_stew(k) {
      plate(k, { rim: '#ffffff #f5f6f3 #d6dad3', band: ['#1f9a94', 5, 2], line: ['#1f9a94', 80, 1], edge: '#136b67' });
      base(k, k.blob(132, 84, 43, 48, { n: 14, j: .05, rot: -14 }), k.rad('#fbf6ea #ece1cb:.7 #cdbd9f')); rice(k, k.area(132, 84, 45, 50, -14), 420);
      base(k, k.blob(76, 118, 50, 45, { n: 15, j: .06, rot: -20 }), k.rad('#ef6a34 #cc4016:.6 #822008'), '#e8702c'); const at = k.area(76, 118, 49, 43, -20);
      k.heap({ at, n: 46, layers: 2, len: [8, 14], w: [5, 4], bend: .3, colors: ['#dbe08c', '#eef0b8'], shade: '#8a3410', shine: '#fffff0', so: .6, cut: 1 });
      const s = ['#ffeeb0 #f2cc68:.55 #bd8a26', '#ffe9a0 #ebbf56:.55 #b07d1e'].map(c => seedB(k, 4.7, c, '<path d="M1.500 1.800l1.600.6" stroke="#8a5a14" stroke-width="1" stroke-linecap="round"/>'));
      const put = n => many(n, at).forEach((p, i) => k.put(s[i % 2], p[0], p[1], k.r(-50, 50), k.r(.94, 1.12))); put(54);
      for (const p of many(11, k.area(76, 118, 42, 36, -20))) k.put(carrotB(k), p[0], p[1], k.r(-40, 40), k.r(1, 1.2));
      k.heap({ at, n: 16, layers: 1, len: [8, 13], w: 4, bend: .5, colors: ['#4f9a34'], shade: '#1f4a14', shine: '#c4ee9a', so: .75 }); put(18); bits(k, at, 9, ['#d9341a', '#ff8a62'], [2.4, 3.8]); k.wet(at, 9);
    },
    lentil_stew(k) {
      plate(k, { rim: '#b9bd72 #8f9448:.5 #5d6228', floor: '#ebe9d2 #f8f7ea #fffffa', edge: '#4a4e1e', speck: '#4a4e1e', glaze: .6 });
      plantain(k, 56, 122, -96, 1.08); plantain(k, 58, 78, -62, 1.1); plantain(k, 88, 46, -22, 1.08);
      base(k, k.blob(118, 112, 53, 50, { n: 15, j: .05 }), k.rad('#dd8a3c #b8622a:.6 #743210'), '#d57a28'); const at = k.area(118, 112, 52, 49);
      k.heap({ at, n: 330, layers: 5, len: [.2, 1.2], w: [5.6, 5.2, 5, 5.2], colors: ['#b0642a', '#c97a36', '#bb6c2c', '#d98f48', '#c8803c'], shade: '#8a421a', shine: '#ffe3b8', so: .4 });
      for (const p of many(13, k.area(118, 112, 44, 41))) k.put(carrotB(k), p[0], p[1], k.r(-40, 40), k.r(1, 1.3)); for (const p of many(9, k.area(118, 112, 42, 39))) k.put(okra(k), p[0], p[1], k.r(-36, 36), k.r(.95, 1.2));
      bits(k, at, 14, ['#d6341a', '#ff8a62'], [2.6, 4.2]); k.heap({ at, n: 40, layers: 1, len: [.2, 1], w: 5.2, colors: ['#d58a42'], shade: '#8a421a', shine: '#ffe9c4', so: .5 }); k.wet(at, 9);
    },
    maize_beans(k) {
      const r = calabash(k); k.fill(oval(X, Y, r), k.rad('#eccf92 #c79a55:.7 #8a5f28'));
      k.within(oval(X, Y, r), () => {
        const at = k.area(X, Y, r), z = ['#fffef0 #fbedbe:.55 #d9b566', '#fffbe2 #f6e2a4:.55 #cda450'].map(c => maizeB(k, c)), b = bean(k, k.rad('#fff3dc #eccf9e:.55 #b98a50'), 1);
        many(168, at).forEach((p, i) => k.put(i % 3 === 2 ? b : z[i % 2], p[0], p[1], k.r(-80, 80), i % 3 === 2 ? 1.4 : k.r(1.25, 1.45))); lipShade(k, X, Y, r);
      });
      const c = [[-20, 5], [-12, -5], [0, -9], [12, -5], [20, 5], [10, 1], [0, -1], [-10, 1]], slice = (x, y, a, s) => { const m = place(x, y, a, s); k.piece(shape(c.map(m)), { fill: '#fffefa', h: .9 * s, depth: 1.4, side: '#d5cbb6', w: 2, lo: .06, hi: .5, inner: () => k.stroke(line(c.slice(0, 5).map(m)), '#7a4520', f(2 * s)) }); };
      for (const [x, y, a, s] of [[62, 70, -30, 1.2], [92, 52, 14, 1.25], [74, 92, 24, 1.15], [108, 78, -22, 1.2], [128, 54, 40, 1.15], [48, 100, -64, 1.1]]) slice(x, y, a, s);
      for (const [x, y, a] of [[90, 150, 0], [112, 156, 20], [151, 104, 10], [148, 128, 40], [112, 128, 0]]) k.put(cucumber(k), x, y, a, 1.12);
      tomatoWedge(k, 132, 146, 150, 1.15); tomatoWedge(k, 128, 118, 200, 1.15); tomatoWedge(k, 100, 140, 185, 1.1); onionRing(k, 118, 142, 10, 10); onionRing(k, 140, 122, 9, 50); onionRing(k, 98, 158, 8, 20); bits(k, k.area(124, 136, 28, 20), 8, ['#4c9a2c', '#b4e07a'], [1.8, 3]);
    },
    corn_porridge_egg_toast(k) {
      plate(k, { rim: '#ffffff #f6f4ee #dcd7cb', floor: '#ebe8e0 #f8f6f1 #ffffff', edge: '#aaa294' });
      // Fried eggs with onion and pepper: thin, folded, browned on top
      const o = [[-50, 6], [-47, -12], [-36, -24], [-20, -28], [-4, -33], [12, -28], [27, -30], [40, -20], [47, -6], [51, 9], [42, 21], [26, 25], [8, 30], [-10, 27], [-28, 31], [-43, 21]], E = place(61, 82, -32, .98);
      k.piece(shape(o.map(p => E([p[0] + k.r(-2, 2), p[1] + k.r(-2, 2)]))), { fill: k.rad('#ffe27c #f7c440:.5 #dd9420'), h: 1.3, depth: 3, side: '#e0a02c', w: 4.5, lo: .28, hi: .5, loC: '#8a4a06', inner: () => {
        const at = k.area(...E([0, 0]), 45, 25, -32), mid = k.area(...E([0, -2]), 37, 18, -32);
        k.lumps({ at, n: 46, layers: 3, size: [5, 10], flat: .62, colors: ['#f2b733', '#f9cb4b', '#ffdb6c'], top: ['#fbd35c', '#ffe184', '#ffeca8'], shade: '#a85e08', so: .22, to: .7, n2: 9, j: .26 });
        for (const [q, c, o] of [[1.25, '#e39a2c', .55], [1, '#c67720', .7], [.62, '#a5561a', .75]]) { let d = ''; for (const [u, v] of [[-30, 8], [-25, -9], [-8, -14], [-4, 6], [12, -6], [16, 11], [30, -10], [34, 7], [-14, 17], [3, 18], [22, -19]]) d += k.blob(...E([u + k.r(-2, 2), v + k.r(-2, 2)]), 10 * q * k.r(.85, 1.2), 6.5 * q * k.r(.85, 1.2), { n: 13, j: .2, rot: k.r(-50, 10) }); k.fill(d, c, o); }
        let dark = '', lit = ''; for (const [u, v] of many(26, k.area(0, 0, 36, 18))) { const e = E([u, v]), q = k.r(1.2, 3); dark += k.blob(...e, q * 1.4, q, { n: 8, j: .25, rot: k.r(0, 180) }); } k.fill(dark, '#7f3c0e', .6);
        for (const [u, v] of many(24, k.area(0, 0, 40, 21))) { const e = E([u, v]), q = k.r(3, 6.5); lit += line([[u, v], [u + q * .5, v - q * .35], [u + q, v]].map(E)); } k.stroke(lit, '#ffe79a', 1.5, .6);
        k.heap({ at, n: 9, layers: 1, len: [5, 8], w: [2], bend: .7, colors: ['#fdf3dc', '#f3dcc8'], shade: '#9a5a18', so: .5 });
        bits(k, at, 6, ['#d8331c', '#ff9a7c'], [1, 1.7]); k.wet(at, 20, '#fff6d4', .75, [3, 7], 1.1);
      } });
      // One slice of brown bread, toasted
      const T = place(82, 142, -9, 1.02), s = [[-35, 31], [-37, 2], [-39, -20], [-26, -31], [0, -33], [26, -31], [39, -20], [37, 2], [35, 31]];
      k.piece(corners(s.map(T), 9), { fill: k.lin('#b06a2c #854716:.6 #5d2d0c'), h: 1.7, depth: 5, side: '#74401a', w: 3, lo: .25, hi: .45 });
      k.piece(corners(s.map(p => T([p[0] * .92, p[1] * .91])), 9), { fill: k.rad('#d9b184 #c6945c:.55 #a2642a', .48, .45, .62), h: 0, w: 2.4, lo: .2, hi: .25, loC: '#5d2d0c', inner: () => {
        const at = k.area(82, 142, 35, 29, -9);
        for (const [q, o] of [[1, .16], [.72, .2], [.45, .2]]) k.fill([[-22, -18, 13, 8], [18, -20, 15, 7], [-26, 12, 8, 13], [26, 8, 8, 15], [-4, 22, 17, 7], [6, -2, 9, 6]].map(([u, v, w, h]) => k.blob(...T([u, v]), w * q, h * q, { n: 14, j: .14, rot: -9 })).join(''), '#8a4a18', o);
        let a = '', b = ''; for (let i = 0; i < 170; i++) a += `M${xy(at())}l${f(k.r(-1.5, 1.5))} .6`; for (let i = 0; i < 80; i++) b += `M${xy(at())}l${f(k.r(-1.6, 1.6))} .5`;
        k.stroke(a, '#7a4014', .9, .42); k.stroke(b, '#f0d2a8', 1, .6);
      } });
      // Corn porridge with evaporated milk
      const x = 133, y = 86, r = bowl(k, { x, y, r: 56, wall: .12, rim: '#ffffff #f1eee7 #cfc9bc', inside: '#cbc4b5 #f1eee7 #fff', edge: '#9f9888' });
      k.add(`<circle cx="${x}" cy="${y}" r="55" fill="none" stroke="#b5ad9c" stroke-width="1.1" stroke-dasharray="2.6 1.2" opacity=".55"/>`);
      porridgeB(k, x, y, r, '#eed9a0 #dcc07c:.55 #b8965a', '#8d6c34', '#f5e6b8', () => {
        const pool = (u, v, a, b, rot) => { const d = k.blob(x + u, y + v, a, b, { n: 11, j: .24, rot }); const i = k.def(d); k.add(`<g fill="#fbe9c9" stroke="#fbe9c9" stroke-linejoin="round"><use href="#${i}" stroke-width="3.5" opacity=".28"/><use href="#${i}" stroke-width="1.2" opacity=".5"/><use href="#${i}" opacity=".9"/></g>`); };
        pool(-14, -25, 14, 9, -20); pool(-24, 23, 15, 8, 40); pool(13, -12, 8, 5, 60); pool(25, 15, 4.5, 10, -12); pool(8, 24, 4.5, 9, 8); pool(-36, -2, 3.6, 10, 8);
        milkB(k, turnsB(x - 2, y + 1, 27, 1.7, 1.1, 40, .1), 6.5, '#fdeed2'); milkB(k, turnsB(x + 4, y + 2, 17, 1.2, 3.6, 30, .1), 5, '#fff3dc');
        const at = k.area(x - 2, y + 3, 30, 28); k.oil(at, 20, [.6, 1.7], '#fffaf0', '#c9a768', .8); k.wet(at, 9, '#fff', .8, [3, 7], 1.1);
      });
    },
    tom_brown_milk(k) {
      plate(k, { rim: '#fbe6b0 #f0cd7c:.5 #c79a42', floor: '#f6ead0 #fdf7e8 #fffef9', edge: '#97712a', speck: '#8a6320' });
      const r = bowl(k, { x: 84, y: 84, r: 69, wall: .12, rim: '#4f8f86 #2d655e:.5 #163c38', inside: '#1c4742 #7db3aa', edge: '#10302c' });
      porridgeB(k, 84, 84, r, '#c98f57 #a4683a:.55 #6b3c1a', '#4f280e', '#e0b282', () => { k.stroke(dots(many(50, k.area(84, 84, r - 4))), '#5a2f12', 1.1, .5); milkB(k, turnsB(86, 86, 44, 2.1, 1.2), 7, '#fff6e6'); });
      groundnuts(k, k.area(88, 88, 15, 12), 11, 1.25); groundnuts(k, k.area(100, 116, 17, 6, -20), 6, 1.15); eggWhole(k, 158, 116, 60, 1.05); eggHalf(k, 132, 148, -26, 1.3);
    },
    rice_water_egg(k) {
      plate(k, { rim: '#d9cdec #b3a0d3:.5 #7c67a3', floor: '#e8e2f1 #f7f4fb #ffffff', edge: '#625086' });
      const r = bowl(k, { x: 86, y: 80, r: 68, wall: .12, rim: '#d4574a #a83228:.5 #6b1712', inside: '#7c1f18 #d98478', edge: '#56110d' });
      k.within(oval(86, 80, r), () => {
        k.fill(oval(86, 80, r), k.rad('#ffffff #f8f3e6:.55 #dccfb2', .4, .36, .75)); const at = k.area(86, 80, r - 2);
        k.lumps({ at, n: 70, layers: 3, size: [4, 7.4], flat: .7, colors: ['#f4eddb', '#faf5e9', '#fdfaf2'], top: '#ffffff', shade: '#a8946a', so: .2, to: .7 });
        k.heap({ at, n: 80, layers: 2, len: [2, 4], w: [4, 3.4], colors: ['#fbf7ec', '#ffffff'], shade: '#ddd0b0', so: 0, lift: .8 }); milkB(k, turnsB(84, 78, 40, 1.8, 2.6), 6.5); k.wet(k.area(86, 80, r - 14), 8, '#fff', .95, [4, 8], 1.4); lipShade(k, 86, 80, r);
      });
      k.stroke(arc(86, 80, r * .82, 205, 246), '#fff', 3, .9); eggHalf(k, 154, 118, 62, 1.34); eggHalf(k, 118, 152, 10, 1.36);
    },
    sorghum_porridge(k) {
      const r = bowl(k, { rim: '#fffaf0 #f1e5cd:.5 #cbb892', band: '#2b2622', inside: '#d6c7a8 #f7efdf', edge: '#171310', wall: .12 });
      porridgeB(k, X, Y, r, '#b9674c #96432e:.55 #5c2015', '#4a140a', '#d9927a', () => { k.stroke(dots(many(80, k.area(X, Y, r - 4))), '#5a1c10', 1.2, .5); milkB(k, turnsB(80, 82, 54, 1.3, 5.2, 34, .62), 7, '#fff0de'); });
      [[153, 76, 14.5], [157, 101, 15.5], [147, 125, 16], [128, 143, 16.5], [103, 153, 16], [122, 113, 16.5]].forEach(([x, y, q], i) => banana(k, x, y, q, i * 31));
      pasteB(k, 78, 80, 29, 25, -14);
    },
    bread_sardine(k) {
      plate(k, { rim: '#ffffff #f5f4f0 #d8d4ca', floor: '#e9edf0 #f7f9fa #ffffff', edge: '#8d99a5' }); k.add(`<g fill="none" stroke="#2f5f9a"><circle cx="${X}" cy="${Y}" r="84" stroke-width="7" stroke-dasharray="7 5.300"/><circle cx="${X}" cy="${Y}" r="90" stroke-width="1"/></g>`);
      breadB(k, 126, 66, 16, 1.12); breadB(k, 82, 112, -10, 1.42); const m = place(82, 112, -10, 1.42);
      lettuce(k, ...m([-14, 12]), 34, 20); lettuce(k, ...m([16, 10]), 32, 160); lettuce(k, ...m([2, -14]), 34, 80);
      for (const [u, v] of [[-19, -14], [18, -16], [-20, 15], [18, 17]]) k.put(tomatoSlice(k), ...m([u, v]), u * 9, 1.36);
      sardineB(k, ...m([-2, -16]), -16, 1.42); sardineB(k, ...m([2, 1]), -5, 1.46); sardineB(k, ...m([-1, 18]), -13, 1.4);
      onionRing(k, ...m([-12, -6]), 9, 10); onionRing(k, ...m([14, -8]), 8, 50); onionRing(k, ...m([8, 11]), 9, -10); onionRing(k, ...m([-17, 12]), 7, 40); pepperDust(k, k.area(...m([0, 0]), 38), 24);
    },
    pancakes_fruit(k) {
      plate(k, { rim: '#3f5a94 #26396a:.5 #131f42', floor: '#e4e8f0 #f5f7fa #ffffff', edge: '#0f1833', glaze: .6, line: ['#e9c877', 88.500, 1.1] });
      crepeB(k, 62, 38, 88, 1.02); crepeB(k, 64, 40, 57, 1.02); crepeB(k, 66, 42, 26, 1.02);
      for (const [x, y, a] of [[152, 110, 40], [140, 128, 24], [150, 142, 60], [122, 140, 0]]) orangeSegment(k, x, y, a, 1.16);
      [[70, 154, 13], [92, 150, 14], [108, 160, 13], [104, 128, 14], [84, 130, 13]].forEach(([x, y, q], i) => banana(k, x, y, q, i * 37)); orangeSegment(k, 100, 78, -14, 1.1); orangeSegment(k, 120, 92, 24, 1.05);
    },
    mango_cashews(k) {
      plate(k, { rim: '#8f7bbf #654f9a:.5 #3b2b66', floor: '#e6e1f0 #f6f3fa #ffffff', edge: '#2d2050', glaze: .6 });
      mangoB(k, 76, 70, -30, 1.16); mangoB(k, 122, 118, -30, 1.16);
      const c = cashewB(k); [[34, 114, -64], [54, 122, 24], [38, 137, 100], [60, 146, -36], [48, 160, 16], [80, 160, 74], [103, 167, -14], [138, 42, 20], [161, 60, 78], [139, 64, -24]].forEach(([x, y, a], i) => k.put(c[i % 2], x, y, a, 1.22));
    },
    watermelon_tangerine(k) {
      plate(k, { rim: '#ffffff #eef4f1:.5 #c5d3cc', floor: '#dfeae5 #f3f8f5 #ffffff', edge: '#8da69a', line: ['#3d8f6a', 82, 2.4], band: ['#3d8f6a', 1.2, 2] });
      melonB(k, 65, 36, 10, 1.06); melonB(k, 118, 30, -22, 1.02);
      for (const [x, y, a] of [[58, 136, -12], [84, 150, 14], [82, 128, 30]]) melonCubeB(k, x, y, a, 1.24);
      tangerineB(k, 138, 122, 25); orangeSegment(k, 112, 146, -16, 1.12); orangeSegment(k, 128, 160, 8, 1.1); orangeSegment(k, 110, 164, 20, 1.05); orangeSegment(k, 155, 150, -50, 1.05);
    },
    apple_groundnut(k) {
      board(k, { wood: '#f0d3a2 #ddb67c:.55 #b98a4e', grain: '#9a6a34' });
      for (let i = 0; i < 12; i++) { const a = i * 30 - 90, t = a * TAU / 360; appleB(k, X + Math.cos(t) * 62, Y + Math.sin(t) * 62, a + 90 + 38, 1.02, i % 2); }
      const r = bowl(k, { r: 37, wall: .1, rim: '#5d86a8 #33597a:.5 #1a3650', inside: '#1d3a55 #7ea3c0', edge: '#142a40', h: 3 }); k.within(oval(X, Y, r), () => { k.fill(oval(X, Y, r), '#b5783a'); pasteB(k, X, Y, r + 1, r); lipShade(k, X, Y, r, 4); });
    },
    guava_alasa(k) {
      basket(k); leaf(k, { x: 100, y: 100, rot: -32, l: 80, w: 64, ribs: 11 });
      guavaB(k, 70, 62, 31); guavaB(k, 128, 58, 29); const p = k.keep(() => passionB(k, 0, 0, 22)), a = k.keep(() => alasaB(k, 0, 0, 28));
      k.put(p, 46, 112); k.put(p, 158, 100, 34, .96); k.put(a, 80, 141, -10); alasaB(k, 102, 100, 25, 1); k.put(a, 134, 136, 24, 1.03);
    },
    soursop_yoghurt(k) {
      plate(k, { rim: '#ffd9bf #f3ae86:.5 #c47a50', floor: '#fae9dd #fff7f1 #ffffff', edge: '#a05e38' });
      const r = bowl(k, { x: 84, y: 76, r: 62, wall: .1, rim: '#8a9b4a #64752c:.5 #3a4614', inside: '#4a5a1c #b3c274', edge: '#2c360e' });
      porridgeB(k, 84, 76, r, '#ffffff #fcfaf2:.6 #e0dcc8', '#a39c7c', '#ffffff', () => {
        k.lumps({ at: k.area(86, 80, 35, 31), n: 24, layers: 3, size: [8, 14], flat: .6, colors: ['#ece7cf', '#f6f2e2', '#fffdf6'], top: '#ffffff', shade: '#7d7848', so: .38, to: .85, n2: 9, j: .17 });
        k.heap({ at: k.area(86, 80, 32, 28), n: 26, layers: 1, len: [7, 13], w: 1, bend: .4, colors: ['#cfc9a2'], shade: '#ffffff', so: 0 });
      });
      soursopB(k, 132, 142, -30, 1.08); lime(k, 66, 152, -8, 1.3);
    },
    baobab_yoghurt(k) {
      const r = bowl(k, { rim: '#4a7fd0 #2657a8:.5 #12336e', inside: '#1b3f7c #7ea6e0', edge: '#0d2650', wall: .12 });
      porridgeB(k, X, Y, r, '#ffffff #fbfaf6:.6 #dfdcd2', '#a9a290', '#ffffff', () => {
        k.fill(oval(74, 78, 50, 44), k.rad('#e3c48f/.95 #e9cfa2/.7:.5 #f0dcb8/0', .5, .5, .5)); const at = k.area(76, 80, 54, 48);
        k.stroke(dots(many(150, at)), '#c99f62', 1.5, .75); k.stroke(dots(many(110, k.area(72, 76, 36, 32))), '#f6e6c8', 1.8, .9); k.stroke(dots(many(40, k.area(X, Y, r - 6))), '#c99f62', 1.2, .6);
      });
      const c = [-18, 14].map(a => k.keep(() => pawpawCube(k, 0, 0, a, 1.34)));
      for (const [x, y] of [[92, 142], [150, 82], [118, 146], [146, 128], [152, 106], [126, 88], [98, 118], [130, 108], [114, 126], [134, 144]]) k.put(c[k.rand() < .5 ? 0 : 1], x, y, k.r(-16, 16));
    },
    tiger_nuts_coconut(k) {
      plate(k, { rim: '#3f8a86 #1f5f5e:.5 #0d3637', floor: '#1f5655 #2f7270 #438a86', edge: '#0a2a2b', glaze: .55, speck: '#bfe0da' });
      tigersB(k, k.area(74, 116, 47, 39, 20), 84, 1.22);
      coconut(k, 72, 56, -30, 1.3); coconut(k, 118, 58, 24, 1.3); coconut(k, 146, 98, 78, 1.25); coconut(k, 136, 142, 130, 1.2); tigersB(k, k.area(108, 100, 10, 10), 5, 1.22);
    },
    atadwe_milkye(k) {
      plate(k, { rim: '#c98f7c #a4604c:.5 #6b3425', floor: '#f0dfd3 #faf0e8 #fffaf5', edge: '#54271a', glaze: .6 });
      const r = bowl(k, { x: 92, y: 82, r: 64, wall: .12, rim: '#ffffff #f3efe6:.5 #cfc7b7', band: '#d9a441', inside: '#cbbfa8 #f4ecdd #fff', edge: '#a87a28' });
      porridgeB(k, 92, 82, r, '#fdf1d8 #f0dcb6:.55 #cfae7a', '#a8804a', '#fffaec', () => k.wet(k.area(92, 86, r - 16), 6, '#fff', .7, [5, 10], 1.6));
      tigersB(k, k.area(140, 138, 17, 13, -40), 12, 1.25); tigersB(k, k.area(74, 158, 14, 5, 8), 5, 1.25);
    },
    gari_soakings(k) {
      const r = bowl(k, { rim: '#ee6a4a #cf3f24:.5 #8a2110', inside: '#d9d2c4 #f8f4ea #fff', edge: '#6b170a', wall: .14 });
      k.within(oval(X, Y, r), () => {
        k.fill(oval(X, Y, r), k.rad('#fffefa #f6f1e4:.6 #d5ccb6', .4, .36, .75)); const at = k.area(X, Y, r - 2), mid = k.area(98, 100, 60, 56);
        k.heap({ at, n: 200, layers: 2, len: [.4, 1.6], w: [2.6, 2.2], colors: ['#efe4c6', '#f8f0da'], shade: '#e0d5b8', so: 0 });
        k.fill(k.blob(98, 100, 67, 63, { n: 13, j: .06 }), '#f3e6c4', .6); k.fill(k.blob(98, 100, 61, 57, { n: 13, j: .06 }), k.rad('#f8ecca #efdcae:.6 #e3cd9a')); k.heap({ at: mid, n: 520, layers: 5, len: [.4, 1.8], w: [3.4, 3, 2.8, 2.6], colors: ['#e6d09c', '#f0dfb4', '#f8ebca', '#ecd8a6', '#fdf5de'], shade: '#c9ae74', so: 0 });
        k.wet(k.area(X, Y, r - 6, r - 6, 0, p => Math.hypot(p[0] - X, p[1] - Y) > r * .74), 10, '#fff', .95, [4, 9], 1.6); lipShade(k, X, Y, r);
      });
      groundnuts(k, k.area(98, 98, 36, 31), 30, 1.35);
    }
  };

  /* ---------- Parts used by a few dishes ---------- */
  function koko(k, x, y, r) {
    k.within(oval(x, y, r), () => {
      k.fill(oval(x, y, r), k.rad('#ead6bb #d3b592:.55 #a88260', .42, .38, .7));
      const p = Array.from({ length: 40 }, (_, i) => { const t = i / 39, a = t * TAU * 2.7 + 2.4; return [x + 2 + Math.cos(a) * r * (.08 + t), y + 3 + Math.sin(a) * r * (.08 + t)]; }), i = k.def(line(p));
      k.add(`<g fill="none" stroke-linecap="round"><use href="#${i}" x="1.500" y="2.200" stroke="#8a6442" stroke-width="${f(r * .06)}" opacity=".25"/><use href="#${i}" stroke="#f0dfc6" stroke-width="${f(r * .09)}" opacity=".4"/></g>`);
      k.stroke(dots(many(44, k.area(x, y, r - 4))), '#7a5232', 1, .45); lipShade(k, x, y, r);
    });
    k.stroke(arc(x, y, r * .78, 205, 252), '#fff', f(r * .06), .65); k.stroke(arc(x, y, r * .78, 260, 266), '#fff', f(r * .05), .55);
  }
  function oats(k, x, y, r, big) {
    k.within(oval(x, y, r), () => {
      k.fill(oval(x, y, r), k.rad('#fbf0d9 #eedcb8:.6 #cfb385', .4, .36, .75));
      k.lumps({ at: k.area(x, y, r), n: big ? 70 : 44, layers: 4, size: big ? [4, 6.6] : [3.2, 5], flat: .74, colors: ['#ead7ae', '#f1e0bc', '#e7d2a4', '#f5e8cb'], top: ['#f6e9cf', '#fbf2df', '#f3e4c4', '#fef9ee'], shade: '#a8874c', so: .24, to: .6, n2: 6, j: .16 });
      k.wet(k.area(x, y, r * .8), big ? 14 : 7, '#fffaf0', .7, [3, 7], 1);
      lipShade(k, x, y, r);
    });
  }
  function pepper(k, x, y, rot, s, tone) {
    const m = place(x, y, rot, s);
    k.stroke(line([[-16, 0], [-22, -2], [-27, 1]].map(m)), '#4b7a24', f(2.6 * s));
    k.piece(shape([[-17, 0], [-13, -8], [-3, -10], [8, -8], [18, -3], [20, 1], [14, 6], [2, 9.5], [-12, 8]].map(m)), { fill: k.rad(tone), h: s, w: 3 * s, lo: .25, hi: .4 });
    k.piece(shape([[-19, 0], [-17, -5], [-12, -4], [-13, 0], [-12, 4], [-17, 5]].map(m)), { fill: '#5d8f2e', h: 0, w: 1.4 * s }); k.stroke(line([[-7, -5.6], [0, -6.6], [7, -5]].map(m)), '#fff', f(1.7 * s), .8);
  }
  function pepperDust(k, at, n) { k.stroke(dots(many(n, at)), '#2a160a', .9, .75); }
  function lime(k, x, y, rot, s) {
    const m = place(x, y, rot, s);
    k.piece(shape([[-17, 0], [-14, -9], [-5, -13], [5, -13], [14, -9], [17, 0], [8, 3], [-8, 3]].map(m)), { fill: k.lin('#8cc63f #4f8f1f'), h: s, w: 2 * s, inner: () => {
      k.fill(shape([[-14, 0], [-11, -7], [-4, -10], [4, -10], [11, -7], [14, 0], [7, 2.4], [-7, 2.4]].map(m)), '#f3f9cf'); for (const q of [-55, 0, 55]) { const t = place(...m([0, 1.4]), rot + q, s); k.fill(shape([[0, -1], [-3.6, -8], [0, -10.4], [3.6, -8]].map(t)), '#b9dc56'); }
    } });
  }
  function mint(k, x, y, rot, s) {
    for (const [a, q] of [[-60, .9], [55, .9], [0, 1.1]]) { const m = place(x, y, rot + a, s * q); k.piece(shape([[0, 0], [3, -5], [9, -7], [17, -5], [23, 0], [17, 5], [9, 7], [3, 5]].map(m)), { fill: k.lin('#8fd05a #3f8f34:.6 #246a24'), h: .7 * s, w: 1.8 * s, inner: () => k.stroke(line([[0, 0], [11, .4], [22, 0]].map(m)) + [5, 10, 15].map(u => line([[u, 0], [u + 4, -6]].map(m)) + line([[u, 0], [u + 4, 6]].map(m))).join(''), '#d3f0a4', .8, .75) }); }
  }
  // Brown bread with mashed avocado, tomato and egg.
  function toast(k, x, y, rot, s) {
    const m = place(x, y, rot, s), o = [[-37, 35], [-38, 0], [-39, -26], [-24, -35], [0, -37], [24, -35], [39, -26], [38, 0], [37, 35]];
    k.piece(corners(o.map(m), 9 * s), { fill: k.lin('#c07a35 #94531c:.6 #6b3710'), h: 1.7 * s, depth: 5 * s, side: '#7d431a', w: 3 * s, lo: .25, hi: .45 });
    k.piece(corners(o.map(p => m([p[0] * .92, p[1] * .92])), 9 * s), { fill: k.rad('#e7b878 #d39a55:.6 #b8762f'), h: 0, w: 2 * s, lo: .1, hi: .3, inner: () => { let a = ''; const at = k.area(x, y, 40 * s, 36 * s, rot); for (let i = 0; i < 40; i++) a += `M${xy(at())}l${f(k.r(-1.4, 1.4))} .6`; k.stroke(a, '#8a4f1c', 1.2, .5); } });
    k.piece(shape([[-31, 24], [-33, 4], [-35, -12], [-29, -25], [-8, -29], [14, -27], [32, -24], [35, -9], [30, 8], [31, 25], [12, 29], [-14, 27]].map(p => m([p[0] + k.r(-1.6, 1.6), p[1] + k.r(-1.6, 1.6)]))), { fill: k.rad('#dbe58a #b4cd55:.6 #86a834'), h: .5, w: 3.4 * s, lo: .22, hi: .5, loC: '#2c4a08', inner: () => k.lumps({ at: k.area(x, y, 31 * s, 27 * s, rot), n: 22, layers: 2, size: [3, 7], flat: .6, colors: ['#c3d765', '#a9c548'], top: ['#e3ec9c', '#d3e27e'], shade: '#4a6a10', so: .25, gloss: .5 }) });
    for (const [u, v] of [[-17, -14], [-19, 12]]) k.put(tomatoSlice(k), ...m([u, v]), 20 * v, 1.05 * s);
    eggHalf(k, ...m([12, -13]), rot + 14, 1 * s); eggHalf(k, ...m([9, 13]), rot - 8, 1.02 * s); pepperDust(k, k.area(x, y, 26 * s, 22 * s, rot), 20);
  }
  function pawpaw(k, x, y, rot, s) {
    const m = place(x, y, rot, s), o = [[-56, 0], [-52, -13], [-34, -23], [-6, -29], [22, -30], [46, -22], [58, -6], [58, 6], [46, 22], [22, 30], [-6, 29], [-34, 23], [-52, 13]], at = k.area(...m([8, 0]), 32 * s, 10 * s, rot);
    k.piece(shape(o.map(m)), { fill: k.lin('#f3c23c #cf9a22:.5 #7f8a24'), h: 1.7 * s, w: 4 * s, lo: .25, hi: .5 });
    k.piece(shape(o.map(p => m([p[0] * .94, p[1] * .91]))), { fill: k.rad('#ff9448 #fb7a30:.5 #f99a45:.85 #ffc069', .52, .5, .62), h: 0, w: 3 * s, lo: .1, hi: .5 });
    k.piece(shape([[-30, 0], [-22, -9], [0, -13.5], [24, -14], [40, -8], [44, 0], [40, 8], [24, 14], [0, 13.5], [-22, 9]].map(m)), { fill: k.lin('#c4400f #e2602a:.6 #ff9050'), h: 0, w: 4 * s, lo: 0, hi: 0, inner: () => k.stroke([-10, 0, 12, 24].map(u => line([[u, -13], [u + 3, -8]].map(m)) + line([[u, 13], [u + 3, 8]].map(m))).join(''), '#ffc48a', f(1.4 * s), .6) });
    const seed = k.sprite(`<ellipse cx=".7" cy="1.2" rx="3.9" ry="3.300" fill="#5a1503" opacity=".55"/><ellipse rx="3.700" ry="3.100" fill="${k.rad('#6b6a5c #2b2a22:.5 #0d0c08', .35, .3, .8)}"/><path d="M-1.900-.9Q-.8-2 .8-1.800" fill="none" stroke="#fff" stroke-width=".9" stroke-linecap="round" opacity=".85"/>`);
    for (let i = 0; i < 46; i++) { const p = at(); k.put(seed, p[0], p[1], k.r(-40, 40), s * k.r(.9, 1.15)); }
    k.stroke(line([[-40, -13], [-16, -20], [10, -23]].map(m)), '#fff', f(2 * s), .6);
  }
  function pawpawSlice(k, x, y, rot, s) {
    const m = place(x, y, rot, s), out = [[-46, -6], [-34, 7], [-14, 14], [14, 14], [34, 7], [46, -6]];
    k.piece(shape([...out, [30, -7], [12, -3], [-12, -3], [-30, -7]].map(m)), { fill: k.across('#ff8038 #ff9a4a:.6 #ffc878', m([0, -5]), m([0, 14])), h: 1.1 * s, depth: 2.4 * s, side: '#a9891c', w: 2.6 * s, lo: .12, hi: .6, inner: () => k.stroke(line(out.map(p => m([p[0] * .98, p[1] * .96]))), '#d9a024', f(1.6 * s), .9) });
  }
  // Ripe plantain roasted over charcoal.
  function roastPlantain(k, x, y, rot, s) {
    const m = place(x, y, rot, s);
    k.piece(shape([[-64, 4], [-60, -8], [-42, -16], [-14, -20], [16, -19], [44, -13], [60, -4], [65, 5], [56, 11], [34, 13], [6, 14], [-24, 14], [-50, 12]].map(m)), { fill: k.across('#ffdf7a #fabd3c:.35 #e8961f:.7 #a5540c', m([0, -20]), m([0, 14])), h: 1.6 * s, w: 5 * s, lo: .3, hi: .45, hiC: '#fff0b8', inner: () => {
      const at = k.area(x, y, 60 * s, 14 * s, rot), spots = (n, l, h, c, o) => k.fill(many(n, at).map(q => k.blob(q[0], q[1], k.r(...l) * s, k.r(...h) * s, { n: 7, j: .35, rot: rot + k.r(-8, 8) })).join(''), c, o);
      spots(12, [5, 11], [2, 4.4], '#b8640f', .4); spots(9, [4, 9], [1, 2], '#fff0a8', .55); spots(9, [3, 7], [1.4, 3], '#7a3a08', .6); spots(12, [1.6, 4.4], [.8, 1.9], '#2b1104', .85);
      k.stroke(line([[-60, 4], [-20, 3], [20, 3.4], [60, 6]].map(m)) + line([[-54, -6], [-20, -9], [20, -8], [56, -2]].map(m)), '#8a4406', f(1 * s), .4);
    } });
    k.fill(shape([[-66, 4], [-61, -6], [-56, -3], [-57, 7], [-62, 9]].map(m)), '#2b1104', .7); k.fill(shape([[66, 5], [61, -2], [57, 2], [58, 9], [62, 9]].map(m)), '#2b1104', .7);
    k.stroke(line([[-36, -11.6], [-14, -14.6], [6, -14.6]].map(m)) + line([[14, -14], [24, -12.4]].map(m)), '#fffbe0', f(2 * s), .7);
  }
  function husk(k, x, y, rot, s) {
    for (const [dy, a, l, w] of [[-22, -9, 74, 19], [40, 9, 76, 19], [8, 0, 84, 24]]) leaf(k, { x: x + dy * .6, y: y + dy * .8, rot: rot + a, l: l * s, w: w * s, fill: '#e4edb0 #b9d07a:.5 #84a84a', vein: '#f7fad8', ribs: 1, h: 1 });
  }
  function corn(k, x, y, rot, s) {
    const m = place(x, y, rot, s), cob = k.corn ||= (() => {
      const g = k.rad('#fff3a8 #ffd23e:.5 #eda312', .36, .3, .8), a = k.id(); k.defs.push(`<rect id="${a}" x="-3" y="-2.900" width="6" height="5.800" rx="2.300" fill="${g}" stroke="#c97d08" stroke-width=".5"/>`);
      let t = ''; for (let c = 0; c < 21; c++) { const u = -61 + c * 6, half = 19 * Math.min(1, Math.sqrt(1 - ((u - 6) / 72) ** 2) * 1.08); for (let j = 0; j < 7; j++) { const v = Math.sin((j - 3) / 3.55 * 1.35) / .976 * half, q = Math.cos((j - 3) / 3.55 * 1.2) * .55 + .5; t += `<use href="#${a}" transform="translate(${f(u + (j % 2) * 1.4)} ${f(v)})scale(1 ${f(q * half / 17)})"/>`; } }
      return k.sprite(t);
    })();
    const o = [[-66, 0], [-62, -14], [-44, -19], [0, -21], [44, -18], [64, -9], [71, 0], [64, 9], [44, 18], [0, 21], [-44, 19], [-62, 14]];
    k.piece(shape(o.map(m)), { fill: '#d18a0c', h: 1.6 * s, w: 7 * s, lo: .3, hi: 0, loC: '#7a3a00', inner: () => k.put(cob, x, y, rot, s) });
    k.stroke(line([[-46, -10], [-20, -12], [4, -12]].map(m)), '#fffce0', f(2.4 * s), .6);
  }
  function coconutHalf(k, x, y, r) {
    k.piece(k.blob(x, y, r, r * .97, { n: 12, j: .025 }), { fill: k.rad('#a9713f #74421d:.6 #44220c'), h: r / 18, w: r * .16, hi: .3, inner: () => { const at = k.area(x, y, r); k.heap({ at, n: 70, layers: 2, len: [3, 6], w: .8, colors: ['#c79766', '#54290f'], shade: '#3a1a08', so: 0 }); } });
    k.piece(k.blob(x, y, r * .86, r * .84, { n: 12, j: .02 }), { fill: k.rad('#fff #fffdf8:.7 #e9e2d2'), h: 0, w: 3, lo: .12, hi: .8, edge: '#4a2710' });
    k.piece(k.blob(x + .6, y + .6, r * .6, r * .58, { n: 11, j: .03 }), { fill: k.lin('#b9b09d #e6e0d2:.5 #fffefb'), h: 0, w: 3, lo: 0, hi: 0, inner: () => { k.fill(oval(x - r * .12, y - r * .14, r * .46), k.rad('#8a7f6a/.3 #8a7f6a/0', .5, .5, .5)); k.stroke(arc(x, y, r * .5, 20, 95), '#fff', 2.4, .9); } });
  }
  // Piece of coconut broken from the shell: brown skin on the outer curve, thick white flesh.
  function coconut(k, x, y, rot, s) {
    const m = place(x, y, rot, s), sector = (r, q, w) => { const p = (z, a) => m([Math.sin(a) * z, 31 - Math.cos(a) * z]); return corners([...[-1, -.6, -.2, .2, .6, 1].map(t => p(r, t * w)), ...[1, .33, -.33, -1].map(t => p(q, t * w * .94))], 1.6 * s); };
    k.piece(sector(44, 21, .62), { fill: k.lin('#9a6233 #5a3013'), h: 1.1 * s, depth: 4 * s, side: '#d9cfba', w: 2 * s, lo: 0, hi: .4 });
    k.piece(sector(40.4, 21, .62), { fill: k.rad('#ffffff #fffdf7:.6 #ebe3d3'), h: 0, w: 2.6 * s, lo: .1, hi: .7, inner: () => k.stroke([-.36, 0, .36].map(a => line([26, 36].map(z => m([Math.sin(a) * z, 31 - Math.cos(a) * z])))).join(''), '#e3dac6', f(1 * s), .8) });
  }
  function stick(k, x, y, rot) { const m = place(x, y, rot); const d = line([[0, 0], [44, 0]].map(m)); k.stroke(line([[1, 3], [45, 6]].map(m)), SHADE, 2.4, .25); k.stroke(d, '#9a6a30', 2.6); k.stroke(d, '#f0cf94', 1.4); k.fill(oval(...m([44, 0]), 3.4), k.rad('#ff8a66 #d9341a:.6 #8f1505')); }

  /* ---------- Asking for a picture ---------- */
  const made = {};
  let calls = 0;
  function make(id) {
    const draw = DISHES[id], k = kit([...id].reduce((s, c) => s * 31 + c.charCodeAt(0) & 0xffffff, 7) + 11);
    if (draw) draw(k); else plate(k);
    return `<svg viewBox="0 0 200 200" aria-hidden="true" focusable="false"><defs>${k.defs.join('')}</defs>${k.out.join('')}</svg>`;
  }
  const drawing = id => (made[id = Object.hasOwn(DISHES, id) ? id : 'plain'] ||= make(id)).replaceAll('~', `d${(++calls).toString(36)}`);
  return drawing;
})();
