import { taktnummern } from './ablauf.ts';
import { ordne } from './bearbeiten.ts';
import { LINIE_MAX, neuerBeat, SPRUENGE, TEMPO, type Beat, type Instrument, type Key, type Kopf, type Note, type Sprung, type Taktangabe, type Wiederholung } from './modell.ts';
import { ausSchrift, erkenne, istNotenschrift, type Zeichen } from './notenformen.ts';
import type { Buchstabe, Form, Kasten, Punkt, Seite } from './pdflesen.ts';
import { loese, type Anker, type Ereignis } from './rhythmus.ts';
import { taktLaenge, wunschLaenge, type Taktart } from './zeit.ts';

// Macht aus den Formen eines PDFs (oder Bildes) einen Song. Alle Vergleiche laufen in Zwischenräumen (g), damit die
// Grösse der Noten egal ist.

export interface Ergebnis {
  beat: Beat;
  /** Takte, deren Rhythmus nicht aufgeht. */
  unsicher: number[];
  /** Angaben aus dem Titel, soweit gefunden. */
  titel: string; interpret: string; drummer: string; tempo?: number;
  /** Instrumente, die es im Haupt-Key so nicht gibt. */
  neu: Instrument[];
}

interface Strecke { x1: number; x2: number; y: number; dicke: number }
interface Saeule { x: number; y1: number; y2: number; dicke: number }
interface Balken { x1: number; x2: number; y1: number; y2: number; dicke: number }
interface System { x1: number; x2: number; oben: number; unten: number; g: number; von: number; bis: number }
interface Teile { waag: Strecke[]; senk: Saeule[]; schraeg: Balken[]; formen: Form[]; schnitte: Kasten[] }

const mitteX = (k: Kasten) => (k.x1 + k.x2) / 2;
const mitteY = (k: Kasten) => (k.y1 + k.y2) / 2;

/** Die Ecken eines Rings ohne Punkte, die auf einer Geraden liegen. */
function ecken(ring: Punkt[]): Punkt[] {
  const r = ring.filter((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.02; });
  return r.filter((p, i) => {
    const a = r[(i + r.length - 1) % r.length], b = r[(i + 1) % r.length];
    return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) > 0.02 * Math.hypot(b[0] - a[0], b[1] - a[1]);
  });
}

/** Trennt Linien, Hälse und Balken von den Zeichen. */
function zerlege(seite: Seite): Teile {
  const t: Teile = { waag: [], senk: [], schraeg: [], formen: [], schnitte: [] };
  const strich = ([x1, y1]: Punkt, [x2, y2]: Punkt, dicke: number) => {
    const [dx, dy] = [Math.abs(x2 - x1), Math.abs(y2 - y1)];
    if (dx >= dy * 20 && dicke < 1.6) t.waag.push({ x1: Math.min(x1, x2), x2: Math.max(x1, x2), y: (y1 + y2) / 2, dicke });
    else if (dy >= dx * 20) t.senk.push({ x: (x1 + x2) / 2, y1: Math.min(y1, y2), y2: Math.max(y1, y2), dicke });
    else if (dx > dy && dicke >= 1.6) { const [a, b] = x1 < x2 ? [y1, y2] : [y2, y1]; t.schraeg.push({ x1: Math.min(x1, x2), x2: Math.max(x1, x2), y1: a, y2: b, dicke }); }
  };
  for (const f of seite.formen) {
    if (f.maske) { t.formen.push(f); continue; }
    if (!f.gefuellt) {
      const gerade = (r: Punkt[]) => r.every((p, i) => !i || Math.min(Math.abs(p[0] - r[i - 1][0]), Math.abs(p[1] - r[i - 1][1])) < 0.1 * Math.max(Math.abs(p[0] - r[i - 1][0]), Math.abs(p[1] - r[i - 1][1])));
      if (f.ringe.every((r) => r.length === 2 && !gerade(r)) && f.dicke < 1.6) t.schnitte.push(f);
      else if (f.ringe.every((r) => r.length <= 5 && (gerade(r) || f.dicke >= 1.6))) for (const r of f.ringe) for (let i = 1; i < r.length; i++) strich(r[i - 1], r[i], f.dicke);
      else t.formen.push(f);
      continue;
    }
    const vierecke = f.zeichen ? [] : f.ringe.map(ecken);
    if (!vierecke.length || !vierecke.every((e) => e.length === 4)) { t.formen.push(f); continue; }
    for (const e of vierecke) {
      const s = [...e].sort((a, b) => a[0] - b[0]);
      const [l, r] = [s.slice(0, 2), s.slice(2)];
      const [b, h] = [s[3][0] - s[0][0], Math.max(...e.map((p) => p[1])) - Math.min(...e.map((p) => p[1]))];
      const senkrecht = Math.abs(l[0][0] - l[1][0]) < 0.3 && Math.abs(r[0][0] - r[1][0]) < 0.3;
      if (!senkrecht) { t.formen.push(f); break; }
      if (h > b) { t.senk.push({ x: s[0][0] + b / 2, y1: Math.min(...e.map((p) => p[1])), y2: Math.max(...e.map((p) => p[1])), dicke: b }); continue; }
      const dicke = Math.abs(l[0][1] - l[1][1]);
      const [yl, yr] = [(l[0][1] + l[1][1]) / 2, (r[0][1] + r[1][1]) / 2];
      if (dicke < 1.2 && Math.abs(yl - yr) < 0.3) t.waag.push({ x1: s[0][0], x2: s[3][0], y: (yl + yr) / 2, dicke });
      else t.schraeg.push({ x1: s[0][0], x2: s[3][0], y1: yl, y2: yr, dicke });
    }
  }
  return t;
}

/** Fünf gleich weit entfernte, lange Linien sind ein Notensystem. */
function finde(waag: Strecke[], hoehe: number): System[] {
  const linien: Strecke[] = [];
  for (const s of [...waag].sort((a, b) => a.y - b.y || a.x1 - b.x1)) {
    const da = linien.find((l) => Math.abs(l.y - s.y) < 0.45 && s.x1 < l.x2 + 4 && s.x2 > l.x1 - 4);
    if (da) { da.x1 = Math.min(da.x1, s.x1); da.x2 = Math.max(da.x2, s.x2); } else linien.push({ ...s });
  }
  const lang = linien.filter((l) => l.x2 - l.x1 > 40).sort((a, b) => a.y - b.y);
  const systeme: System[] = [];
  const weg = new Set<Strecke>();
  for (const a of lang) {
    if (weg.has(a)) continue;
    const gleich = lang.filter((l) => !weg.has(l) && l.y > a.y + 2 && l.y < a.y + 90 && Math.abs(l.x1 - a.x1) < 12 && Math.abs(l.x2 - a.x2) < 12);
    for (const b of gleich) {
      const g = b.y - a.y;
      if (g > 20) break;
      const rest = [2, 3, 4].map((n) => gleich.find((l) => Math.abs(l.y - a.y - n * g) < 0.12 * g + 0.25));
      if (rest.some((r) => !r)) continue;
      [a, b, ...(rest as Strecke[])].forEach((l) => weg.add(l));
      systeme.push({ x1: a.x1, x2: a.x2, oben: a.y, unten: rest[2]!.y, g: (rest[2]!.y - a.y) / 4, von: 0, bis: 0 });
      break;
    }
  }
  systeme.sort((a, b) => a.oben - b.oben);
  systeme.forEach((s, i) => {
    s.von = i ? (systeme[i - 1].unten + s.oben) / 2 : Math.max(0, s.oben - 14 * s.g);
    s.bis = i + 1 < systeme.length ? (s.unten + systeme[i + 1].oben) / 2 : Math.min(hoehe, s.unten + 10 * s.g);
  });
  return systeme;
}

/** Steht auf dieser Seite überhaupt ein Notensystem? */
export const hatSystem = (seite: Seite) => finde(zerlege(seite).waag, seite.hoehe).length > 0;

interface Textstueck { text: string; x: number; x2: number; y: number; groesse: number }
/** Buchstaben zu Wörtern und Zeilen. Fett durch mehrfaches Drucken zählt nur einmal. */
export function texte(buchstaben: Buchstabe[]): Textstueck[] {
  const raus: Textstueck[] = [];
  const zeilen: Buchstabe[][] = [];
  for (const b of [...buchstaben].sort((a, c) => a.y - c.y)) {
    if (!b.text.trim() && b.text !== ' ') continue;
    const z = zeilen.find((q) => Math.abs(q[0].y - b.y) < 0.25 * b.groesse && Math.abs(q[0].groesse - b.groesse) < 0.3 * b.groesse && q[0].schrift === b.schrift);
    if (z) z.push(b); else zeilen.push([b]);
  }
  for (const z of zeilen) {
    z.sort((a, b) => a.x - b.x);
    let jetzt: Textstueck | null = null;
    let letzter: Buchstabe | null = null;
    for (const b of z) {
      if (b.text === ' ') continue;
      if (letzter && b.text === letzter.text && b.x - letzter.x < 0.12 * b.groesse) continue;
      const luecke = jetzt ? b.x - jetzt.x2 : 0;
      if (!jetzt || luecke > 1.1 * b.groesse) raus.push((jetzt = { text: b.text, x: b.x, x2: b.x + b.breite, y: b.y, groesse: b.groesse }));
      else { jetzt.text += (luecke > 0.12 * b.groesse ? ' ' : '') + b.text; jetzt.x2 = b.x + b.breite; }
      letzter = b;
    }
  }
  return raus;
}

interface Kopfform extends Kasten { zeichen: Zeichen & { art: 'kopf' }; linie: number; frei: boolean }
interface Klang extends Ereignis { koepfe: Kopfform[]; mitte: number; links: number; rechts: number; gruppe: number; wert: 'voll' | 'halb' | 'ganz' }
interface Taktbild {
  x1: number; x2: number; klaenge: Klang[]; zeichen: { z: Zeichen; k: Kasten }[]; ziffern: { zahl: number; x: number; y: number }[];
  zaehler: Anker[]; zaehlung: number[]; zaehlhoehe: number[]; faulenzer?: 1 | 2; angabe: Omit<Taktangabe, 'takt'>; taktart?: Taktart; leer: number; waag: Strecke[]; g: number; oben: number;
}

const NUR_ZAEHLEN = /^[\d\s+&eanduRLKH.,()>-]+$/;
const ABSCHNITT = /^(intro|vers|strophe|chorus|refrain|bridge|solo|outro|coda|fill|break|interlude|pre|post|hook|ending|teil|part|section|groove|verse|drum|instrumental|a|b|c|d)\b/i;

function sprungAus(text: string): Sprung | null {
  const t = text.replace(/[\s.]/g, '').toLowerCase();
  const m = (Object.entries(SPRUENGE) as [Sprung, string][]).find(([, w]) => t === w.replace(/[\s.]/g, '').toLowerCase());
  return m ? m[0] : null;
}

function liesSystem(s: System, t: Teile, seite: Seite, stuecke: Textstueck[]): Taktbild[] {
  const { g } = s;
  const mitte = (s.oben + s.unten) / 2;
  const drin = (y: number) => y >= s.von && y < s.bis;
  const senk = t.senk.filter((l) => l.x > s.x1 - g && l.x < s.x2 + g && l.y2 > s.von && l.y1 < s.bis);
  const waag = t.waag.filter((l) => drin(l.y));

  // Auf einem Bild gibt es keinen Text, nur Formen: Mehrere Buchstaben auf gleicher Höhe sind eine Zeile Text.
  const buchstaben = t.formen.filter((f) => f.maske && f.y2 < s.oben - 0.3 * g && f.y2 > s.von && f.y2 - f.y1 > 0.7 * g && f.y2 - f.y1 < 2.6 * g && f.x2 - f.x1 < 2.5 * g)
    .map((k) => { const art = erkenne(k, g)?.zeichen.art; return { k, fremd: !art || art === 'buchstabe' || art === 'ziffer' }; });
  const istText = (f: Form) => f.y2 < s.oben - 0.3 * g && buchstaben.filter(({ k, fremd }) => fremd && k !== f && Math.abs(k.y2 - f.y2) < 0.25 * g && Math.abs(mitteX(k) - mitteX(f)) < 6 * g).length >= 2;

  // ---------- Zeichen ----------
  const koepfe: Kopfform[] = [];
  const zeichen: { z: Zeichen; k: Kasten }[] = [];
  for (const f of t.formen) {
    if (!drin(mitteY(f)) || f.x2 < s.x1 - 2 * g || f.x1 > s.x2 + g) continue;
    // Normaler Text ist kein Notenzeichen, auch wenn ein «o» wie ein Kreis aussieht.
    const sicher = f.zeichen ? ausSchrift(f.zeichen, f.schrift ?? '') : null;
    if (f.zeichen && !sicher && f.schrift && !/repri|opus|music|noten|sonata|maestro|bravura|leland|emmentaler|petaluma|feta|gonville|mscore|jazz|broadway|helsinki|inkpen|font\d|^T\d|^F\d|^$/i.test(f.schrift)) continue;
    const z = f.erkannt ?? sicher ?? erkenne(f, g)?.zeichen;
    if (!z || (f.maske && z.art !== 'ziffer' && istText(f))) continue;
    const [b, h] = [(f.x2 - f.x1) / g, (f.y2 - f.y1) / g];
    if (z.art === 'kopf') {
      // Vorschlagsnoten sind kleiner als die anderen.
      if (h < 0.78 || b < 0.78 || h > 2.4) continue;
      // Weit über dem System steht nur noch die Note der Tempoangabe.
      const linie = Math.round((mitte - mitteY(f)) / (g / 2));
      if (Math.abs(linie) <= LINIE_MAX) koepfe.push({ ...f, zeichen: z, linie, frei: true });
    } else {
      // Halb offen: ein schräger Strich durch den Kreis.
      const halb = z.art === 'offen' && t.schnitte.some((q) => mitteX(q) > f.x1 && mitteX(q) < f.x2 && mitteY(q) > f.y1 && mitteY(q) < f.y2);
      zeichen.push({ z: halb ? { art: 'halboffen' } : z, k: f });
    }
  }

  // ---------- Hälse und Akkorde ----------
  const balken = t.schraeg.filter((b) => b.dicke > 0.28 * g && b.dicke < 0.95 * g && drin((b.y1 + b.y2) / 2));
  const klaenge: Klang[] = [];
  const haelse: { x: number; frei: number; hoch: boolean; klang: Klang; an: Set<number> }[] = [];
  const yBei = (b: Balken, x: number) => b.y1 + ((b.y2 - b.y1) * (Math.min(Math.max(x, b.x1), b.x2) - b.x1)) / Math.max(0.01, b.x2 - b.x1);
  for (const h of senk) {
    if (h.y2 - h.y1 < 1.3 * g || h.dicke > 0.35 * g) continue;
    const nahe = koepfe.filter((k) => k.frei && k.x1 - 0.3 * g < h.x && k.x2 + 0.3 * g > h.x && Math.min(Math.abs(k.x1 - h.x), Math.abs(k.x2 - h.x), Math.abs(mitteX(k) - h.x)) < 0.4 * g
      && mitteY(k) > h.y1 - 0.8 * g && mitteY(k) < h.y2 + 0.8 * g);
    // Am Hals nach oben sitzen die Köpfe links, am Hals nach unten rechts. Auf der anderen Seite steht nur ein
    // versetzter Kopf direkt daneben; sonst gehört er zur nächsten Note.
    const [linksDavon, rechtsDavon] = [nahe.filter((k) => mitteX(k) < h.x), nahe.filter((k) => mitteX(k) >= h.x)];
    const dazu = (eigene: Kopfform[], andere: Kopfform[]) => [...eigene, ...andere.filter((k) => eigene.some((e) => Math.abs(e.linie - k.linie) === 1)
      && !senk.some((l) => l !== h && Math.abs(l.x - (mitteX(k) > h.x ? k.x2 : k.x1)) < 0.3 * g && l.y1 < mitteY(k) + 0.6 * g && l.y2 > mitteY(k) - 0.6 * g))];
    const ragt = (l: Kopfform[], hoch: boolean) => (!l.length ? -Infinity : hoch ? Math.min(...l.map(mitteY)) - h.y1 : h.y2 - Math.max(...l.map(mitteY)));
    const dran = !linksDavon.length || !rechtsDavon.length ? nahe : ragt(linksDavon, true) >= ragt(rechtsDavon, false) ? dazu(linksDavon, rechtsDavon) : dazu(rechtsDavon, linksDavon);
    if (!dran.length) continue;
    const oben = Math.min(...dran.map(mitteY)), unten = Math.max(...dran.map(mitteY));
    const hoch = oben - h.y1 >= h.y2 - unten;
    // Ein Taktstrich, der zufällig neben einer Note steht, hat auf keiner Seite einen Hals übrig.
    if (Math.max(oben - h.y1, h.y2 - unten) < 1.2 * g) continue;
    dran.forEach((k) => (k.frei = false));
    const haupt = dran.filter((k) => (hoch ? k.x2 < h.x + 0.5 * g : k.x1 > h.x - 0.5 * g));
    const x = (haupt.length ? haupt : dran).reduce((m, k) => m + mitteX(k), 0) / (haupt.length || dran.length);
    const klang: Klang = { x, mitte: x, links: Math.min(...dran.map((k) => k.x1)), rechts: Math.max(...dran.map((k) => k.x2)), stimme: hoch ? 0 : 1, dauer: 48, koepfe: dran, gruppe: -1, wert: dran.some((k) => k.zeichen.wert === 'halb') ? 'halb' : 'voll' };
    klaenge.push(klang);
    haelse.push({ x: h.x, frei: hoch ? h.y1 : h.y2, hoch, klang, an: new Set() });
  }
  // Balken: am freien Ende zählen, wie viele auf der stärkeren Seite hängen.
  let gruppen = 0;
  for (const [i, b] of balken.entries()) {
    const an = haelse.filter((h) => h.x > b.x1 - 0.35 * g && h.x < b.x2 + 0.35 * g && Math.abs(yBei(b, h.x) - h.frei) < 3.6 * g
      && (h.hoch ? yBei(b, h.x) < Math.min(...h.klang.koepfe.map(mitteY)) - 0.6 * g : yBei(b, h.x) > Math.max(...h.klang.koepfe.map(mitteY)) + 0.6 * g));
    // Ein Strich quer durch einen einzelnen Hals ist ein Wirbelzeichen, kein Balken.
    if (!an.length || (an.length === 1 && b.x1 < an[0].x - 0.3 * g && b.x2 > an[0].x + 0.3 * g)) continue;
    an.forEach((h) => h.an.add(i));
    if (an.length < 2) continue;
    const alt = an.map((h) => h.klang.gruppe).find((n) => n >= 0) ?? gruppen++;
    for (const h of an) if (h.klang.gruppe !== alt) { const n = h.klang.gruppe; h.klang.gruppe = alt; if (n >= 0) klaenge.forEach((k) => { if (k.gruppe === n) k.gruppe = alt; }); }
  }
  for (const h of haelse) {
    const seite = (links: boolean) => {
      const hoehen = [...h.an].map((i) => balken[i]).filter((b) => (links ? b.x1 < h.x - 0.4 * g : b.x2 > h.x + 0.4 * g)).map((b) => yBei(b, h.x)).sort((a, c) => a - c);
      return hoehen.filter((y, i) => !i || y - hoehen[i - 1] > 0.35 * g).length;
    };
    let n = Math.max(seite(true), seite(false));
    if (!n) for (const { z, k } of zeichen) if (z.art === 'fahne' && Math.abs(k.x1 - h.x) < 0.45 * g && k.y1 < Math.max(h.frei, mitteY(k)) + g && Math.abs((h.hoch ? k.y1 : k.y2) - h.frei) < 1.3 * g) n += z.anzahl;
    h.klang.dauer = h.klang.wert === 'halb' && !n ? 96 : 48 / 2 ** n;
  }
  for (const k of koepfe) if (k.frei && k.zeichen.wert === 'ganz' && Math.abs(k.linie) <= LINIE_MAX) {
    const gleich = klaenge.find((q) => q.wert === 'ganz' && Math.abs(q.x - mitteX(k)) < 0.6 * g);
    k.frei = false;
    if (gleich) gleich.koepfe.push(k);
    else klaenge.push({ x: mitteX(k), mitte: mitteX(k), links: k.x1, rechts: k.x2, stimme: k.linie >= -1 ? 0 : 1, dauer: 192, koepfe: [k], gruppe: -1, wert: 'ganz' });
  }
  for (const { z, k } of zeichen) if (z.art === 'pause' && k.y1 > s.oben - 2 * g && k.y2 < s.unten + 2 * g) {
    const y = mitteY(k) - mitte;
    klaenge.push({ x: mitteX(k), mitte: mitteX(k), links: k.x1, rechts: k.x2, stimme: y < -1.4 * g ? 0 : y > 1.4 * g ? 1 : null, dauer: z.dauer, koepfe: [], gruppe: -1, wert: 'voll' });
  }
  // Halbe und ganze Pausen sind einfache Klötze, die an einer Linie hängen oder auf ihr stehen.
  let ganzePausen: number[] = [];
  const kloetze = [...balken.filter((_, i) => !haelse.some((h) => h.an.has(i))), ...t.formen.filter((f) => {
    const [b, h] = [(f.x2 - f.x1) / g, (f.y2 - f.y1) / g];
    return drin(mitteY(f)) && b > 0.9 && b < 1.9 && h > 0.35 && h < 0.8 && !koepfe.some((k) => k.x1 === f.x1 && k.y1 === f.y1);
  }).map((f) => ({ x1: f.x1, x2: f.x2, y1: mitteY(f), y2: mitteY(f), dicke: f.y2 - f.y1 }))];
  for (const b of kloetze) {
    if (b.x2 - b.x1 > 2 * g || b.x2 - b.x1 < 0.8 * g || Math.abs(b.y1 - b.y2) > 0.1 * g || b.y1 < s.oben - 0.2 * g || b.y1 > s.unten) continue;
    const lage = (((b.y1 - s.oben) / g) % 1 + 1) % 1;
    const x = (b.x1 + b.x2) / 2;
    if (lage < 0.5) ganzePausen.push(x);
    klaenge.push({ x, mitte: x, links: b.x1, rechts: b.x2, stimme: null, dauer: lage < 0.5 ? 192 : 96, koepfe: [], gruppe: -1, wert: 'voll' });
  }
  // Punkte rechts neben dem Kopf verlängern um die Hälfte.
  for (const { z, k } of zeichen) if (z.art === 'punkt') {
    const x = mitteX(k), y = mitteY(k);
    const zu = klaenge.filter((q) => x > q.rechts && x < q.rechts + 1.3 * g && (q.koepfe.length ? q.koepfe.some((c) => Math.abs(mitteY(c) - y) < 0.75 * g) : Math.abs(y - mitte) < 1.6 * g))
      .sort((a, b) => b.rechts - a.rechts)[0] as (Klang & { punkt?: true }) | undefined;
    if (zu && !zu.punkt) { zu.punkt = true; zu.dauer *= 1.5; }
  }

  // ---------- Takte ----------
  const striche = senk.filter((l) => Math.abs(l.y1 - s.oben) < 0.35 * g && Math.abs(l.y2 - s.unten) < 0.35 * g && l.dicke < 0.9 * g && !haelse.some((h) => Math.abs(h.x - l.x) < 0.05 * g))
    .sort((a, b) => a.x - b.x);
  const grenzen: { x1: number; x2: number; dick: boolean }[] = [];
  for (const l of striche) {
    const da = grenzen.at(-1);
    const dick = l.dicke > 0.3 * g;
    if (da && l.x - da.x2 < 1.3 * g) { da.x2 = l.x; da.dick ||= dick; } else grenzen.push({ x1: l.x, x2: l.x, dick });
  }
  const ziffern = zeichen.flatMap(({ z, k }) => (z.art === 'ziffer' ? [{ zahl: z.zahl, x: mitteX(k), y: mitteY(k), h: (k.y2 - k.y1) / g }] : []));
  // Taktart: zwei Zahlen übereinander im System.
  const taktarten: { x: number; art: Taktart; breite: number }[] = [];
  const imSystem = [
    ...ziffern.filter((z) => z.h > 1.4 && z.y > s.oben - 0.8 * g && z.y < s.unten + 0.8 * g),
    ...stuecke.filter((q) => /^\d{1,2}$/.test(q.text) && q.groesse > 1.8 * g && q.y > s.oben && q.y < s.unten + 1.2 * g).map((q) => ({ zahl: Number(q.text), x: (q.x + q.x2) / 2, y: q.y - 0.35 * q.groesse, h: 2 })),
  ].sort((a, b) => a.x - b.x);
  const reihe = (oben: boolean) => {
    const raus: { zahl: number; x: number; x2: number }[] = [];
    for (const z of imSystem.filter((q) => q.y < mitte === oben)) {
      const da = raus.at(-1);
      if (da && z.x - da.x2 < 0.5 * g) continue;
      if (da && z.x - da.x2 < 1.9 * g && da.zahl === 1) { da.zahl = da.zahl * 10 + z.zahl; da.x2 = z.x; } else raus.push({ zahl: z.zahl, x: z.x, x2: z.x });
    }
    return raus;
  };
  const nenner = reihe(false);
  for (const z of reihe(true)) {
    const n = nenner.find((q) => Math.abs((q.x + q.x2) / 2 - (z.x + z.x2) / 2) < 0.9 * g);
    if (n && [2, 4, 8, 16].includes(n.zahl) && z.zahl >= 1 && z.zahl <= 16) taktarten.push({ x: z.x, art: [z.zahl, n.zahl], breite: z.x2 - z.x });
  }
  const schluessel = zeichen.filter(({ z }) => z.art === 'schluessel').map(({ k }) => k.x2);
  const inhalt = [...klaenge.map((k) => k.links), ...zeichen.filter(({ z }) => z.art === 'faulenzer').map(({ k }) => k.x1)];
  const anfang = Math.max(s.x1, ...schluessel.filter((x) => x < s.x1 + 6 * g), ...taktarten.filter((q) => q.x < s.x1 + 9 * g && !inhalt.some((x) => x < q.x)).map((q) => q.x + g));
  const bilder: Taktbild[] = [];
  let links = anfang, dickLinks = false;
  const punkte = zeichen.filter(({ z, k }) => z.art === 'punkt' && Math.abs(Math.abs(mitteY(k) - mitte) - g / 2) < 0.3 * g).map(({ k }) => mitteX(k));
  const doppelpunkt = (x1: number, x2: number) => punkte.filter((x) => x > x1 && x < x2).length >= 2;
  const enden = grenzen.filter((q) => q.x1 > anfang + 1.2 * g);
  if (!enden.length || enden.at(-1)!.x2 < s.x2 - 3 * g) enden.push({ x1: s.x2, x2: s.x2, dick: false });
  const vorne = grenzen.find((q) => q.x1 <= anfang + 1.2 * g && q.x2 > s.x1 + g);
  if (vorne) { links = Math.max(links, vorne.x2); dickLinks = doppelpunkt(vorne.x2, vorne.x2 + 1.6 * g); }
  for (const e of enden) {
    const [x1, x2] = [links, e.x1];
    const bild: Taktbild = {
      x1, x2, g, oben: s.oben, klaenge: klaenge.filter((k) => k.mitte > x1 && k.mitte < x2), zeichen: zeichen.filter(({ k }) => mitteX(k) > x1 && mitteX(k) < x2),
      ziffern: ziffern.filter((z) => z.x > x1 && z.x < x2), zaehler: [], zaehlung: [], zaehlhoehe: [], angabe: {}, leer: 0, waag: waag.filter((w) => w.x1 < x2 && w.x2 > x1),
    };
    if (dickLinks) bild.angabe.anfang = true;
    if (doppelpunkt(e.x1 - 1.6 * g, e.x1)) bild.angabe.ende = 2;
    dickLinks = doppelpunkt(e.x2, e.x2 + 1.6 * g);
    const art = taktarten.find((q) => q.x > (bilder.length ? x1 : s.x1) && q.x < x2 && !bild.klaenge.some((k) => k.mitte < q.x));
    if (art) bild.taktart = art.art;
    links = e.x2;
    // Ein schmaler Rest nach dem letzten Strich ist kein Takt.
    if (x2 - x1 < 6.5 * g && !bild.klaenge.length && !bild.zeichen.some(({ z }) => z.art === 'faulenzer')) continue;
    bilder.push(bild);
  }

  // ---------- Faulenzer: das Zeichen für zwei Takte steht auf dem Strich dazwischen ----------
  for (const { z, k } of zeichen) if (z.art === 'faulenzer') {
    const x = mitteX(k);
    if (z.takte === 1) { const b = bilder.find((q) => x > q.x1 && x < q.x2); if (b && !b.klaenge.some((c) => c.koepfe.length)) b.faulenzer = 1; continue; }
    const i = bilder.findIndex((b, n) => Math.abs(b.x2 - x) < 2 * g && n + 1 < bilder.length);
    if (i >= 0) { bilder[i].faulenzer = 2; bilder[i + 1].leer = -1; continue; }
    const b = bilder.findIndex((q) => x > q.x1 && x < q.x2);
    if (b >= 0) { bilder[b].faulenzer = 2; bilder.splice(b + 1, 0, { ...bilder[b], klaenge: [], zeichen: [], ziffern: [], faulenzer: undefined, taktart: undefined, angabe: {}, leer: -1 }); }
  }
  for (const b of bilder) if (b.klaenge.every((k) => !k.koepfe.length) && b.klaenge.some((k) => ganzePausen.includes(k.x))) b.klaenge = [];

  // ---------- Zählzahlen, Triolenzahlen und Text ----------
  const zahlen = seite.buchstaben.filter((b) => b.y > s.von - g && b.y < s.oben - 0.5 * g && /^[1-9+eaundi&]$/.test(b.text) && b.x > s.x1);
  const nurDrei = (b: Buchstabe) => !zahlen.some((q) => Math.abs(q.y - b.y) < 0.6 * g && !/[36]/.test(q.text));
  const stueckBei = (b: Buchstabe) => stuecke.find((q) => Math.abs(q.y - b.y) < 0.1 * g && b.x >= q.x - 0.01 && b.x < q.x2);
  for (const b of zahlen) {
    const x = b.x + b.breite / 2;
    const bild = bilder.find((q) => x > q.x1 - 0.6 * g && x < q.x2);
    if (!bild || !NUR_ZAEHLEN.test(stueckBei(b)?.text ?? 'x')) continue;
    if (/[36]/.test(b.text) && nurDrei(b)) bild.ziffern.push({ zahl: Number(b.text), x, y: b.y - 0.35 * b.groesse });
    else { bild.zaehlung.push(x); if (/\d/.test(b.text)) bild.zaehler.push({ x, zeit: Number(b.text) - 1 }); }
  }
  // Sind Zahlen als Formen gezeichnet, gilt dasselbe: Eine Reihe mit 1, 2, 4 ist eine Zählung.
  for (const bild of bilder) {
    const reihen = bild.ziffern.filter((z) => z.y < s.oben - 0.2 * g && !/[36]/.test(String(z.zahl)));
    bild.ziffern = bild.ziffern.filter((z) => {
      if (z.y >= s.oben || !reihen.some((q) => Math.abs(q.y - z.y) < 0.4 * g)) return true;
      if (z.zahl) { bild.zaehler.push({ x: z.x, zeit: z.zahl - 1 }); bild.zaehlung.push(z.x); bild.zaehlhoehe.push(z.y); }
      return false;
    });
  }
  return bilder;
}

/** Name für ein Instrument, das der Haupt-Key so nicht kennt. */
const KOPFNAME: Record<Kopf, string> = { normal: 'Trommel', schraeg: 'Schräger Kopf', kreuz: 'Becken', kreis: 'Kreis', 'kreuz-kreis': 'Becken im Kreis', dreieck: 'Dreieck', 'dreieck-leer': 'Leeres Dreieck', raute: 'Raute', 'raute-leer': 'Leere Raute' };

export function erkenneSong(seiten: Seite[], key: Key): Ergebnis {
  const eigene: Key = { ...key, instrumente: [...key.instrumente] };
  const neu: Instrument[] = [];
  const instrument = (kopf: Kopf, linie: number, zeichen: 'offen' | 'halboffen' | null): string | null => {
    if (Math.abs(linie) > LINIE_MAX) return null;
    const passt = eigene.instrumente.filter((i) => i.linie === linie && i.kopf === kopf);
    const da = passt.find((i) => i.zeichen === zeichen);
    if (da) return da.id;
    const i: Instrument = { id: `pdf-${kopf}-${linie}${zeichen ? `-${zeichen}` : ''}`, name: `${passt[0]?.name ?? `${KOPFNAME[kopf]} (${linie})`}${zeichen ? (zeichen === 'offen' ? ', offen' : ', halb offen') : ''}`, linie, kopf, zeichen };
    eigene.instrumente.push(i);
    neu.push(i);
    return i.id;
  };

  const noten: Note[] = [], taktarten: Taktart[] = [], wiederholungen: Wiederholung[] = [], unsicher: number[] = [];
  const angaben = new Map<number, Omit<Taktangabe, 'takt'>>();
  const notizen: { takt: number; text: string }[] = [];
  let art: Taktart = [4, 4];
  let titel = '', interpret = '', drummer = '', tempo: number | undefined;
  const kopfzeilen = new Set<string>();
  let takt = 0;

  /** Liegen Köpfe zweier Stimmen direkt nebeneinander, werden sie versetzt gedruckt. */
  const nachbarn = (a: Klang, b: Klang) => a.koepfe.some((p) => b.koepfe.some((q) => Math.abs(p.linie - q.linie) <= 1));

  for (const [nr, seite] of seiten.entries()) {
    const teile = zerlege(seite);
    const systeme = finde(teile.waag, seite.hoehe);
    const stuecke = texte(seite.buchstaben.filter((b) => !ausSchrift(b.text, b.schrift) && !istNotenschrift(b.schrift)));
    // ---------- Titel ----------
    if (nr === 0) {
      const oben = stuecke.filter((q) => (!systeme.length || q.y < systeme[0].oben) && /\p{L}{2}|\d{2}/u.test(q.text)).sort((a, b) => b.groesse - a.groesse || a.y - b.y);
      const m = stuecke.map((q) => /(?:=|tempo:?|bpm:?)\s*(?:ca\.?\s*)?(\d{2,3})\b|\b(\d{2,3})\s*bpm/i.exec(q.text)).find(Boolean);
      const zahl = Number(m?.[1] ?? m?.[2]);
      if (zahl >= TEMPO.min && zahl <= TEMPO.max) tempo = zahl;
      const gross = oben.filter((q) => !/bpm|tempo|=\s*\d|^\W*$|copyright|©|www\./i.test(q.text) && !ABSCHNITT.test(q.text));
      if (gross[0] && gross[0].groesse > 1.15 * (gross.at(-1)?.groesse ?? 0)) titel = gross[0].text.replace(/^["'“”«»„\s]+|["'“”«»„\s]+$/g, '');
      if (titel && gross[1] && gross[1].y > gross[0].y - 3 * gross[0].groesse) {
        const k = /^(.*?)\s*\(([^)]+)\)\s*$/.exec(gross[1].text);
        interpret = (k?.[1] ?? gross[1].text).replace(/^(von|by|music by)\s+/i, '');
        drummer = k?.[2] ?? '';
      }
      gross.slice(0, 2).forEach((q) => kopfzeilen.add(q.text));
      if (gross[0]) oben.filter((q) => q.y < gross[0].y).forEach((q) => kopfzeilen.add(q.text));
    }
    for (const [sysNr, s] of systeme.entries()) {
      const bilder = liesSystem(s, teile, seite, stuecke);
      if (!bilder.length) continue;
      const erster = takt + 1;
      for (const b of bilder) {
        takt++;
        if (b.taktart) art = b.taktart;
        taktarten.push(art);
        if (Object.keys(b.angabe).length) angaben.set(takt, { ...b.angabe });
        if (b.leer) continue;
        if (b.faulenzer) { if (takt > b.faulenzer) wiederholungen.push({ takt, takte: b.faulenzer }); else unsicher.push(takt); continue; }
        if (!liesTakt(b, takt)) unsicher.push(takt);
      }
      // ---------- Text über dem System ----------
      const von = sysNr ? systeme[sysNr - 1].unten + 0.5 * s.g : 0;
      for (const q of stuecke) {
        if (q.y < von || q.y > s.oben - 0.3 * s.g || kopfzeilen.has(q.text) || NUR_ZAEHLEN.test(q.text) || !/\p{L}/u.test(q.text)) continue;
        if (/copyright|©|www\.|https?:|=\s*\d|\bbpm\b|^tempo|^page|^seite/i.test(q.text)) continue;
        const i = Math.max(0, bilder.findIndex((b) => q.x < b.x2 - 0.5 * s.g));
        const a = angaben.get(erster + i) ?? {};
        const sprung = sprungAus(q.text);
        const mal = /^(?:x\s*(\d)|(\d)\s*(?:x|×|times|mal))$|^play\s*(\d)/i.exec(q.text);
        if (sprung) a.sprung = sprung;
        else if (mal && a.ende) a.ende = Number(mal[1] ?? mal[2] ?? mal[3]);
        else if (q.text.length > 45) { notizen.push({ takt: erster + i, text: q.text }); continue; } else a.text = a.text ? `${a.text}, ${q.text}` : q.text;
        angaben.set(erster + i, a);
      }
      // Klammern: «1.» mit einer Linie darüber.
      for (const q of stuecke) {
        if (q.y < von || q.y > s.oben || !/^\d\.(\s*,?\s*\d\.?)*$/.test(q.text)) continue;
        const linie = bilder[0].waag.concat(...bilder.map((b) => b.waag)).find((w) => w.x1 < q.x && w.x2 > q.x2 && w.y < q.y && w.y > q.y - 3 * s.g);
        if (!linie) continue;
        bilder.forEach((b, i) => { if (b.x1 < linie.x2 - s.g && b.x2 > linie.x1 + s.g) angaben.set(erster + i, { ...angaben.get(erster + i), klammer: [...q.text.matchAll(/\d/g)].map(Number) }); });
      }
    }
  }

  function liesTakt(b: Taktbild, nummer: number): boolean {
    const { g } = b;
    const laenge = taktLaenge(art), schlag = 192 / art[1];
    const klaenge = [...b.klaenge].sort((a, c) => a.x - c.x);
    if (!klaenge.some((k) => k.koepfe.length)) return true;
    const anker = b.zaehler.map((a) => ({ x: a.x, zeit: a.zeit * schlag })).filter((a) => a.zeit < laenge);
    // Triolen: Klammer neben der 3, sonst die Balkengruppe darunter.
    const triolen = b.ziffern.filter((z) => (z.zahl === 3 || z.zahl === 6) && (z.y < b.oben - 0.2 * g || z.y > b.oben + 4.2 * g)).map((z) => {
      const l = b.waag.filter((w) => Math.abs(w.y - z.y) < 1.1 * g && w.x2 < z.x + 0.4 * g && w.x2 > z.x - 2.2 * g && w.x2 - w.x1 > 0.3 * g).sort((p, q) => q.x2 - p.x2)[0];
      const r = b.waag.filter((w) => Math.abs(w.y - z.y) < 1.1 * g && w.x1 > z.x - 0.4 * g && w.x1 < z.x + 2.2 * g && w.x2 - w.x1 > 0.3 * g).sort((p, q) => p.x1 - q.x1)[0];
      if (l && r) return klaenge.filter((k) => k.rechts > l.x1 - 0.2 * g && k.links < r.x2 + 0.2 * g);
      const gruppen = [...new Set(klaenge.map((k) => k.gruppe))].filter((n) => n >= 0).map((n) => klaenge.filter((k) => k.gruppe === n)).map((k) => ({ x1: k[0].links, x2: k.at(-1)!.rechts }));
      const nah = gruppen.map((q) => ({ q, d: Math.abs((q.x1 + q.x2) / 2 - z.x) })).sort((p, q) => p.d - q.d)[0];
      if (nah && nah.d < 1.6 * g) return klaenge.filter((k) => k.mitte > nah.q.x1 && k.mitte < nah.q.x2);
      return [];
    });
    const drittel = (gruppen: Klang[][]) => new Set(gruppen.flat());
    const dreier = [...new Set(klaenge.map((k) => k.gruppe))].filter((n) => n >= 0).map((n) => klaenge.filter((k) => k.gruppe === n)).filter((k) => k.length === 3 && k.every((q) => q.dauer === k[0].dauer));
    const versuche = [drittel(triolen), drittel([...triolen, ...dreier]), new Set<Klang>()];
    let beste: { zeiten: Map<Klang, number>; dauer: (k: Klang) => number; kosten: number } | null = null;
    for (const [i, trio] of versuche.entries()) {
      if (beste && beste.kosten < 0.3) break;
      const dauer = (k: Klang) => (trio.has(k) ? (k.dauer * 2) / 3 : k.dauer);
      for (const einstimmig of [true, false]) {
        const spalten: Klang[][] = [];
        for (const k of klaenge) {
          const s = spalten.at(-1);
          if (s && !einstimmig && Math.abs(s[0].x - k.x) < (nachbarn(s[0], k) ? 1.3 : 0.65) * g && !s.some((q) => q.stimme === k.stimme && q.stimme !== null)) s.push(k); else spalten.push([k]);
        }
        const r = loese(spalten.map((s) => s.map((k) => ({ x: k.x, stimme: einstimmig ? 0 : k.stimme, dauer: dauer(k) }))), laenge, anker, 0.9 * g, b.x2 - 0.5 * g);
        const kosten = r.kosten + (i ? 0.3 : 0);
        if (!beste || kosten < beste.kosten - 0.05) beste = { zeiten: new Map(spalten.flatMap((s, n) => s.map((k) => [k, r.zeiten[n]] as const))), dauer, kosten };
      }
    }
    const { zeiten, dauer, kosten } = beste!;
    const oben = (k: Klang) => k.koepfe.reduce((a, c) => (c.y1 < a.y1 ? c : a));
    const ueber = (k: Klang, arten: Zeichen['art'][]) => b.zeichen.find(({ z, k: q }) => arten.includes(z.art) && Math.abs(mitteX(q) - k.mitte) < 1.1 * g && mitteY(q) < oben(k).y1
      && !(z.art === 'offen' && b.zaehlhoehe.some((y) => Math.abs(y - mitteY(q)) < 0.7 * g))
      && !klaenge.some((c) => c !== k && c.koepfe.length && Math.abs(c.mitte - k.mitte) < 0.6 * g && oben(c).y1 < oben(k).y1)
      && klaenge.every((c) => !c.koepfe.length || Math.abs(c.mitte - k.mitte) < 0.6 * g || Math.abs(mitteX(q) - c.mitte) >= Math.abs(mitteX(q) - k.mitte) - 0.01));
    for (const k of klaenge) {
      const start = zeiten.get(k)!;
      const offen = k.koepfe.length ? ueber(k, ['offen', 'halboffen'])?.z.art : undefined;
      const lang = wunschLaenge(dauer(k), art);
      const zaehlt = b.zaehlung.some((x) => Math.abs(x - k.mitte) < 0.9 * g);
      const akzent = k.koepfe.length && ueber(k, ['akzent']);
      for (const c of k.koepfe) {
        const becken = c.zeichen.kopf.startsWith('kreuz');
        const id = instrument(c.zeichen.kopf, c.linie, becken && c === oben(k) && (offen === 'offen' || offen === 'halboffen') ? offen : null);
        if (!id) continue;
        const klammer = b.zeichen.some(({ z, k: q }) => z.art === 'klammer' && Math.abs(mitteY(q) - mitteY(c)) < 0.6 * g && mitteX(q) < c.x1 + 0.2 * g && c.x1 - q.x2 < 0.8 * g)
          && b.zeichen.some(({ z, k: q }) => z.art === 'klammer' && Math.abs(mitteY(q) - mitteY(c)) < 0.6 * g && mitteX(q) > c.x2 - 0.2 * g && q.x1 - c.x2 < 0.8 * g);
        noten.push({
          instrument: id, takt: nummer, start, ...(lang ? { lang } : {}),
          ...(klammer ? { akzent: 'leise' as const } : akzent && c === oben(k) ? { akzent: 'laut' as const } : {}), ...(zaehlt ? { zahl: true as const } : {}),
        });
      }
    }
    return kosten < 0.9;
  }

  // Noten auf demselben Platz zählen nur einmal.
  const beat = ordne({
    ...neuerBeat(titel || 'Song', eigene), takte: Math.max(1, takt), taktarten: taktarten.length ? taktarten : [art], wiederholungen,
    angaben: [...angaben].map(([t, a]) => ({ takt: t, ...a })).sort((a, b) => a.takt - b.takt), noten, notiz: '',
  });
  const nummern = taktnummern(beat);
  beat.notiz = notizen.map((n) => `Takt ${nummern[n.takt - 1]}: ${n.text}`).join(' ').slice(0, 500);
  return { beat, unsicher, titel, interpret, drummer, tempo, neu };
}
