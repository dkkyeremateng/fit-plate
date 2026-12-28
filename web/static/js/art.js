// Equipment pictures, in the same style as the ingredients. `none` is for bodyweight moves.
export const GEAR_ART = {
  dumbbells: ['#ECEEF5', `
    <g transform="rotate(-24 40 40)">
      <rect x="24" y="36.5" width="32" height="7" rx="2" fill="#94A3B8"/><path d="M31 36.5v7M35.5 36.5v7M40 36.5v7M44.5 36.5v7M49 36.5v7" stroke="#64748B" stroke-width="1.2"/>
      <rect x="7" y="35" width="5" height="10" rx="2" fill="#94A3B8"/><rect x="68" y="35" width="5" height="10" rx="2" fill="#94A3B8"/>
      <rect x="11" y="27" width="7" height="26" rx="3" fill="#4A5073"/><rect x="62" y="27" width="7" height="26" rx="3" fill="#4A5073"/>
      <rect x="17" y="22" width="9" height="36" rx="3.5" fill="#1E2761"/><rect x="54" y="22" width="9" height="36" rx="3.5" fill="#1E2761"/>
    </g>`],
  chair: ['#ECEEF5', `
    <path d="M54 46V69M30 46L31 69" stroke="#78350F" stroke-width="4.5" stroke-linecap="round"/>
    <path d="M23 12V69M61 51V69" stroke="#B45309" stroke-width="5" stroke-linecap="round"/><path d="M23 12L30 9V44" fill="none" stroke="#92400E" stroke-width="4" stroke-linejoin="round"/>
    <path d="M23 16L30 13V21L23 24ZM23 29L30 26V33L23 36Z" fill="#D97706"/>
    <path d="M21 44L31 38H60L64 44Z" fill="#F59E0B"/><rect x="21" y="44" width="43" height="7" rx="2" fill="#D97706"/>`],
  band: ['#ECEEF5', `
    <path d="M22 25C6 34 10 61 32 61C49 61 47 39 60 30" fill="none" stroke="#B45309" stroke-width="8" stroke-linecap="round"/>
    <path d="M22 25C6 34 10 61 32 61C49 61 47 39 60 30" fill="none" stroke="#F59E0B" stroke-width="5" stroke-linecap="round"/>
    <rect x="15" y="12" width="22" height="9" rx="4.5" fill="#1E2761" transform="rotate(-28 26 16.5)"/><rect x="51" y="17" width="22" height="9" rx="4.5" fill="#1E2761" transform="rotate(38 62 21.5)"/>
    <path d="M20 26L18 20M24 24L33 14M58 32L54 17M62 30L69 27" stroke="#4A5073" stroke-width="2.4" stroke-linecap="round"/>`],
  kettlebell: ['#ECEEF5', `
    <path d="M28 40C20 12 60 12 52 40" fill="none" stroke="#2C3780" stroke-width="7.5" stroke-linecap="round"/>
    <circle cx="40" cy="49" r="21" fill="#1E2761"/><rect x="28" y="66" width="24" height="5" rx="2" fill="#1E2761"/>
    <path d="M26 42A17 17 0 0 1 35 33" fill="none" stroke="#64748B" stroke-width="3" stroke-linecap="round"/><circle cx="40" cy="50" r="9" fill="#3B4BC8"/>`],
  bar: ['#ECEEF5', `
    <path d="M14 72V14H66V72" fill="none" stroke="#94A3B8" stroke-width="6" stroke-linejoin="round"/><path d="M8 72H72" stroke="#64748B" stroke-width="4" stroke-linecap="round"/>
    <path d="M14 27H66" stroke="#1E2761" stroke-width="5"/><path d="M22 27H32M48 27H58" stroke="#F59E0B" stroke-width="7.5" stroke-linecap="round"/>
    <rect x="11" y="22" width="7" height="10" rx="2" fill="#4A5073"/><rect x="62" y="22" width="7" height="10" rx="2" fill="#4A5073"/>`],
  none: ['#ECEEF5', `
    <circle cx="40" cy="19" r="8" fill="#7B4B2F"/><path d="M32 18A8 8 0 0 1 48 18Q40 13 32 18Z" fill="#1C1410"/>
    <path d="M33 33L21 24L16 13M47 33L59 24L64 13" fill="none" stroke="#7B4B2F" stroke-width="5.5" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M36 52L31 70M44 52L49 70" stroke="#7B4B2F" stroke-width="6" stroke-linecap="round"/><path d="M32 30H48L46 48H34Z" fill="#3B4BC8" stroke="#3B4BC8" stroke-width="4" stroke-linejoin="round"/>
    <path d="M34 48H46L48 57H41L40 54L39 57H32Z" fill="#1E2761" stroke="#1E2761" stroke-width="3" stroke-linejoin="round"/>`]
};

// A spin-lock dumbbell seen from the side, about to scale: the first plate is on the inside and a star nut holds them.
export function plateArt(end) {
  const thick = end.map(kg => Math.min(10, 4 + 1.6 * kg)), fit = Math.min(1, 36 / thick.reduce((sum, t) => sum + t, 0));
  let x = 74.5;
  const plates = end.map((kg, i) => {
    const w = thick[i] * fit, h = Math.min(54, 26 + 11 * kg), left = x;
    x += w;
    return `<rect x="${left + 0.3}" y="${29 - h / 2}" width="${w - 0.6}" height="${h}" rx="${Math.min(2, w / 3)}" fill="#2B2E3D"/><path d="M${left + w * 0.36} ${32 - h / 2}V${26 + h / 2}" stroke="#5A5F75" stroke-width="${w * 0.14}" stroke-linecap="round"/>`;
  }).join('');
  const side = `<path d="M74 29H115" stroke="#4A4E61" stroke-width="5"/><path d="M75 29H115" stroke="#23263A" stroke-width="5" stroke-dasharray="1.2 1.2"/>${plates}
    <rect x="${x + 0.3}" y="22" width="4.4" height="14" rx="1.5" fill="#D93A2F"/><path d="M${x + 0.3} 26.6h4.4M${x + 0.3} 31.4h4.4" stroke="#A3231B" stroke-width="1"/>`;
  return `<svg viewBox="0 0 120 58" width="108" height="52" style="flex:none" aria-hidden="true">${side}<g transform="matrix(-1 0 0 1 120 0)">${side}</g>
    <rect x="45" y="25" width="30" height="8" rx="2" fill="#23263A"/><path d="M50.5 25h7.5v8h-7.5zM62 25h7.5v8h-7.5z" fill="#D93A2F"/></svg>`;
}

export const CHECK = '<svg fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 13l4 4L19 7"/></svg>';
export const PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M7 4.500v15l13-7.500z"/></svg>';
export const PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="5.500" y="4.500" width="4.500" height="15" rx="1.500"/><rect x="14" y="4.500" width="4.500" height="15" rx="1.500"/></svg>';
