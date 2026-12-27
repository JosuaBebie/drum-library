// Hell oder dunkel gilt nur für dieses Gerät. index.html setzt es schon vor dem ersten Bild, damit nichts aufblitzt.
export type Thema = 'hell' | 'dunkel' | 'geraet';
export const THEMEN: Record<Thema, string> = { hell: 'Hell', dunkel: 'Dunkel', geraet: 'Wie das Gerät' };

const dunkel = matchMedia('(prefers-color-scheme: dark)');
export function leseThema(): Thema {
  const t = localStorage.getItem('thema');
  return t && Object.hasOwn(THEMEN, t) ? (t as Thema) : 'hell';
}
function wende() {
  const t = leseThema();
  document.documentElement.dataset.thema = t === 'dunkel' || (t === 'geraet' && dunkel.matches) ? 'dunkel' : 'hell';
}
export function setzeThema(t: Thema) { localStorage.setItem('thema', t); wende(); }
dunkel.addEventListener('change', wende);
wende();
