import { RAND, type Blatt } from './blatt.ts';
import { angabeBei, type Beat } from './modell.ts';

// Handschrift auf den Blättern. Jeder Strich hängt an einem Takt, nicht an einer Stelle auf dem Papier: So bleibt er
// am richtigen Ort, wenn der Song später geändert wird und die Zeilen anders fallen.

export const FARBEN = { rot: '#d0021b', blau: '#1257c4', schwarz: '#111111' } as const;
export type Farbe = keyof typeof FARBEN;
export interface Strich {
  id: string;
  farbe: Farbe;
  takt: number;
  /** Anfang: Anteil der Taktbreite ab dem linken Taktstrich, und Zwischenräume unter der mittleren Linie. */
  x: number;
  y: number;
  /** Alle Punkte als x, y, x, y …, in Zwischenräumen vom Anfang aus. */
  punkte: number[];
}
/** `takte` beschreibt, wie die Takte aussahen, als die Striche entstanden. */
export interface Notizen { takte: string[]; striche: Strich[] }

/** Strichdicke auf dem Blatt in Punkt. */
export const DICKE = 1.5;
const rund = (n: number) => Math.round(n * 100) / 100;

// ---------- Ort auf dem Blatt ----------

const ort = (blatt: Blatt, takt: number) => {
  const z = blatt.zeilen.find(({ zeile }) => takt >= zeile.ersterTakt && takt < zeile.ersterTakt + zeile.takte);
  if (!z) return null;
  const [links, rechts] = z.zeile.grenzen.slice(takt - z.zeile.ersterTakt);
  return { links: RAND + links * blatt.punkte, breite: (rechts - links) * blatt.punkte, mitte: z.y - z.zeile.oben * blatt.punkte };
};

/** Macht aus Punkten auf dem Blatt einen Strich am nächsten Takt. `bei` ist der Takt des Strichs kurz davor, damit ein Wort zusammenbleibt. */
export function verankere(blatt: Blatt, farbe: Farbe, punkte: number[], bei?: number): Strich {
  const [x, y] = punkte;
  const { zeile } = blatt.zeilen.findLast((z) => z.y <= y) ?? blatt.zeilen[0];
  const imTakt = zeile.grenzen.slice(1, -1).filter((g) => RAND + g * blatt.punkte <= x).length;
  const takt = bei && ort(blatt, bei) ? bei : zeile.ersterTakt + imTakt;
  const o = ort(blatt, takt)!;
  const kurz: number[] = [];
  for (let i = 0; i < punkte.length; i += 2) {
    const [px, py] = [(punkte[i] - x) / blatt.punkte, (punkte[i + 1] - y) / blatt.punkte];
    // Was enger liegt, sieht man nicht. Der letzte Punkt bleibt immer.
    if (kurz.length && i < punkte.length - 2 && Math.hypot(px - kurz.at(-2)!, py - kurz.at(-1)!) < 0.12) continue;
    kurz.push(rund(px), rund(py));
  }
  return { id: crypto.randomUUID(), farbe, takt, x: Math.round(((x - o.links) / o.breite) * 1e4) / 1e4, y: rund((y - o.mitte) / blatt.punkte), punkte: kurz };
}

/** Die Punkte eines Strichs auf diesem Blatt, oder null, wenn sein Takt anderswo steht. */
export function lage(blatt: Blatt, s: Strich): number[] | null {
  const o = ort(blatt, s.takt);
  if (!o) return null;
  const [x, y] = [o.links + s.x * o.breite, o.mitte + s.y * blatt.punkte];
  return s.punkte.map((p, i) => (i % 2 ? y : x) + p * blatt.punkte);
}

/** Runde Linie durch die Punkte. Ein einzelner Punkt gibt einen Tupfer. */
export function linie(p: number[]): string {
  const z = (i: number) => `${rund(p[i])} ${rund(p[i + 1])}`;
  if (p.length < 4) return `M${z(0)}h.01`;
  let d = `M${z(0)}`;
  for (let i = 2; i < p.length - 2; i += 2) d += `Q${z(i)} ${rund((p[i] + p[i + 2]) / 2)} ${rund((p[i + 1] + p[i + 3]) / 2)}`;
  return `${d}L${z(p.length - 2)}`;
}

/** Ob der Radierer mit diesem Radius den Strich berührt. */
export function beruehrt(p: number[], x: number, y: number, radius: number): boolean {
  for (let i = 0; i < p.length; i += 2) {
    const [ax, ay] = [p[i], p[i + 1]], [bx, by] = [p[i + 2] ?? ax, p[i + 3] ?? ay];
    const laenge = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = laenge ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / laenge)) : 0;
    if (Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)) <= radius) return true;
  }
  return false;
}

// ---------- Wenn sich der Song geändert hat ----------

/** Pro Takt eine kurze Kennung seines Inhalts. */
export function taktspuren(beat: Beat): string[] {
  const proTakt = Map.groupBy(beat.noten, (n) => n.takt);
  return beat.taktarten.map((art, i) => {
    const takt = i + 1;
    const noten = (proTakt.get(takt) ?? []).map(({ takt: _, ...n }) => JSON.stringify(Object.entries(n).sort())).sort();
    const { takt: _, ...angabe } = angabeBei(beat, takt) ?? { takt };
    const zeichen = beat.wiederholungen.filter((w) => w.takt === takt).map((w) => w.takte);
    let h = 0x811c9dc5;
    for (const c of JSON.stringify([art, noten, Object.entries(angabe).sort(), zeichen])) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193);
    return (h >>> 0).toString(36);
  });
}

/** Paare gleicher Takte in gleicher Reihenfolge, möglichst viele. Anfang und Ende zählen zuerst, sonst wären leere Takte mehrdeutig. */
function paare(alt: string[], neu: string[]): [number, number][] {
  let vorn = 0, hinten = 0;
  while (vorn < Math.min(alt.length, neu.length) && alt[vorn] === neu[vorn]) vorn++;
  while (hinten < Math.min(alt.length, neu.length) - vorn && alt.at(-1 - hinten) === neu.at(-1 - hinten)) hinten++;
  const a = alt.slice(vorn, alt.length - hinten), b = neu.slice(vorn, neu.length - hinten);
  const l = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) l[i][j] = a[i] === b[j] ? l[i + 1][j + 1] + 1 : Math.max(l[i + 1][j], l[i][j + 1]);
  const raus: [number, number][] = Array.from({ length: vorn }, (_, i) => [i, i]);
  for (let i = 0, j = 0; i < a.length && j < b.length; ) {
    if (a[i] === b[j]) raus.push([vorn + i++, vorn + j++]);
    else if (l[i + 1][j] >= l[i][j + 1]) i++;
    else j++;
  }
  for (let k = hinten; k > 0; k--) raus.push([alt.length - k, neu.length - k]);
  return raus;
}
/** 1 = lauter gleiche Takte. */
export const aehnlichkeit = (alt: string[], neu: string[]) => paare(alt, neu).length / Math.max(alt.length, neu.length, 1);

/** Hängt die Striche an dieselben Takte im geänderten Song. Geänderte Takte behalten ihre, gelöschte geben sie dem Nachbarn. */
export function gleicheAb({ takte, striche }: Notizen, neu: string[]): Notizen {
  if (takte.length === neu.length && takte.every((t, i) => t === neu[i])) return { takte, striche };
  const fest = [[-1, -1], ...paare(takte, neu), [takte.length, neu.length]];
  const ziel = (i: number) => {
    const k = fest.findLastIndex(([a]) => a <= i);
    const [a, b] = fest[k];
    if (a === i) return b;
    const platz = fest[k + 1][1] - b - 1;
    return Math.max(0, Math.min(neu.length - 1, platz ? b + Math.min(i - a, platz) : b));
  };
  return { takte: neu, striche: striche.map((s) => ({ ...s, takt: ziel(s.takt - 1) + 1 })) };
}

// ---------- Datei zum Sichern ----------

const ART = 'drum-notebook-notizen';
export const schreibeSicherung = (songs: Record<string, Notizen>) => JSON.stringify({ art: ART, format: 1, songs });
export function leseSicherung(text: string): Record<string, Notizen> {
  let roh;
  try { roh = JSON.parse(text); } catch { /* unten */ }
  if (roh?.art !== ART || typeof roh.songs !== 'object' || !roh.songs) throw new Error('Das ist keine gesicherte Datei mit Notizen');
  if (roh.format !== 1) throw new Error('Diese Datei stammt aus einer neueren Version');
  const zahl = (n: unknown) => typeof n === 'number' && Number.isFinite(n);
  for (const n of Object.values<Notizen>(roh.songs)) {
    const gut = Array.isArray(n?.takte) && n.takte.every((t) => typeof t === 'string') && Array.isArray(n.striche) && n.striche.every((s) =>
      typeof s?.id === 'string' && Object.hasOwn(FARBEN, s.farbe) && Number.isInteger(s.takt) && s.takt >= 1 && zahl(s.x) && zahl(s.y)
      && Array.isArray(s.punkte) && s.punkte.length >= 2 && s.punkte.length % 2 === 0 && s.punkte.every(zahl));
    if (!gut) throw new Error('Die Datei mit den Notizen ist beschädigt');
  }
  return roh.songs;
}
/** Nimmt die gesicherten Striche dazu. Was schon da ist, bleibt. */
export function fuegeZusammen(da: Notizen | undefined, dazu: Notizen): Notizen {
  if (!da) return dazu;
  const ids = new Set(da.striche.map((s) => s.id));
  return { ...da, striche: [...da.striche, ...gleicheAb(dazu, da.takte).striche.filter((s) => !ids.has(s.id))] };
}
