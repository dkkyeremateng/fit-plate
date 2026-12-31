// Light or dark, for this phone only. /theme.js sets it before the first paint, so a dark page never flashes white.
export type Look = 'auto' | 'light' | 'dark';
const KEY = 'fitplate:theme', phone = matchMedia('(prefers-color-scheme: dark)');
const kept = (): Look => { try { const look = localStorage.getItem(KEY); return look === 'light' || look === 'dark' ? look : 'auto'; } catch { return 'auto'; } };
export const theme = $state<{ look: Look; dark: boolean }>({ look: kept(), dark: false });
function apply() {
  theme.dark = theme.look === 'dark' || theme.look === 'auto' && phone.matches;
  document.documentElement.dataset.theme = theme.dark ? 'dark' : 'light';
}
export function setLook(look: Look) {
  theme.look = look;
  try { localStorage.setItem(KEY, look); } catch { /* it lasts for this visit */ }
  apply();
}
phone.addEventListener('change', apply);
apply();

// The strip above the page on a phone takes the colour of the top of the page.
type Ground = 'today' | 'workout' | 'recovery' | 'meals' | 'market' | 'progress' | 'theirs' | 'setup' | 'lift' | 'ease' | 'wide';
const GROUND: Record<Ground, [light: string, dark: string]> = {
  today: ['#12372A', '#17382B'], setup: ['#12372A', '#17382B'], workout: ['#7CC4F5', '#1D4461'], recovery: ['#BDABF6', '#35295C'], meals: ['#FFB880', '#4B2F18'], market: ['#C6F26B', '#33471A'], progress: ['#F1F6F0', '#0E1A15'], theirs: ['#CC2F67', '#B02C5C'],
  lift: ['#7CC4F5', '#28587A'], ease: ['#C6F26B', '#3E5420'], wide: ['#12372A', '#142C21']
};
export const paintTop = (ground: Ground) => { document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')!.content = GROUND[ground][+theme.dark]; };
