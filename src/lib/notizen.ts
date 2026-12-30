import { A4, RAND, type Blatt } from './blatt.ts';
import { angabeBei, leseBeat, type Beat } from './modell.ts';

// Handschrift auf den Blättern. Eine Notiz ist ein Ganzes aus mehreren Zügen und kennt alle Takte, die sie berührt.
// Wird der Song geändert, steht sie danach entweder genau richtig oder gar nicht auf den Noten, sondern unter «zu prüfen».
// Sie wird nie verformt, und es wird nie geraten.

export const FARBEN = { rot: '#d0021b', blau: '#1257c4', schwarz: '#111111' } as const;
export type Farbe = keyof typeof FARBEN;
/** Ein Zug mit dem Stift: x, y, x, y … in Punkt. */
export interface Zug { farbe: Farbe; punkte: number[] }
/** Ein berührter Takt: linker Taktstrich, mittlere Linie und Breite, in Punkt vom Ursprung der Notiz aus. */
interface Bezug { takt: number; x: number; y: number; breite: number }
export interface Notiz {
  id: string;
  /** Vom Ursprung aus. Das ist der linke Taktstrich des ersten Takts auf der mittleren Linie, ohne Takte die Blattecke. */
  zuege: Zug[];
  /** Leer: Die Notiz steht beim Titel und gehört zum ganzen Song. */
  takte: Bezug[];
  /** Passt nicht mehr sicher. `fassung` ist der Song, zu dem sie geschrieben wurde, `takt` der nächste heutige Takt. */
  pruefen?: { fassung: string; takt: number };
}
export interface Notizen {
  format: 2;
  /** Der Song, zu dem die Notizen passen, als Datei. */
  beat: string;
  spuren: string[];
  notizen: Notiz[];
  /** Frühere Stände des Songs, solange eine Notiz sie zum Prüfen braucht. */
  fassungen: Record<string, string>;
}
/** Wo der Ursprung einer Notiz liegt, `nr` ist das Blatt im Song. */
export interface Stelle { nr: number; x: number; y: number }

/** Strichdicke auf dem Blatt in Punkt. */
export const DICKE = 1.5;
/** So viele Punkte dürfen Takte einer Notiz auseinanderrücken, ohne dass man es sieht. */
const SPIEL = { x: 6, y: 8 };
const rund = (n: number) => Math.round(n * 100) / 100;

// ---------- Takte auf den Blättern ----------

interface Feld { takt: number; nr: number; links: number; rechts: number; mitte: number; oben: number; punkte: number }
export type Felder = Map<number, Feld>;
export function felder(seiten: Blatt[]): Felder {
  const raus: Felder = new Map();
  seiten.forEach(({ zeilen, punkte }, nr) => zeilen.forEach(({ zeile, y }) => zeile.grenzen.slice(0, -1).forEach((g, i) => {
    const takt = zeile.ersterTakt + i;
    raus.set(takt, { takt, nr, links: RAND + g * punkte, rechts: RAND + zeile.grenzen[i + 1] * punkte, mitte: y - zeile.oben * punkte, oben: y, punkte });
  })));
  return raus;
}

/** Die Takte unter der Tinte. Was nur zwischen den Zeilen steht, gehört zur Zeile darunter. */
function beruehrte(f: Felder, nr: number, zuege: Zug[]): Feld[] {
  const zeilen = [...Map.groupBy([...f.values()].filter((x) => x.nr === nr), (x) => x.oben).values()];
  const imTakt = (zeile: Feld[], x: number) => zeile.findLast((t) => t.links <= x) ?? zeile[0];
  const sicher = new Map<Feld, number>(), daneben = new Map<Feld, number>();
  const zaehle = (m: Map<Feld, number>, t: Feld) => m.set(t, (m.get(t) ?? 0) + 1);
  let oben = 0, alle = 0;
  for (const { punkte } of zuege) for (const [x, y] of dicht(punkte)) {
    alle++;
    if (nr === 0 && y < zeilen[0][0].oben) { oben++; continue; }
    const zeile = zeilen.find(([t]) => y >= t.mitte - 5 * t.punkte && y <= t.mitte + 3 * t.punkte);
    if (zeile) zaehle(sicher, imTakt(zeile, x));
    else zaehle(daneben, imTakt(zeilen.findLast(([t]) => t.oben <= y) ?? zeilen[0], x));
  }
  if (oben === alle) return [];
  // Ein Wort über den Noten, das den nächsten Takt nur streift, gehört nicht zu ihm.
  const gemeint = sicher.size ? [...sicher.keys()] : [...daneben].filter(([, n]) => n >= alle * 0.08).map(([t]) => t);
  return (gemeint.length ? gemeint : [...daneben.keys()]).sort((a, b) => a.takt - b.takt);
}
/** Alle paar Punkte einer, auch mitten in einem schnellen Zug. */
function dicht(p: number[]): [number, number][] {
  const raus: [number, number][] = [[p[0], p[1]]];
  for (let i = 2; i < p.length; i += 2) {
    const [ax, ay, bx, by] = [p[i - 2], p[i - 1], p[i], p[i + 1]], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 2));
    for (let k = 1; k <= n; k++) raus.push([ax + ((bx - ax) * k) / n, ay + ((by - ay) * k) / n]);
  }
  return raus;
}

/** Macht aus Zügen auf einem Blatt eine Notiz. Die Punkte zählen von der Blattecke aus. */
export function fasse(f: Felder, nr: number, zuege: Zug[], id: string = crypto.randomUUID()): Notiz {
  const takte = beruehrte(f, nr, zuege);
  const [x0, y0] = takte.length ? [takte[0].links, takte[0].mitte] : [0, 0];
  return { id, zuege: verschiebe(zuege, -x0, -y0), takte: takte.map((t) => ({ takt: t.takt, x: rund(t.links - x0), y: rund(t.mitte - y0), breite: rund(t.rechts - t.links) })) };
}
export const verschiebe = (zuege: Zug[], dx: number, dy: number): Zug[] => zuege.map((z) => ({ ...z, punkte: z.punkte.map((p, i) => rund(p + (i % 2 ? dy : dx))) }));

/** Lässt Punkte weg, die so eng liegen, dass man sie nicht sieht. Der letzte bleibt immer. */
export function duenneAus(p: number[]): number[] {
  const raus = [p[0], p[1]];
  for (let i = 2; i < p.length; i += 2) if (i === p.length - 2 || Math.hypot(p[i] - raus.at(-2)!, p[i + 1] - raus.at(-1)!) >= 0.4) raus.push(p[i], p[i + 1]);
  return raus.map(rund);
}

export function kasten(zuege: Zug[]) {
  const [x, y] = [0, 1].map((k) => zuege.flatMap((z) => z.punkte.filter((_, i) => i % 2 === k)));
  return { x1: Math.min(...x), x2: Math.max(...x), y1: Math.min(...y), y2: Math.max(...y) };
}
/** Ob ein neuer Zug so nahe liegt, dass er zur selben Notiz gehört. */
export function nahe(a: Zug[], b: Zug[], abstand: number): boolean {
  const [k, l] = [kasten(a), kasten(b)];
  return Math.max(k.x1 - l.x2, l.x1 - k.x2, 0) <= abstand && Math.max(k.y1 - l.y2, l.y1 - k.y2, 0) <= abstand;
}

/** Wo die Notiz hingehört, oder null, wenn ihre Takte nicht mehr gleich zueinander stehen. `nach` nennt den heutigen Takt. */
export function platziere(n: Notiz, f: Felder, nach: (takt: number) => number | null = (t) => t): Stelle | null {
  if (!n.takte.length) return { nr: 0, x: 0, y: 0 };
  const paare: [Bezug, Feld][] = [];
  for (const b of n.takte) {
    const feld = f.get(nach(b.takt) ?? 0);
    if (!feld) return null;
    paare.push([b, feld]);
  }
  const { nr } = paare[0][1];
  if (paare.some(([, feld]) => feld.nr !== nr)) return null;
  if (paare.length === 1) {
    // Wird der Takt breiter oder schmaler, bleibt die Notiz auf demselben Schlag.
    const [[b, feld]] = paare, { x1, x2 } = kasten(n.zuege);
    const anteil = Math.max(0, Math.min(1, ((x1 + x2) / 2 - b.x) / b.breite));
    return { nr, x: feld.links - b.x + anteil * (feld.rechts - feld.links - b.breite), y: feld.mitte - b.y };
  }
  const mitte = (werte: number[], spiel: number) => {
    const [a, b] = [Math.min(...werte), Math.max(...werte)];
    return b - a <= spiel ? (a + b) / 2 : null;
  };
  const x = mitte(paare.flatMap(([b, feld]) => [feld.links - b.x, feld.rechts - b.x - b.breite]), SPIEL.x);
  const y = mitte(paare.map(([b, feld]) => feld.mitte - b.y), SPIEL.y);
  return x === null || y === null ? null : { nr, x, y };
}

// ---------- Zeichnen ----------

/** Runde Linie durch die Punkte. Ein einzelner Punkt gibt einen Tupfer. */
export function linie(p: number[]): string {
  const z = (i: number) => `${rund(p[i])} ${rund(p[i + 1])}`;
  if (p.length < 4) return `M${z(0)}h.01`;
  let d = `M${z(0)}`;
  for (let i = 2; i < p.length - 2; i += 2) d += `Q${z(i)} ${rund((p[i] + p[i + 2]) / 2)} ${rund((p[i + 1] + p[i + 3]) / 2)}`;
  return `${d}L${z(p.length - 2)}`;
}

/** Ob der Radierer mit diesem Radius den Zug berührt. */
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

const kennung = (t: string) => {
  let h = 0x811c9dc5;
  for (const c of t) h = Math.imul(h ^ c.codePointAt(0)!, 0x01000193);
  return (h >>> 0).toString(36);
};
/** Pro Takt eine kurze Kennung seines Inhalts. */
export function taktspuren(beat: Beat): string[] {
  const proTakt = Map.groupBy(beat.noten, (n) => n.takt);
  return beat.taktarten.map((art, i) => {
    const takt = i + 1;
    const noten = (proTakt.get(takt) ?? []).map(({ takt: _, ...n }) => JSON.stringify(Object.entries(n).sort())).sort();
    const { takt: _, ...angabe } = angabeBei(beat, takt) ?? { takt };
    return kennung(JSON.stringify([art, noten, Object.entries(angabe).sort(), beat.wiederholungen.filter((w) => w.takt === takt).map((w) => w.takte)]));
  });
}

/** Paare gleicher Takte in gleicher Reihenfolge, möglichst viele, im Zweifel möglichst weit vorne. */
function paare(alt: string[], neu: string[]): [number, number][] {
  const l = Array.from({ length: alt.length + 1 }, () => new Uint16Array(neu.length + 1));
  for (let i = alt.length - 1; i >= 0; i--) for (let j = neu.length - 1; j >= 0; j--) l[i][j] = alt[i] === neu[j] ? l[i + 1][j + 1] + 1 : Math.max(l[i + 1][j], l[i][j + 1]);
  const raus: [number, number][] = [];
  for (let i = 0, j = 0; i < alt.length && j < neu.length; ) {
    if (alt[i] === neu[j]) raus.push([i++, j++]);
    else if (l[i][j + 1] >= l[i + 1][j]) j++;
    else i++;
  }
  return raus;
}
/** 1 = lauter gleiche Takte. */
export const aehnlichkeit = (alt: string[], neu: string[]) => paare(alt, neu).length / Math.max(alt.length, neu.length, 1);

/** Geänderte Takte zählen als dieselben, wenn zwischen zwei gleichen gleich viele stehen wie vorher. */
function karte(alt: string[], neu: string[]): (number | null)[] {
  const raus: (number | null)[] = Array(alt.length).fill(null);
  let [i, j] = [-1, -1];
  for (const [a, b] of [...paare(alt, neu), [alt.length, neu.length]]) {
    if (a - i === b - j) for (let k = 1; k < a - i; k++) raus[i + k] = j + k;
    if (a < alt.length) raus[a] = b;
    [i, j] = [a, b];
  }
  return raus;
}
/**
 * Welcher alte Takt heute welcher ist, beide ab 0. Null heisst gelöscht oder nicht eindeutig: Kommt zu vier gleichen Takten ein
 * fünfter, weiss niemand, welcher neu ist. Darum wird von vorne und von hinten verglichen, und nur was beide Male gleich ist, gilt.
 */
export function abgleich(alt: string[], neu: string[]): (number | null)[] {
  const vor = karte(alt, neu);
  const rueck = karte(alt.toReversed(), neu.toReversed()).toReversed().map((j) => (j === null ? null : neu.length - 1 - j));
  return vor.map((j, i) => (j === rueck[i] ? j : null));
}

export const leer = (beat: string, spuren: string[]): Notizen => ({ format: 2, beat, spuren, notizen: [], fassungen: {} });

/** Bringt die Notizen auf den heutigen Song. Was nicht sicher passt, kommt unter «zu prüfen», und wieder zurück, sobald es passt. */
export function aktualisiere(da: Notizen, beat: string, spuren: string[], f: Felder): Notizen {
  const fassungen: Record<string, string> = {};
  const vergleiche = new Map<string, (number | null)[]>();
  const vergleich = (roh: string, alt?: string[]) => {
    let v = vergleiche.get(roh);
    if (!v) vergleiche.set(roh, (v = abgleich(alt ?? taktspuren(leseBeat(JSON.parse(roh))), spuren)));
    return v;
  };
  const notizen = da.notizen.map((n): Notiz => {
    const roh = n.pruefen ? da.fassungen[n.pruefen.fassung] : da.beat;
    const v = vergleich(roh, n.pruefen ? undefined : da.spuren);
    const nach = (t: number) => { const j = v[t - 1] ?? null; return j === null ? null : j + 1; };
    const ort = platziere(n, f, nach);
    if (!ort) {
      const fassung = kennung(roh);
      fassungen[fassung] = roh;
      const erster = n.takte[0].takt;
      let takt = n.takte.map((b) => nach(b.takt)).find((t) => t !== null) ?? null;
      for (let t = erster - 1; takt === null && t > 0; t--) takt = nach(t);
      return { ...n, pruefen: { fassung, takt: takt ?? 1 } };
    }
    if (!n.takte.length) return n;
    // Ab jetzt gelten die heutigen Takte, sonst wüchse der Unterschied mit jeder Änderung.
    const heute = n.takte.map((b) => f.get(nach(b.takt)!)!), [x0, y0] = [heute[0].links, heute[0].mitte];
    return {
      id: n.id, zuege: verschiebe(n.zuege, ort.x - x0, ort.y - y0),
      takte: heute.map((t) => ({ takt: t.takt, x: rund(t.links - x0), y: rund(t.mitte - y0), breite: rund(t.rechts - t.links) })),
    };
  });
  return { format: 2, beat, spuren, notizen, fassungen };
}

/** Der Ausschnitt des alten Blatts mit der Notiz und ihren Takten, in Punkt. */
export function ausschnitt(n: Notiz, f: Felder): Stelle & { ax: number; ay: number; breite: number; hoehe: number } {
  const erster = f.get(n.takte[0]?.takt ?? 1)!;
  const ort = platziere(n, f) ?? { nr: erster.nr, x: erster.links, y: erster.mitte };
  const k = kasten(verschiebe(n.zuege, ort.x, ort.y));
  const takte = n.takte.map((b) => f.get(b.takt)!).filter((t) => t?.nr === ort.nr);
  const ax = Math.max(0, Math.min(k.x1, ...takte.map((t) => t.links)) - 10), ay = Math.max(0, Math.min(k.y1, ...takte.map((t) => t.oben)) - 8);
  const bx = Math.min(A4.breite, Math.max(k.x2, ...takte.map((t) => t.rechts)) + 10), by = Math.min(A4.hoehe, Math.max(k.y2, ...takte.map((t) => t.mitte + 4 * t.punkte)) + 8);
  return { ...ort, ax, ay, breite: bx - ax, hoehe: by - ay };
}

// ---------- Aus Version 0.22.0 ----------

/** Damals hing jeder Strich einzeln an einem Takt. */
export interface Alt { takte: string[]; striche: { id: string; farbe: Farbe; takt: number; x: number; y: number; punkte: number[] }[] }
export const istAlt = (n: Notizen | Alt): n is Alt => 'striche' in n;
export function uebernimm({ takte, striche }: Alt, beat: string, spuren: string[], f: Felder): Notizen {
  const gruppen: { nr: number; zuege: Zug[] }[] = [], v = abgleich(takte, spuren);
  for (const s of striche) {
    // Die alten Noten sind nicht gespeichert, zum Prüfen gäbe es nichts zu zeigen. Ein gelöschter Takt gibt an den Nachbarn ab.
    const feld = f.get(Math.min((v[s.takt - 1] ?? s.takt - 1) + 1, f.size))!;
    const [x, y] = [feld.links + s.x * (feld.rechts - feld.links), feld.mitte + s.y * feld.punkte];
    const zug: Zug = { farbe: s.farbe, punkte: s.punkte.map((p, i) => (i % 2 ? y : x) + p * feld.punkte) };
    const gruppe = gruppen.find((g) => g.nr === feld.nr && nahe(g.zuege, [zug], 12));
    if (gruppe) gruppe.zuege.push(zug); else gruppen.push({ nr: feld.nr, zuege: [zug] });
  }
  return { ...leer(beat, spuren), notizen: gruppen.map((g) => fasse(f, g.nr, g.zuege)) };
}

// ---------- Datei zum Sichern ----------

const ART = 'drum-notebook-notizen';
export const schreibeSicherung = (songs: Record<string, Notizen | Alt>) => JSON.stringify({ art: ART, format: 2, songs });
export function leseSicherung(text: string): Record<string, Notizen | Alt> {
  let roh;
  try { roh = JSON.parse(text); } catch { /* unten */ }
  if (roh?.art !== ART || typeof roh.songs !== 'object' || !roh.songs) throw new Error('Das ist keine gesicherte Datei mit Notizen');
  if (roh.format !== 1 && roh.format !== 2) throw new Error('Diese Datei stammt aus einer neueren Version');
  const zahlen = (...n: unknown[]) => n.every((z) => typeof z === 'number' && Number.isFinite(z));
  const zug = (z: Zug) => Object.hasOwn(FARBEN, z.farbe) && Array.isArray(z.punkte) && z.punkte.length >= 2 && z.punkte.length % 2 === 0 && zahlen(...z.punkte);
  const takt = (t: unknown) => Number.isInteger(t) && (t as number) >= 1;
  const texte = (t: unknown) => Array.isArray(t) && t.every((x) => typeof x === 'string');
  for (const n of Object.values<Notizen | Alt>(roh.songs)) {
    let gut = false;
    try {
      gut = istAlt(n)
        ? texte(n.takte) && n.striche.every((s) => typeof s.id === 'string' && zug(s) && takt(s.takt) && zahlen(s.x, s.y))
        : n.format === 2 && texte(n.spuren) && !!leseBeat(JSON.parse(n.beat)) && Object.values(n.fassungen).every((b) => leseBeat(JSON.parse(b)))
          && n.notizen.every((m) => typeof m.id === 'string' && m.zuege.length > 0 && m.zuege.every(zug) && m.takte.every((b) => takt(b.takt) && zahlen(b.x, b.y, b.breite))
            && (!m.pruefen || (Object.hasOwn(n.fassungen, m.pruefen.fassung) && takt(m.pruefen.takt))));
    } catch { /* fehlt etwas, ist sie nicht gut */ }
    if (!gut) throw new Error('Die Datei mit den Notizen ist beschädigt');
  }
  return roh.songs;
}
/** Nimmt die gesicherten Notizen dazu. Was schon da ist, bleibt. Beim nächsten Öffnen kommt jede an ihren Platz oder unter «zu prüfen». */
export function fuegeZusammen(da: Notizen | Alt | undefined, dazu: Notizen | Alt): Notizen | Alt {
  if (!da) return dazu;
  if (istAlt(da) || istAlt(dazu)) throw new Error('Diese Sicherung ist älter als deine Notizen. Öffne den Song zuerst einmal gross.');
  const ids = new Set(da.notizen.map((n) => n.id)), fassung = kennung(dazu.beat);
  const neue = dazu.notizen.filter((n) => !ids.has(n.id)).map((n) => (n.pruefen ? n : { ...n, pruefen: { fassung, takt: n.takte[0]?.takt ?? 1 } }));
  return { ...da, notizen: [...da.notizen, ...neue], fassungen: { ...dazu.fassungen, [fassung]: dazu.beat, ...da.fassungen } };
}
