import { leseBeat, leseKey, type Beat, type Key } from '../lib/modell.ts';
import { EINSTELLUNGEN, leseEinstellungen, STANDARD, type Einstellungen } from '../lib/schriften.ts';
import { anzeige, leseTasten, type Aktion, type Tasten } from '../lib/tasten.ts';
import { elternpfad, type Eintrag } from '../lib/pfade.ts';
import type { Inhalt } from '../lib/tresor.ts';
import { entsperre, oeffneGemerkt, vergiss } from './privat.ts';

/** Schreiben geht nur auf dem eigenen Mac (npm run dev). Auf GitHub Pages ist alles nur zum Ansehen. */
export const LOKAL = import.meta.env.DEV;

export type Seite = { art: 'ordner' | 'beat'; pfad: string } | { art: 'key' } | { art: 'einstellungen' } | { art: 'noten' };
type Frage =
  | { art: 'name'; titel: string; wert: string; knopf: string; fertig: (w: string | null) => void }
  | { art: 'ordner'; titel: string; wert: string; ohne: string; knopf: string; fertig: (w: string | null) => void }
  /** Die Antwort ist JSON: { titel, song }. */
  | { art: 'song'; titel: string; wert: string; text?: string; song?: { interpret: string; tempo: number | null; drummer: string; transcriber: string }; knopf: string; fertig: (w: string | null) => void }
  | { art: 'ja'; titel: string; text: string; knopf: string; fertig: (w: string | null) => void };

export const zustand = $state({
  baum: [] as Eintrag[],
  geladen: false,
  /** Öffentliche Seite: Die eigenen Noten sind auf diesem Gerät offen. */
  entsperrt: false,
  seite: leseHash() as Seite,
  schriften: STANDARD,
  tasten: gemerkteTasten(),
  /** In der Suche gewählt: Die Kapitelseite zeigt dieses Stück. */
  gesucht: null as null | { pfad: string },
  meldung: null as null | { text: string; fehler: boolean },
  frage: null as Frage | null,
  ungespeichert: false,
  /** Vom offenen Editor gesetzt: speichert sofort, was noch aussteht. */
  sichern: null as null | (() => Promise<void>),
});

// ---------- Navigation ----------

const kodiert = (pfad: string) => pfad.split('/').map(encodeURIComponent).join('/');
export const link = (art: 'ordner' | 'beat', pfad: string) => `#/${art}/${kodiert(pfad)}`;
export const dateiUrl = (pfad: string) => `./library/${kodiert(pfad)}`;

function leseHash(): Seite {
  const [, art, ...rest] = location.hash.split('/');
  if (LOKAL && art === 'key') return { art: 'key' };
  if (art === 'einstellungen') return { art };
  if (!LOKAL && art === 'noten') return { art };
  let pfad = '';
  try { pfad = rest.map(decodeURIComponent).join('/'); } catch { /* kaputter Link: oberste Ebene */ }
  if (art === 'beat') return LOKAL ? { art, pfad } : { art: 'ordner', pfad: elternpfad(pfad) };
  return { art: 'ordner', pfad };
}

let hashAktuell = location.hash;
window.addEventListener('hashchange', async () => {
  if (location.hash === hashAktuell) return;
  const ziel = location.hash;
  if (zustand.ungespeichert) await zustand.sichern?.();
  if (location.hash !== ziel) return; // inzwischen schon weiter, dafür kommt ein eigenes Ereignis
  if (zustand.ungespeichert && !confirm('Es gibt ungespeicherte Änderungen. Trotzdem weggehen?')) {
    history.replaceState(null, '', hashAktuell || '#/ordner/');
    return;
  }
  zustand.ungespeichert = false;
  hashAktuell = location.hash;
  zustand.seite = leseHash();
  zustand.meldung = null;
  scrollTo(0, 0);
  void ladeBaum();
});
window.addEventListener('beforeunload', (e) => { if (zustand.ungespeichert) { void zustand.sichern?.(); e.preventDefault(); } });
document.addEventListener('visibilitychange', () => { if (document.hidden && zustand.ungespeichert) void zustand.sichern?.(); });

/** Nach dem Umbenennen: neue Adresse, ohne die Seite neu zu laden. */
export function ersetzeAdresse(hash: string) {
  // Wird beim Weggehen noch umbenannt, ist die Adresse schon die der nächsten Seite.
  if (location.hash !== hashAktuell) { hashAktuell = hash; return; }
  history.replaceState(null, '', hash);
  hashAktuell = location.hash;
  zustand.seite = leseHash();
}

// ---------- Lesen und Schreiben ----------

async function pruefeAntwort(r: Response) {
  if (r.ok) return r;
  const text = await r.json().then((j) => j.fehler as string, () => (r.status === 404 ? 'Die Datei gibt es nicht' : `Fehler ${r.status}`));
  throw new Error(text);
}
// no-cache: GitHub Pages lässt Dateien 10 Minuten im Browser liegen. Nachfragen kostet fast nichts und zeigt Neues sofort.
const holeJson = async (url: string) => (await pruefeAntwort(await fetch(url, { cache: 'no-cache' }))).json();

let noten: Inhalt | null = null;
/** Auf der öffentlichen Seite zuerst nachsehen, ob dieses Gerät schon entsperrt ist. */
const nachgesehen = LOKAL ? Promise.resolve() : oeffneGemerkt().then(
  (i) => { noten = i; zustand.entsperrt = !!i; },
  (e: Error) => melde(`Deine Noten lassen sich nicht öffnen: ${e.message}`, true),
);
export async function entsperreNoten(passwort: string) {
  noten = await entsperre(passwort);
  zustand.entsperrt = true;
  await ladeBaum();
}
export async function sperreNoten() {
  await vergiss();
  noten = null;
  zustand.entsperrt = false;
  await ladeBaum();
}

export async function ladeBaum() {
  await nachgesehen;
  try {
    zustand.baum = noten?.baum ?? await holeJson('./library-index.json');
    zustand.geladen = true;
  } catch (e) { melde(`Die Library lässt sich nicht laden: ${(e as Error).message}`, true); }
}
export const ladeBeat = async (pfad: string): Promise<Beat> => leseBeat(noten?.beats[pfad] ?? await holeJson(dateiUrl(pfad)));
export const ladeHauptKey = async (): Promise<Key> => leseKey(await holeJson(dateiUrl('key.json')), 'key.json');

/** Tastenkürzel gelten für dieses Gerät, darum stehen sie nicht in der Library. */
function gemerkteTasten(): Tasten {
  try { return leseTasten(JSON.parse(localStorage.getItem('tasten') ?? '{}')); } catch { return leseTasten({}); }
}
export function setzeTasten(neu: Tasten) {
  zustand.tasten = neu;
  localStorage.setItem('tasten', JSON.stringify(neu));
}
export const MAC = /Mac|iPhone|iPad/.test(navigator.platform);
export const taste = (aktion: Aktion) => anzeige(zustand.tasten[aktion], MAC);
export const BEFEHL = MAC ? '⌘' : 'Ctrl';

export async function ladeEinstellungen() {
  try { zustand.schriften = leseEinstellungen(await holeJson(dateiUrl(EINSTELLUNGEN))); }
  catch (e) { console.warn('Einstellungen nicht lesbar, es gelten die Standardschriften', e); }
}
export async function setzeSchriften(neu: Einstellungen) {
  const alt = zustand.schriften;
  zustand.schriften = neu;
  if (!(await tue(() => api.schreibe(EINSTELLUNGEN, `${JSON.stringify(neu, null, 2)}\n`)))) zustand.schriften = alt;
}

const sende = async (aktion: string, body: BodyInit) =>
  pruefeAntwort(await fetch(`/api/${aktion}`, { method: 'POST', headers: { 'x-drum-notebook': '1' }, body }));
export const api = {
  schreibe: (pfad: string, inhalt: string, neu = false) => sende('schreibe', JSON.stringify({ pfad, inhalt, neu })),
  ordner: (pfad: string) => sende('ordner', JSON.stringify({ pfad })),
  verschiebe: (von: string, nach: string) => sende('verschiebe', JSON.stringify({ von, nach })),
  wegwerfen: (pfad: string) => sende('wegwerfen', JSON.stringify({ pfad })),
  reihenfolge: (pfad: string, reihenfolge: string[]) => sende('reihenfolge', JSON.stringify({ pfad, reihenfolge })),
};

// ---------- Takte, die nach dem Einlesen noch zu prüfen sind ----------

/** Nur eine Notiz auf diesem Gerät, darum nicht in der Datei. */
export const pruefListe = (pfad: string): number[] => JSON.parse(localStorage.getItem(`pruefen:${pfad}`) ?? '[]');
export function merkePruefen(pfad: string, takte: number[]) {
  if (takte.length) localStorage.setItem(`pruefen:${pfad}`, JSON.stringify(takte)); else localStorage.removeItem(`pruefen:${pfad}`);
}

// ---------- Meldungen und Fragen ----------

let uhr: ReturnType<typeof setTimeout>;
export function melde(text: string, fehler = false, bleibt = false) {
  clearTimeout(uhr);
  zustand.meldung = { text, fehler };
  if (!fehler && !bleibt) uhr = setTimeout(() => (zustand.meldung = null), 4000);
}

/** Führt eine Aktion aus, zeigt Fehler an und lädt den Ordnerbaum neu. */
export async function tue(aktion: () => Promise<unknown>, erfolg?: string): Promise<boolean> {
  try {
    await aktion();
    if (erfolg) melde(erfolg); else zustand.meldung = null;
    return true;
  } catch (e) {
    melde((e as Error).message, true);
    return false;
  } finally { await ladeBaum(); }
}

type OhneFertig<T> = T extends unknown ? Omit<T, 'fertig'> : never;
export const frage = (f: OhneFertig<Frage>) => new Promise<string | null>((r) => {
  zustand.frage = { ...f, fertig: (w) => { zustand.frage = null; r(w); } } as Frage;
});

export function finde(pfad: string, liste = zustand.baum): Eintrag | undefined {
  for (const e of liste) {
    if (e.pfad === pfad) return e;
    if (e.kinder && pfad.startsWith(`${e.pfad}/`)) return finde(pfad, e.kinder);
  }
}
