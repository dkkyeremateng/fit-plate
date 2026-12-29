// Line charts. Touch, point at or use the arrow keys to read a day.
import { esc } from './ui.js';

const W = 340, H = 190, LEFT = 38, RIGHT = 12, TOP = 14, BOTTOM = 28;
const n1 = v => +v.toFixed(1);
const at = day => Date.parse(day) / 864e5;
const words = (day, parts) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { ...parts, timeZone: 'UTC' });
export const shortDay = day => words(day, { weekday: 'short', day: 'numeric', month: 'short' });

// A small trend line with the latest point marked.
export function sparkline(values) {
  if (values.length < 2) return '';
  const min = Math.min(...values), range = Math.max(...values) - min || 1;
  const list = values.map((v, i) => [3 + i / (values.length - 1) * 60, 23 - (v - min) / range * 18].map(n1));
  return `<svg width="70" height="28" viewBox="0 0 70 28" style="flex:none" aria-hidden="true"><path d="M${list.map(p => p.join(' ')).join('L')}" fill="none" stroke="#9AA3CF" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${list.at(-1)[0]}" cy="${list.at(-1)[1]}" r="4" fill="#3B4BC8"/></svg>`;
}

// days: [{ day, value, average }], oldest first, at least one. The line follows `average`. Dots show `value` where it differs.
export function lineChart(days, label, unit) {
  const values = days.flatMap(d => [d.value, d.average]), two = days.some(d => Math.abs(d.value - d.average) > 0.06);
  // Three or four lines across, on round numbers
  const low = Math.min(...values) - 0.2, high = Math.max(...values) + 0.2, step = [0.5, 1, 2, 5, 10, 20, 50].find(s => (high - low) / s <= 3) || 100;
  const min = Math.floor(low / step) * step, max = Math.ceil(high / step) * step, ticks = Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => min + i * step);
  const first = days[0], last = days.at(-1), span = at(last.day) - at(first.day);
  const x = d => n1(span ? LEFT + (at(d.day) - at(first.day)) / span * (W - LEFT - RIGHT) : (LEFT + W - RIGHT) / 2);
  const y = v => n1(TOP + (max - v) / (max - min) * (H - TOP - BOTTOM));
  const line = days.map(d => `${x(d)} ${y(d.average)}`).join('L');
  const points = days.map(d => [x(d), y(d.average), shortDay(d.day), n1(d.value), n1(d.average)]);
  const ends = span ? [[first, 'start'], [last, 'end']] : [[first, 'middle']];
  return `
    <div class="chart" data-chart="${esc(JSON.stringify(points))}" data-unit="${esc(unit)}" data-two="${two ? 1 : ''}" tabindex="0" role="group" aria-label="${esc(label)} chart. Use the arrow keys to read each day">
      <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(label)}: from ${n1(first.value)} to ${n1(last.value)} ${esc(unit)}">
        ${ticks.map(t => `<line x1="${LEFT}" y1="${y(t)}" x2="${W - RIGHT}" y2="${y(t)}" stroke="#E1E4F0"/><text x="${LEFT - 7}" y="${y(t) + 4}" text-anchor="end">${+t.toFixed(2)}</text>`).join('')}
        ${span ? `<path d="M${line}L${x(last)} ${H - BOTTOM}L${x(first)} ${H - BOTTOM}Z" fill="#3B4BC8" opacity=".08"/>` : ''}
        ${two ? days.map(d => `<circle cx="${x(d)}" cy="${y(d.value)}" r="2.6" fill="#A3ABD0"/>`).join('') : ''}
        <path d="M${line}" fill="none" stroke="#3B4BC8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
        <circle cx="${x(last)}" cy="${y(last.average)}" r="5" fill="#3B4BC8" stroke="#fff" stroke-width="2"/>
        <g data-cross visibility="hidden"><path d="M0 ${TOP}V${H - BOTTOM}" stroke="#4A5073"/><circle r="5" fill="#12163A" stroke="#fff" stroke-width="2"/></g>
        ${ends.map(([d, anchor]) => `<text x="${x(d)}" y="${H - 8}" text-anchor="${anchor}">${words(d.day, { day: 'numeric', month: 'short' })}</text>`).join('')}
      </svg><div class="tip" hidden></div></div>`;
}

function read(chart, i) {
  const points = JSON.parse(chart.dataset.chart), cross = chart.querySelector('[data-cross]'), tip = chart.querySelector('.tip');
  chart.dataset.at = i;
  tip.hidden = i < 0;
  cross.setAttribute('visibility', i < 0 ? 'hidden' : 'visible');
  if (i < 0) return;
  const [x, y, day, value, average] = points[i], width = chart.clientWidth, b = document.createElement('b');
  b.textContent = `${value} ${chart.dataset.unit}`;
  tip.replaceChildren(b, document.createElement('br'), `${chart.dataset.two ? `Average ${average}, ` : ''}${day}`);
  tip.style.left = `${Math.max(tip.offsetWidth / 2, Math.min(width - tip.offsetWidth / 2, x / W * width))}px`;
  cross.setAttribute('transform', `translate(${x} 0)`);
  cross.querySelector('circle').setAttribute('cy', y);
}
const chartOf = event => event.target.closest?.('[data-chart]');
for (const kind of ['pointermove', 'pointerdown']) document.addEventListener(kind, event => {
  const chart = chartOf(event);
  document.querySelectorAll('[data-chart][data-at]').forEach(c => { if (c !== chart && c !== document.activeElement) read(c, -1); });
  if (!chart) return;
  const box = chart.getBoundingClientRect(), x = (event.clientX - box.left) / box.width * W, gaps = JSON.parse(chart.dataset.chart).map(p => Math.abs(p[0] - x));
  read(chart, gaps.indexOf(Math.min(...gaps)));
});
document.addEventListener('focusout', event => { const chart = chartOf(event); if (chart) read(chart, -1); });
document.addEventListener('keydown', event => {
  const chart = chartOf(event), step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
  if (!chart || !step) return;
  event.preventDefault();
  const n = JSON.parse(chart.dataset.chart).length, now = +(chart.dataset.at ?? -1);
  read(chart, now < 0 ? n - 1 : Math.max(0, Math.min(n - 1, now + step)));
});

// Keeps the words in a chart the same size however wide it is drawn.
const sizes = new ResizeObserver(list => list.forEach(({ target, contentRect: { width } }) => width && target.style.setProperty('--k', W / width)));
export function watchCharts() {
  sizes.disconnect();
  document.querySelectorAll('[data-chart]').forEach(chart => sizes.observe(chart));
}
