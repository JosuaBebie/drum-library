import { taktnummern } from './ablauf.ts';
import { instrumentVon, ordne, selbe } from './bearbeiten.ts';
import { GLYPHEN, type Glyph } from './glyphen.ts';
import { angabeBei, SPRUENGE, TAKTE_PRO_ZEILE, vergleicheOrt, wiederholungBei, type Beat, type Gabel, type Instrument, type Kopf, type Note, type Wiederholung, type Ziel } from './modell.ts';
import { balkengruppen, schreibe, type Ereignis, type Fenster } from './schreibregeln.ts';
import { GANZE, gleicheTaktart, schreibweise, taktLaenge, zaehlsilbe, zaehlung, zaehlzeit, type Taktart } from './zeit.ts';

// Rechnet einen Beat in Zeichenelemente um. Einheit: 1 = ein Zwischenraum, y = 0 ist die mittlere Linie,
// y wächst nach unten. Gezeichnet wird in ui/Notenbild.svelte.

export const MASS = {
  /** Platz für Schlüssel und Taktart, in jeder Zeile gleich, damit die Takte untereinander stehen. */
  kopf: 5.6,
  takt: 40,
  randLinks: 1.3,
  /** Breite, die der Zeit gehört. 38 lässt 32tel in 4/4 gerade nebeneinander Platz. */
  innen: 38,
  kopfbreite: 1.18,
  /** Zusätzlicher Platz am Taktanfang, wenn die Taktart mitten in der Zeile wechselt. */
  wechsel: 3.4,
  /** Zusätzlicher Platz, wenn nach einem Wiederholungszeichen gleich ein Flam kommt. */
  flam: 1.1,
} as const;
export const zeilenbreite = (proZeile: number) => MASS.kopf + proZeile * MASS.takt + 0.3;
export const ZEILENBREITE = zeilenbreite(TAKTE_PRO_ZEILE);

const HALS = 3.5;
const LINIENDICKE = 0.13;
const HALSDICKE = 0.12;
const BALKEN = 0.5;
const BALKENABSTAND = 0.75;
/** Die Spitze des ^ liegt im Nullpunkt. */
const LAUT = 'M-5 11L0 0L5 11';
/** Apostroph für den Choke. Sein unteres Ende liegt im Nullpunkt. */
const APOSTROPH = 'M1.6 -8.5Q2 -3.5 0 0';
const KLAMMER = { links: 'M1 -6.5Q-3.4 0 1 6.5', rechts: 'M-1 -6.5Q3.4 0 -1 6.5' };

export type Element = { note?: Note; wiederholung?: Wiederholung; gabel?: Gabel; teil: 'gabel' | 'system' | 'note' | 'pause' | 'balken' | 'triole' | 'wiederholung' | 'angabe' | 'zahl' } & (
  /** skala verkleinert das Zeichen, für Vorschlagsnoten. */
  | { art: 'glyph'; glyph: Glyph; x: number; y: number; skala?: number }
  | { art: 'linie'; x1: number; y1: number; x2: number; y2: number; dicke: number }
  | { art: 'flaeche'; x: number; y: number; b: number; h: number }
  | { art: 'kreis'; x: number; y: number; r: number }
  /** Gezogene Linie, 10 Einheiten = 1 Zwischenraum wie bei den Glyphen. */
  | { art: 'strich'; x: number; y: number; pfad: string; dicke: number }
  /** y ist die Grundlinie. ort steht bei Zählzahlen, blass sind jene, die nur beim Bearbeiten da sind. */
  | { art: 'text'; x: number; y: number; text: string; groesse: number; fett: boolean; anker: 'links' | 'mitte' | 'rechts'; ort?: { takt: number; start: number }; blass?: boolean }
);
export interface Zeile { ersterTakt: number; takte: number; elemente: Element[]; oben: number; unten: number; breite: number; /** Linker Rand jedes Takts, am Schluss der rechte des letzten. */ grenzen: number[] }

export interface Geometrie {
  /** Pro Takt: linker und rechter Taktstrich und der Ort des ersten Schlags. */
  /** `proTick` ist innerhalb einer Zeile überall gleich. */
  takte: { links: number; rechts: number; null: number; wechsel: boolean; proTick: number }[];
}

/**
 * Der erste Takt jeder Zeile und die belegten Plätze. Eine Zeile hat `proZeile` Plätze:
 * - Takte bis 5/4 belegen einen. So stehen auch bei Taktwechseln vier in einer Zeile.
 * - Längere belegen so viele, wie sie ganze Noten lang sind: 12/8 und 16/8 stehen zu zweit.
 * - Hat der Beat nur kurze Takte bis 2/4, belegt jeder einen halben: Sie stehen zu acht.
 * - Ein Wiederholungszeichen für zwei Takte braucht zusammen nur den Platz eines Takts. `eng` nennt diese Takte.
 */
export function zeilen(beat: Beat, proZeile: number = TAKTE_PRO_ZEILE) {
  const laengen = beat.taktarten.map((art) => taktLaenge(art) / GANZE);
  const kurz = laengen.every((l) => l <= 0.5);
  const plaetze = laengen.map((l) => (kurz ? 0.5 : l <= 1.25 ? 1 : Math.min(l, proZeile)));
  const zweier = new Set(beat.wiederholungen.filter((w) => w.takte === 2).map((w) => w.takt));
  const anfaenge = [1];
  const eng = new Set<number>();
  let belegt = 0;
  for (let takt = 1; takt <= beat.takte; ) {
    const zwei = zweier.has(takt);
    if (zwei) eng.add(takt).add(takt + 1);
    const platz = zwei ? Math.max(plaetze[takt - 1], plaetze[takt]) : plaetze[takt - 1];
    if (belegt + platz > proZeile) { anfaenge.push(takt); belegt = 0; }
    belegt += platz;
    takt += zwei ? 2 : 1;
  }
  return { anfaenge, eng, plaetze, belegt };
}

/**
 * In einer Zeile ist gleiche Zeit gleich breit, unabhängig vom Inhalt: Ein 2/4-Takt ist halb so breit wie ein 4/4-Takt
 * daneben. Jede Zeile füllt die ganze Breite. Nur die letzte darf kürzer sein, wenn noch Takte hineinpassen: Sie wird so
 * gesetzt, als folgten weitere Takte in der häufigsten Taktart des Beats. `weit` streckt die Takte, nicht die Zeichen.
 */
export function geometrie(beat: Beat, proZeile: number = TAKTE_PRO_ZEILE, weit = 1): Geometrie {
  const { anfaenge, eng, plaetze, belegt } = zeilen(beat, proZeile);
  const rand = MASS.takt - MASS.innen;
  const masse = beat.taktarten.map((art, i) => {
    const wechsel = i > 0 && !gleicheTaktart(art, beat.taktarten[i - 1]);
    const vorn = anfaenge.includes(i + 1);
    const flam = angabeBei(beat, i + 1)?.anfang && beat.noten.some((n) => n.flam && n.takt === i + 1 && n.start === 0);
    const teil = eng.has(i + 1) ? 0.5 : 1;
    return { laenge: taktLaenge(art) * teil, rand: rand * teil, wechsel, extra: (wechsel && !vorn ? MASS.wechsel : 0) + (flam ? MASS.flam : 0) };
  });
  const anzahl = beat.taktarten.map((a) => beat.taktarten.filter((b) => gleicheTaktart(a, b)).length);
  const ueblich = anzahl.indexOf(Math.max(...anzahl));
  const takte: Geometrie['takte'] = [];
  for (const [i, erster] of anfaenge.entries()) {
    const zeile = masse.slice(erster - 1, (anfaenge[i + 1] ?? Infinity) - 1);
    let fest = zeile.reduce((s, t) => s + t.rand + t.extra, 0);
    let ticks = zeile.reduce((s, t) => s + t.laenge, 0);
    if (i === anfaenge.length - 1)
      for (let p = belegt + plaetze[ueblich]; p <= proZeile; p += plaetze[ueblich]) {
        fest += rand;
        ticks += taktLaenge(beat.taktarten[ueblich]);
      }
    const proTick = (proZeile * MASS.takt * weit - fest) / ticks;
    let x: number = MASS.kopf;
    for (const t of zeile) {
      const links = x;
      x += t.extra + t.rand + t.laenge * proTick;
      takte.push({ links, rechts: x, null: links + t.extra + MASS.randLinks, wechsel: t.wechsel, proTick });
    }
  }
  return { takte };
}

export const zeitX = (g: Geometrie, takt: number, ticks: number) => g.takte[takt - 1].null + ticks * g.takte[takt - 1].proTick;

/** Alle Hälse zeigen nach oben und stehen rechts vom Kopf. */
export const halsX = (g: Geometrie, takt: number, ticks: number) => zeitX(g, takt, ticks) + MASS.kopfbreite - HALSDICKE / 2;

export const linieY = (linie: number) => -linie / 2;

// ---------- Notenköpfe ----------

const KOPF: Record<Kopf, { glyph: Glyph; ansatz: number }> = {
  normal: { glyph: 'normal', ansatz: 0.17 },
  schraeg: { glyph: 'schraeg', ansatz: 0.17 },
  kreuz: { glyph: 'kreuz', ansatz: 0.44 },
  kreis: { glyph: 'kreis', ansatz: 0 },
  'kreuz-kreis': { glyph: 'kreuzKreis', ansatz: 0 },
  dreieck: { glyph: 'dreieck', ansatz: -0.4 },
  'dreieck-leer': { glyph: 'dreieckLeer', ansatz: -0.4 },
  raute: { glyph: 'raute', ansatz: 0 },
  'raute-leer': { glyph: 'rauteLeer', ansatz: 0 },
};
/** Der Kopf zeigt das Instrument, nicht die Länge: Halbe und Ganze sehen aus wie Viertel (Wunsch vom 29.12.2026). */
export const kopfGlyph = (kopf: Kopf): Glyph => KOPF[kopf].glyph;
/** So weit ragt der Strich eines schrägen Kopfs links und rechts über den Kopf hinaus. */
const UEBERSTAND = 0.7;
const istSchraeg = (kopf: Kopf) => kopf === 'schraeg';
const glyphBreite = (g: Glyph) => (g.startsWith('schraeg') ? MASS.kopfbreite : GLYPHEN[g].breite);

// ---------- Flam ----------

/** So gross ist die Vorschlagsnote, verglichen mit einer normalen. */
const KLEIN = 0.62;

/**
 * Kleine Achtel mit Strich durch den Hals, links von der Hauptnote und auf derselben Linie. Ein Bindebogen fehlt
 * mit Absicht: Am Schlagzeug ist er nicht nötig.
 * abstand ist der Weg vom linken Rand der kleinen Note zur Hauptnote.
 */
function flam(note: Note, { kopf, linie }: Instrument, x: number, abstand: number): Element[] {
  const glyph = kopfGlyph(kopf);
  const b = glyphBreite(glyph) * KLEIN;
  const [links, y] = [x - abstand, linieY(linie!)];
  const hals = links + b - 0.05;
  const ende = y - 2.1;
  const strich = (x1: number, y1: number, x2: number, y2: number, dicke: number): Element => ({ art: 'linie', teil: 'note', note, x1, y1, x2, y2, dicke });
  const hilfslinien = Array.from({ length: Math.max(0, Math.floor(Math.abs(linie!) / 2) - 2) }, (_, i) => linieY(Math.sign(linie!) * (6 + 2 * i)));
  return [
    ...hilfslinien.map((ly) => strich(links - 0.2, ly, links + b + 0.2, ly, LINIENDICKE)),
    { art: 'glyph', teil: 'note', note, glyph, x: links, y, skala: KLEIN },
    strich(hals, y - KOPF[kopf].ansatz * KLEIN, hals, ende, 0.09),
    { art: 'glyph', teil: 'note', note, glyph: 'fahne1oben', x: hals - 0.045, y: ende, skala: KLEIN },
    strich(hals - 0.45, ende + 1.2, hals + 0.6, ende + 0.45, 0.1),
  ];
}

// ---------- Choke ----------

/** Apostroph rechts über dem Kopf. Er steht so hoch, dass auch der nächste Kopf auf derselben Linie frei bleibt. */
export const choke = (x: number, y: number, note?: Note): Element => ({ art: 'strich', teil: 'note', ...(note ? { note } : {}), x, y: y - 0.75, pfad: APOSTROPH, dicke: 0.26 });

// ---------- Noten eines Takts ----------

interface Akkord extends Ereignis {
  noten: { note: Note; instrument: Instrument }[];
  x: number;
  tief: number;
  wert: number;
  punkt: boolean;
  fahnen: number;
  halsX: number;
}
const FAHNEN: Record<number, number> = { 24: 1, 12: 2, 6: 3 };

/** So weit hinauf muss der Hals eines Schlags mindestens reichen. */
function halsBedarf({ start, dauer }: Ereignis, noten: { note: Note; instrument: Instrument }[]): number {
  const { wert } = schreibweise(dauer);
  const hoch = Math.min(...noten.filter((n) => n.note.start === start).map((n) => linieY(n.instrument.linie!)));
  return hoch - HALS - Math.max(0, (FAHNEN[wert] ?? 0) - 2) * BALKENABSTAND;
}

function zeichneNoten(
  raus: Element[], geo: Geometrie, taktart: Taktart, takt: number, noten: { note: Note; instrument: Instrument }[],
  ereignisse: Ereignis[], fenster: Fenster[], einsaetze: number[],
  /** Hier enden alle Hälse der Zeile, und hier liegt der oberste Balken. */
  halsEnde: number,
) {
  const W = MASS.kopfbreite;

  const akkorde = ereignisse
    .map(({ start, dauer }): Akkord => {
      const gruppe = noten.filter((n) => n.note.start === start);
      const { wert, punkt } = schreibweise(dauer);
      const ys = gruppe.map((n) => linieY(n.instrument.linie!));
      const x = zeitX(geo, takt, start);
      const fahnen = FAHNEN[wert] ?? 0;
      const tief = Math.max(...ys);
      return {
        start, dauer, noten: gruppe, x, tief, wert, punkt, fahnen,
        halsX: halsX(geo, takt, start),
      };
    });

  const gruppen = balkengruppen(akkorde, fenster, zaehlzeit(taktart));

  // Balken. Der erste verbindet die ganze Zählzeit, die weiteren trennen Triolen von dem, was daneben steht.
  const triole = (a: Akkord) => fenster.find((f) => a.start >= f.start && a.start < f.ende);
  for (const g of gruppen) {
    if (g.length === 1) continue;
    const balken = (x1: number, x2: number, ebene: number) => raus.push({
      art: 'flaeche', teil: 'balken', x: x1 - HALSDICKE / 2, b: x2 - x1 + HALSDICKE, h: BALKEN,
      y: halsEnde + ebene * BALKENABSTAND,
    });
    balken(g[0].halsX, g.at(-1)!.halsX, 0);
    for (let ebene = 1; ebene < 3; ebene++) {
      for (let i = 0; i < g.length; i++) {
        if (g[i].fahnen <= ebene) continue;
        let j = i;
        while (j + 1 < g.length && g[j + 1].fahnen > ebene && triole(g[j + 1]) === triole(g[i])) j++;
        if (j > i) balken(g[i].halsX, g[j].halsX, ebene);
        else if (i === 0) balken(g[0].halsX, g[0].halsX + Math.min(1.1, (g[1].halsX - g[0].halsX) / 2), ebene);
        else balken(g[i].halsX - Math.min(1.1, (g[i].halsX - g[i - 1].halsX) / 2), g[i].halsX, ebene);
        i = j;
      }
    }
  }
  const mitBalken = new Set(gruppen.filter((g) => g.length > 1).flat());

  // Köpfe, Hälse, Fähnchen
  for (const a of akkorde) {
    const sortiert = [...a.noten].sort((m, n) => m.instrument.linie! - n.instrument.linie!);
    let vorher = { linie: Infinity, versetzt: true };
    let versetzt = 0;
    for (const { note, instrument } of sortiert) {
      const linie = instrument.linie!;
      const y = linieY(linie);
      // Köpfe auf benachbarten Linien stehen abwechselnd links und rechts vom Hals.
      const anders = Math.abs(linie - vorher.linie) <= 1 && !vorher.versetzt;
      vorher = { linie, versetzt: anders };
      const glyph = kopfGlyph(instrument.kopf);
      const breite = glyphBreite(glyph);
      const dx = anders ? W - HALSDICKE : 0;
      if (anders) versetzt = W;
      const x = a.x + dx + (anders ? 0 : W - breite);
      for (let l = 6; l <= Math.abs(linie); l += 2) {
        const ly = linieY(Math.sign(linie) * l);
        raus.push({ art: 'linie', teil: 'note', note, x1: a.x + dx - 0.4, x2: a.x + dx + breite + 0.4, y1: ly, y2: ly, dicke: LINIENDICKE });
      }
      raus.push({ art: 'glyph', teil: 'note', note, glyph, x, y });
      if (a.punkt) raus.push({ art: 'glyph', teil: 'note', note, glyph: 'punkt', x: a.x + W + versetzt + (a.noten.some((n) => n.note.akzent === 'leise') ? 1 : 0.35) + (a.noten.some((n) => istSchraeg(n.instrument.kopf)) ? 0.45 : 0), y: linie % 2 === 0 ? y - 0.5 : y });
      if (note.akzent === 'leise') {
        const neben = istSchraeg(instrument.kopf) ? UEBERSTAND - 0.3 : 0;
        raus.push({ art: 'strich', teil: 'note', note, x: x - 0.4 - neben, y, pfad: KLAMMER.links, dicke: 0.15 });
        raus.push({ art: 'strich', teil: 'note', note, x: x + breite + 0.55 + neben, y, pfad: KLAMMER.rechts, dicke: 0.15 });
      }
    }
    // Die Vorschlagsnote nimmt sich bis zum Schlag davor so viel Platz, dass ihr Fähnchen frei steht.
    const davor = Math.max(...einsaetze.filter((s) => s < a.start), -Infinity);
    const platz = davor < 0 ? 1.15 : (a.start - davor) * geo.takte[takt - 1].proTick - W - 0.05;
    for (const { note, instrument } of sortiert) {
      if (!note.flam) continue;
      const klammer = note.akzent === 'leise' ? 0.45 : 0;
      raus.push(...flam(note, instrument, a.x, Math.max(0.85 + klammer, Math.min(1.5 + klammer, platz))));
    }
    let vorherige = { linie: Infinity, neben: 0 };
    for (const { note, instrument } of sortiert) {
      if (!note.choke) continue;
      const y = linieY(instrument.linie!);
      // Ein Fähnchen hängt rechts vom Hals bis auf die Höhe hoher Köpfe hinunter. Dort weicht der Apostroph aus.
      const fahne = a.fahnen && !mitBalken.has(a) && y - halsEnde < 5.2 ? 1.05 : 0;
      // Liegen zwei nah übereinander, stehen ihre Apostrophe nebeneinander statt ineinander.
      const neben = Math.abs(instrument.linie! - vorherige.linie) <= 2 ? vorherige.neben + 0.5 : 0;
      vorherige = { linie: instrument.linie!, neben };
      raus.push(choke(a.x + W + Math.max(versetzt, fahne) + 0.25 + neben, y, note));
    }
    const { note, instrument } = sortiert[0];
    raus.push({
      art: 'linie', teil: 'note', note, x1: a.halsX, x2: a.halsX, dicke: HALSDICKE,
      y1: a.tief - KOPF[instrument.kopf].ansatz, y2: halsEnde,
    });
    if (a.fahnen && !mitBalken.has(a))
      raus.push({ art: 'glyph', teil: 'note', note, glyph: `fahne${a.fahnen}oben` as Glyph, x: a.halsX - HALSDICKE / 2, y: halsEnde });
  }

  // Kringel und ^ stehen über Hälsen, Balken und Notenlinien.
  const raender = new Map(akkorde.map((a) => [a.start, halsEnde]));
  for (const [start, gruppe] of Map.groupBy(noten.filter((n) => n.instrument.zeichen || n.note.akzent === 'laut'), (m) => m.note.start)) {
    let y = Math.min(-2.2, halsEnde, ...gruppe.map((m) => linieY(m.instrument.linie!) - 0.6));
    const mx = zeitX(geo, takt, start) + W / 2;
    for (const { note, instrument } of gruppe) {
      if (!instrument.zeichen) continue;
      y -= 0.8;
      raus.push({ art: 'kreis', teil: 'note', note, x: mx, y, r: 0.36 });
      if (instrument.zeichen === 'halboffen')
        raus.push({ art: 'linie', teil: 'note', note, x1: mx - 0.42, y1: y + 0.55, x2: mx + 0.42, y2: y - 0.55, dicke: 0.12 });
      y -= 0.43;
    }
    const laut = gruppe.find((m) => m.note.akzent === 'laut');
    if (laut) {
      y -= 1.5;
      raus.push({ art: 'strich', teil: 'note', note: laut.note, x: mx, y, pfad: LAUT, dicke: 0.2 });
    }
    raender.set(start, y - 0.35);
  }

  // Triolen: eine 3 über der Mitte ihres Balkens. Nur ohne gemeinsamen Balken zeigt eine Klammer, was dazugehört.
  for (const f of fenster) {
    const drin = akkorde.filter((a) => a.start >= f.start && a.start < f.ende);
    // Pausen gehören mit in die Klammer.
    const letzte = Math.max(...einsaetze.filter((s) => s >= f.start && s < f.ende));
    // Klammer und Ziffer richten sich nach den Hälsen, nicht nach den Köpfen daneben.
    const x1 = halsX(geo, takt, f.start);
    const x2 = halsX(geo, takt, letzte);
    const enden = [...raender].flatMap(([start, y]) => (start >= f.start && start < f.ende ? [y] : []));
    const y = Math.min(-2.5, ...enden) - 1.05;
    const amBalken = drin.length > 1 && gruppen.some((g) => drin.every((a) => g.includes(a)));
    const m = amBalken ? (drin[0].halsX + drin.at(-1)!.halsX) / 2 : (x1 + x2) / 2;
    raus.push({ art: 'glyph', teil: 'triole', glyph: 'triole', x: m - 0.63, y: y + 0.75 });
    if (amBalken) continue;
    const l = (ax: number, ay: number, bx: number, by: number) =>
      raus.push({ art: 'linie', teil: 'triole', x1: ax, y1: ay, x2: bx, y2: by, dicke: 0.12 });
    // Links und rechts der Ziffer bleibt immer ein Stück Klammer.
    const [kl, kr] = [Math.min(x1, m - 1.6), Math.max(x2, m + 1.6)];
    l(kl, y + 0.6, kl, y);
    l(kl, y, m - 0.95, y);
    l(m + 0.95, y, kr, y);
    l(kr, y, kr, y + 0.6);
  }
}

// ---------- Taktstriche und Zeichen für den Ablauf ----------

/** Doppelpunkt und Doppelstrich. x ist der Taktstrich; Ende und Anfang am selben Strich ergeben zusammen :||: */
export function wiederholungsstrich(art: 'anfang' | 'ende', x: number): Element[] {
  const [duenn, punkte] = art === 'anfang' ? [x + 0.4, x + 0.66] : [x - 0.9, x - 1.56];
  return [
    { art: 'linie', teil: 'system', x1: x - 0.25, y1: -2, x2: x - 0.25, y2: 2, dicke: 0.5 },
    { art: 'linie', teil: 'system', x1: duenn, y1: -2, x2: duenn, y2: 2, dicke: 0.16 },
    { art: 'glyph', teil: 'system', glyph: 'punkt', x: punkte, y: -0.5 },
    { art: 'glyph', teil: 'system', glyph: 'punkt', x: punkte, y: 0.5 },
  ];
}

/** Segno oder Coda, x und y sind die Mitte. Etwa 1.8 breit und 2.4 hoch. */
export function zielzeichen(ziel: Ziel, x: number, y: number): Element[] {
  const strich = (pfad: string, dicke: number): Element => ({ art: 'strich', teil: 'angabe', x, y, pfad, dicke });
  if (ziel === 'coda') return [
    strich('M0 -8C3.9 -8 5.6 -4.2 5.6 0C5.6 4.2 3.9 8 0 8C-3.9 8 -5.6 4.2 -5.6 0C-5.6 -4.2 -3.9 -8 0 -8Z', 0.2),
    strich('M0 -11.5V11.5M-9 0H9', 0.13),
  ];
  return [
    strich('M5 -6.4C4.6 -10.6 -4.8 -11.4 -5.4 -6.6C-5.9 -2 5.9 2 5.4 6.6C4.8 11.4 -4.6 10.6 -5 6.4', 0.17),
    strich('M-4.6 -4C-2.6 -1.4 2.6 1.4 4.6 4', 0.3),
    strich('M7.4 -11L-7.4 11', 0.13),
    { art: 'glyph', teil: 'angabe', glyph: 'punkt', x: x - 0.95, y: y + 0.12 },
    { art: 'glyph', teil: 'angabe', glyph: 'punkt', x: x + 0.55, y: y - 0.12 },
  ];
}

/** Ganz offen ist eine Gabel so hoch. */
export const GABELHOEHE = 1.5;
/** Die zwei Linien, y ist die Mitte. `a` und `b` sagen, wie weit sie links und rechts offen ist (0 bis 1). */
export function gabellinien(x1: number, x2: number, y: number, a: number, b: number, gabel?: Gabel): Element[] {
  return [-1, 1].map((seite) => ({ art: 'linie', teil: 'gabel', ...(gabel ? { gabel } : {}), x1, x2, y1: y + (seite * a * GABELHOEHE) / 2, y2: y + (seite * b * GABELHOEHE) / 2, dicke: 0.15 }));
}

/** Das Stück jeder Gabel, das in diese Zeile fällt. Nach einem Zeilenumbruch geht sie so weit offen weiter, wie sie aufgehört hat. */
function gabelstuecke(beat: Beat, geo: Geometrie, zeile: Zeile, anfaenge: number[]) {
  const beruehrt = (g: Gabel, seite: 'von' | 'bis') => beat.gabeln.some((h) => h !== g && !vergleicheOrt(h[seite === 'von' ? 'bis' : 'von'], g[seite]));
  return beat.gabeln.flatMap((g) => {
    const stuecke = anfaenge.flatMap((erster, i) => {
      const letzter = (anfaenge[i + 1] ?? beat.takte + 1) - 1;
      if (g.bis.takt < erster || g.von.takt > letzter) return [];
      // Vom linken Rand des ersten Kopfs bis zum rechten des letzten. Treffen sich zwei Gabeln, teilen sie sich den Kopf.
      const x1 = g.von.takt < erster ? geo.takte[erster - 1].links + 0.7 : zeitX(geo, g.von.takt, g.von.start) + (beruehrt(g, 'von') ? MASS.kopfbreite / 2 + 0.3 : 0);
      const x2 = g.bis.takt > letzter ? geo.takte[letzter - 1].rechts - 0.4 : zeitX(geo, g.bis.takt, g.bis.start) + (beruehrt(g, 'bis') ? MASS.kopfbreite / 2 - 0.3 : MASS.kopfbreite);
      return [{ erster, x1, x2 }];
    });
    const ganz = stuecke.reduce((s, t) => s + t.x2 - t.x1, 0);
    const k = stuecke.findIndex((t) => t.erster === zeile.ersterTakt);
    if (k < 0) return [];
    const { x1, x2 } = stuecke[k];
    const vorher = stuecke.slice(0, k).reduce((s, t) => s + t.x2 - t.x1, 0);
    const offen = (weg: number) => (g.art === 'lauter' ? weg / ganz : 1 - weg / ganz);
    return [{ gabel: g, text: k ? '' : g.text ?? '', x1, x2, a: offen(vorher), b: offen(vorher + x2 - x1) }];
  });
}

/** `notiz` ist auf dem Blatt rund 9 Punkt gross. */
const SCHRIFT = { notiz: 2.83, text: 2.2, zahl: 1.8, klammer: 1.9 };
/** Im Editor sind die Noten grösser, die Schrift darüber soll es nicht sein. */
const SCHRIFT_FEST = { notiz: 2.25, text: 1.75, zahl: 1.35, klammer: 1.6 };
/** Grob geschätzt, reicht um Überlappungen zu vermeiden. */
const textbreite = (text: string, groesse: number) => [...text].length * groesse * 0.6;

/**
 * Alles über den Noten. Jedes Stück sitzt so tief, wie es der Platz darunter erlaubt: zuerst die Zählzahlen, dann
 * lauter und leiser, Texte und Zeichen, zuoberst die Klammern. Was sich in die Quere käme, rückt nach oben.
 */
function ueberDenNoten(beat: Beat, geo: Geometrie, zeile: Zeile, oben: number, fest: boolean, schritt: number | undefined, grenze: number, taktzahlen: boolean, anfaenge: number[]): Element[] {
  const schrift = fest ? SCHRIFT_FEST : SCHRIFT;
  const raus: Element[] = [];
  const belegt = zeile.elemente.filter((e) => e.teil !== 'system').map(kasten);
  const frei = (x1: number, x2: number) => Math.min(-2.3, ...belegt.filter((k) => k.x1 < x2 + 0.3 && k.x2 > x1 - 0.3).map((k) => k.y1)) - 0.55;
  const lege = (...elemente: Element[]) => { raus.push(...elemente); belegt.push(...elemente.map(kasten)); };
  const takte = Array.from({ length: zeile.takte }, (_, i) => zeile.ersterTakt + i);

  // Über dem Schlüssel ist fast immer frei. Dünn, damit sie nicht wie eine Zählzahl aussieht.
  if (taktzahlen) lege({ art: 'text', teil: 'angabe', x: 0, y: -2.75, text: String(taktnummern(beat)[zeile.ersterTakt - 1]), groesse: 1.9, fett: false, anker: 'links' });

  const zahlen = takte.flatMap((takt) => {
    const art = beat.taktarten[takt - 1];
    const bleibend = new Set(beat.noten.filter((n) => n.takt === takt && n.zahl).map((n) => n.start));
    const raster = schritt && !wiederholungBei(beat, takt) ? zaehlung(art, schritt).filter((z) => !bleibend.has(z.start)) : [];
    return [...[...bleibend].map((start) => ({ start, text: zaehlsilbe(art, start) })), ...raster].map(({ start, text }) => ({
      ort: { takt, start }, text, blass: !bleibend.has(start), x: halsX(geo, takt, start),
    }));
  });
  // Im Editor bleibt die Höhe beim Setzen gleich, solange nichts so hoch hinaufragt.
  const hoehe = Math.min(fest ? oben + 1.4 : Infinity, ...zahlen.map(({ x }) => frei(x - 0.6, x + 0.6)));
  lege(...zahlen.map(({ x, text, ort, blass }): Element =>
    ({ art: 'text', teil: 'zahl', x, y: hoehe, text, groesse: schrift.zahl, fett: !blass || /\d/.test(text), anker: 'mitte', ort, ...(blass ? { blass } : {}) })));
  if (fest) belegt.push({ x1: -Infinity, x2: Infinity, y1: hoehe - schrift.zahl * 0.72, y2: hoehe });

  // Alle Gabeln einer Zeile stehen auf derselben Höhe.
  const gabeln = gabelstuecke(beat, geo, zeile, anfaenge);
  const gabelhoehe = Math.min(...gabeln.map(({ x1, x2 }) => frei(x1, x2))) - GABELHOEHE / 2;
  for (const { gabel, x1, x2, a, b } of gabeln) {
    lege(...gabellinien(x1, x2, gabelhoehe, a, b, gabel));
    // Grosse Texte rücken nicht in die Spitze hinein.
    belegt.push({ x1, x2, y1: gabelhoehe - GABELHOEHE / 2 - 0.25, y2: gabelhoehe + GABELHOEHE / 2 });
  }
  // Die kleine Notiz sitzt am Anfang auf der Gabel, bei < also tief über der Spitze.
  for (const { gabel, text, x1, x2, a, b } of gabeln) {
    if (!text) continue;
    const groesse = Math.min(schrift.klammer, grenze / ([...text].length * 0.6));
    const breite = textbreite(text, groesse);
    const x = Math.max(0, Math.min(x1, grenze - breite));
    const offen = Math.max(a, a + (b - a) * Math.min(1, (x + breite - x1) / (x2 - x1)));
    const anderswo = belegt.filter((k) => k.x1 < x + breite + 0.3 && k.x2 > x - 0.3 && !(k.x1 === x1 && k.x2 === x2)).map((k) => k.y1);
    const y = Math.min(gabelhoehe - (offen * GABELHOEHE) / 2, ...anderswo) - 0.5;
    lege({ art: 'text', teil: 'gabel', gabel, x, y, text, groesse, fett: false, anker: 'links' });
    // Luft für Unterlängen in der Zeile darüber.
    belegt.push({ x1: x, x2: x + breite, y1: y - groesse * 0.72 - 0.3, y2: y });
  }

  // Notizen, Segno und Coda einer Zeile stehen auf derselben Höhe. Nur was sich gegenseitig überdeckt, rückt höher.
  const notizen = takte.flatMap((takt) => {
    const { ziel, text = '' } = angabeBei(beat, takt) ?? {};
    if (!ziel && !text) return [];
    const vorn = ziel ? 2.6 : 0;
    const groesse = schrift.notiz * Math.min(1, (grenze - vorn) / textbreite(text, schrift.notiz));
    const b = vorn + textbreite(text, groesse);
    return [{ ziel, text, vorn, groesse, b, x: Math.max(0, Math.min(geo.takte[takt - 1].links + 0.4, grenze - b)) }];
  });
  const notizhoehe = Math.min(...notizen.map(({ x, b }) => frei(x, x + b)));
  for (const { ziel, text, vorn, groesse, b, x } of notizen) {
    const y = Math.min(notizhoehe, frei(x, x + b));
    lege(...(ziel ? zielzeichen(ziel, x + 1, y - 0.85) : []),
      ...(text ? [{ art: 'text', teil: 'angabe', x: x + vorn, y, text, groesse, fett: true, anker: 'links' } satisfies Element] : []));
  }

  for (const takt of takte) {
    const a = angabeBei(beat, takt);
    if (!a) continue;
    const { rechts } = geo.takte[takt - 1];
    if (a.sprung) {
      const text = SPRUENGE[a.sprung];
      const hinten = a.sprung === 'zu-coda' ? 2.5 : 0;
      const x2 = rechts - 0.2;
      const y = frei(x2 - hinten - textbreite(text, schrift.text), x2);
      lege({ art: 'text', teil: 'angabe', x: x2 - hinten, y, text, groesse: schrift.text, fett: false, anker: 'rechts' }, ...(hinten ? zielzeichen('coda', x2 - 0.95, y - 0.85) : []));
    }
    if (a.ende && a.ende > 2) {
      const text = `${a.ende}×`;
      // Knapp links vom Taktstrich, damit die Notiz des nächsten Takts daneben Platz hat.
      const x2 = rechts - 0.4;
      lege({ art: 'text', teil: 'angabe', x: x2, y: frei(x2 - textbreite(text, schrift.klammer), x2), text, groesse: schrift.klammer, fett: true, anker: 'rechts' });
    }
  }

  const name = (takt: number) => angabeBei(beat, takt)?.klammer?.map((n) => `${n}.`).join(' ') ?? '';
  const klammern = takte.filter((t) => name(t) && (t === zeile.ersterTakt || name(t) !== name(t - 1))).map((von) => {
    let bis = von;
    while (bis + 1 < zeile.ersterTakt + zeile.takte && name(bis + 1) === name(von)) bis++;
    return { von, bis, x1: geo.takte[von - 1].links + 0.2, x2: geo.takte[bis - 1].rechts - 0.3 };
  });
  const unten = Math.min(...klammern.map((k) => frei(k.x1, k.x2)));
  for (const { von, bis, x1, x2 } of klammern) {
    const y = unten - 1.9;
    const l = (ax: number, ay: number, bx: number, by: number): Element => ({ art: 'linie', teil: 'angabe', x1: ax, y1: ay, x2: bx, y2: by, dicke: 0.16 });
    lege(l(x1, y, x2, y));
    if (name(von) !== name(von - 1)) lege(l(x1, y, x1, unten), { art: 'text', teil: 'angabe', x: x1 + 0.5, y: unten - 0.1, text: name(von), groesse: schrift.klammer, fett: true, anker: 'links' });
    if (angabeBei(beat, bis)?.ende) lege(l(x2, y, x2, unten));
  }
  return raus;
}

// ---------- Ganzer Beat ----------

export interface Optionen {
  /** Höchstens so viele Takte stehen in einer Zeile. */
  proZeile?: number;
  /** Für den Editor: feste Zeilenhöhe aus dem Key, damit beim Setzen nichts springt. */
  fest?: boolean;
  /** Zeichnet nur diese Noten, ohne System und Pausen, aber so lang wie im ganzen Beat (für die Vorschau beim Hovern). */
  nur?: Note[];
  /** Schreibt über den Anfang jeder Zeile die Nummer ihres ersten Takts. */
  taktzahlen?: boolean;
  /** Streckt die Takte: Kleiner gezeichnet füllen sie so immer noch die Blattbreite. */
  weit?: number;
  /** Abstand der Zählzahlen, die beim Bearbeiten über den Noten stehen. */
  schritt?: number;
}

export function notenbild(eingabe: Beat, { proZeile = TAKTE_PRO_ZEILE, fest = false, nur, schritt, taktzahlen = false, weit = 1 }: Optionen = {}): Zeile[] {
  const beat = ordne(eingabe);
  const alle = beat.noten.flatMap((note) => {
    const instrument = instrumentVon(beat.key, note.instrument);
    return instrument && instrument.linie !== null ? [{ note, instrument }] : [];
  });
  const proTakt = Map.groupBy(alle, (n) => n.note.takt);
  const geo = geometrie(beat, proZeile, weit);
  const { anfaenge } = zeilen(beat, proZeile);
  const fertig: Zeile[] = [];

  for (const [i, erster] of anfaenge.entries()) {
    const takte = (anfaenge[i + 1] ?? beat.takte + 1) - erster;
    const el: Element[] = [];
    const rechts = geo.takte[erster + takte - 2].rechts;
    const system = (x1: number, y1: number, x2: number, y2: number, dicke: number) =>
      el.push({ art: 'linie', teil: 'system', x1, y1, x2, y2, dicke });

    if (!nur) {
      for (let y = -2; y <= 2; y++) system(0, y, rechts, y, LINIENDICKE);
      el.push({ art: 'glyph', teil: 'system', glyph: 'schluessel', x: 0.7, y: 0 });
      for (let takt = erster; takt < erster + takte; takt++) {
        if (takt > 1 && !geo.takte[takt - 1].wechsel) continue;
        const mitte = takt === erster ? 3.9 : geo.takte[takt - 1].links + 2.1;
        beat.taktarten[takt - 1].forEach((zahl, i) => {
          const ziffern = [...String(zahl)].map((z) => `zahl${z}` as Glyph);
          // Die 1 ist schmaler. Zweistellige Zahlen halten so am Zeilenanfang Abstand zum Schlüssel.
          const weit = ziffern.map((z) => (z === 'zahl1' ? 1.25 : 1.6));
          const breite = weit.reduce((a, b) => a + b, 0);
          let x = Math.max(mitte - breite / 2, takt === erster ? 2.6 : -Infinity);
          ziffern.forEach((glyph, k) => {
            el.push({ art: 'glyph', teil: 'system', glyph, x, y: i === 0 ? -1 : 1 });
            x += weit[k];
          });
        });
      }
      for (let takt = erster; takt < erster + takte; takt++) {
        const { links, rechts: x } = geo.takte[takt - 1];
        const { anfang, ende, sprung } = angabeBei(beat, takt) ?? {};
        if (anfang) el.push(...wiederholungsstrich('anfang', links));
        if (ende) el.push(...wiederholungsstrich('ende', x));
        else if (takt === beat.takte) {
          system(x - 0.95, -2, x - 0.95, 2, 0.16);
          system(x - 0.25, -2, x - 0.25, 2, 0.5);
        } else if (sprung && sprung !== 'zu-coda') {
          system(x - 0.55, -2, x - 0.55, 2, 0.16);
          system(x, -2, x, 2, 0.16);
        } else if (takt === erster + takte - 1 || !angabeBei(beat, takt + 1)?.anfang) system(x, -2, x, 2, 0.16);
      }
    }

    const schriften = new Map(Array.from({ length: takte }, (_, k) => erster + k).map((takt) => [takt, schreibe((proTakt.get(takt) ?? []).map(({ note }) => note), beat.taktarten[takt - 1])]));
    const halsEnde = Math.min(...[...schriften].flatMap(([takt, s]) => s.schlaege.map((e) => halsBedarf(e, proTakt.get(takt)!))));

    for (let takt = erster; takt < erster + takte; takt++) {
      const noten = proTakt.get(takt) ?? [];
      const teil: Element[] = [];
      const { links, rechts: strich } = geo.takte[takt - 1];
      const wiederholung = wiederholungBei(beat, takt);
      if (wiederholung?.takt === takt) {
        const zwei = wiederholung.takte === 2;
        const glyph = zwei ? 'wiederholung2' : 'wiederholung1';
        const x = zwei ? strich : (links + strich) / 2;
        teil.push({ art: 'glyph', teil: 'wiederholung', wiederholung, glyph, x: x - GLYPHEN[glyph].breite / 2, y: 0 });
        if (zwei) teil.push({ art: 'glyph', teil: 'wiederholung', wiederholung, glyph: 'zwei', x: x - 0.7, y: -2.8 });
      } else if (!noten.length && !wiederholung) {
        teil.push({ art: 'glyph', teil: 'pause', glyph: 'pause192', x: (geo.takte[takt - 1].null + strich) / 2 - 0.56, y: -1 });
      }
      if (noten.length) {
        const art = beat.taktarten[takt - 1];
        const schrift = schriften.get(takt)!;
        const einsaetze = [...schrift.schlaege, ...schrift.pausen].map((e) => e.start);
        const gezeigt = nur ? noten.filter(({ note }) => nur.some((n) => selbe(n, note))) : noten;
        const schlaege = schrift.schlaege.filter((e) => gezeigt.some((n) => n.note.start === e.start));
        if (gezeigt.length) zeichneNoten(teil, geo, art, takt, gezeigt, schlaege, schrift.triolen, einsaetze, halsEnde);
        for (const p of schrift.pausen) {
          const { wert, punkt } = schreibweise(p.dauer === 3 ? 6 : p.dauer);
          const x = zeitX(geo, takt, p.start);
          teil.push({ art: 'glyph', teil: 'pause', glyph: `pause${p.dauer === 3 ? 3 : wert}` as Glyph, x, y: wert === 192 ? -1 : 0 });
          if (punkt) teil.push({ art: 'glyph', teil: 'pause', glyph: 'punkt', x: x + 1.4, y: -0.5 });
        }
      }
      el.push(...(nur ? teil.filter((e) => e.teil === 'note' || e.teil === 'balken') : teil));
    }
    fertig.push({ ersterTakt: erster, takte, elemente: el, oben: 0, unten: 0, breite: rechts + 0.3, grenzen: [geo.takte[erster - 1].links, ...geo.takte.slice(erster - 1, erster + takte - 1).map((t) => t.rechts)] });
  }

  let [oben, unten] = grenzen(fertig.flatMap((z) => z.elemente));
  if (fest) {
    const [festOben, festUnten] = festeGrenzen(beat);
    [oben, unten] = [Math.min(oben, festOben), Math.max(unten, festUnten)];
  }
  // Nur Zeilen, über denen wirklich etwas steht, werden höher.
  const grenze = Math.max(...fertig.map((z) => z.breite)) - 0.3;
  return fertig.map((z) => {
    const drueber = nur ? [] : ueberDenNoten(beat, geo, z, oben, fest, schritt, grenze, taktzahlen, anfaenge);
    return { ...z, elemente: [...z.elemente, ...drueber], oben: Math.min(oben, ...drueber.map((e) => kasten(e).y1 - 0.4)), unten };
  });
}

function festeGrenzen(beat: Beat): [number, number] {
  const linien = beat.key.instrumente.flatMap((i) => (i.linie === null ? [] : [i.linie]));
  return [linieY(Math.max(4, ...linien)) - 6.5, linieY(Math.min(-4, ...linien)) + 2.4];
}

export function kasten(e: Element): { x1: number; x2: number; y1: number; y2: number } {
  switch (e.art) {
    case 'linie': return { x1: Math.min(e.x1, e.x2), x2: Math.max(e.x1, e.x2), y1: Math.min(e.y1, e.y2), y2: Math.max(e.y1, e.y2) };
    case 'flaeche': return { x1: e.x, x2: e.x + e.b, y1: e.y, y2: e.y + e.h };
    case 'strich': return { x1: e.x - 0.9, x2: e.x + 0.9, y1: e.y - 1.1, y2: e.y + 1.1 };
    case 'kreis': return { x1: e.x - e.r, x2: e.x + e.r, y1: e.y - e.r, y2: e.y + e.r };
    case 'text': {
      const b = textbreite(e.text, e.groesse);
      const x1 = e.x - (e.anker === 'links' ? 0 : e.anker === 'mitte' ? b / 2 : b);
      return { x1, x2: x1 + b, y1: e.y - e.groesse * 0.72, y2: e.y + e.groesse * 0.2 };
    }
    default: {
      const [a, b] = e.teil === 'triole' ? [1.5, 0] : e.teil === 'wiederholung' && e.y < 0 ? [1.6, 0] : e.teil === 'pause' ? [1.7, 1.7] : [0.7, 0.7];
      const s = e.skala ?? 1;
      return { x1: e.x, x2: e.x + GLYPHEN[e.glyph].breite * s, y1: e.y - a * s, y2: e.y + b * s };
    }
  }
}

function grenzen(elemente: Element[]): [number, number] {
  const kaesten = elemente.map(kasten);
  return [Math.min(-3, ...kaesten.map((k) => k.y1)) - 0.8, Math.max(3, ...kaesten.map((k) => k.y2)) + 0.8];
}
