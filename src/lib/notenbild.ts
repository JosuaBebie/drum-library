import { instrumentVon, ordne, selbe } from './bearbeiten.ts';
import { GLYPHEN, type Glyph } from './glyphen.ts';
import { angabeBei, SPRUENGE, TAKTE_PRO_ZEILE, wiederholungBei, type Beat, type Instrument, type Kopf, type Note, type Stimme, type Wiederholung, type Ziel } from './modell.ts';
import { balkengruppen, schreibe, type Ereignis, type Fenster } from './schreibregeln.ts';
import { gleicheTaktart, schreibweise, taktLaenge, zaehlsilbe, zaehlung, zaehlzeit, type Taktart } from './zeit.ts';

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
export const ZEILENBREITE = MASS.kopf + TAKTE_PRO_ZEILE * MASS.takt + 0.3;

const HALS = 3.5;
const LINIENDICKE = 0.13;
const HALSDICKE = 0.12;
const BALKEN = 0.5;
const BALKENABSTAND = 0.75;
/** Die Spitze des ^ liegt im Nullpunkt. */
const LAUT = 'M-5 11L0 0L5 11';
const KLAMMER = { links: 'M1 -6.5Q-3.4 0 1 6.5', rechts: 'M-1 -6.5Q3.4 0 -1 6.5' };

export type Element = { note?: Note; wiederholung?: Wiederholung; teil: 'system' | 'note' | 'pause' | 'balken' | 'triole' | 'wiederholung' | 'angabe' | 'zahl' } & (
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
export interface Zeile { ersterTakt: number; takte: number; elemente: Element[]; oben: number; unten: number; breite: number }

export interface Geometrie {
  /** Pro Takt: linker und rechter Taktstrich und der Ort des ersten Schlags. */
  takte: { links: number; rechts: number; null: number; wechsel: boolean }[];
  proTick: number;
}

/**
 * Der erste Takt jeder Zeile. Ein Wiederholungszeichen für zwei Takte steht auf dem Taktstrich dazwischen,
 * darum bricht die Zeile im Editor notfalls einen Takt früher um. Sonst sorgt ausgeschrieben() dafür, dass das nie nötig ist.
 */
export function zeilenanfaenge(beat: Beat, proZeile: number = TAKTE_PRO_ZEILE): number[] {
  const anfaenge = [1];
  for (;;) {
    const letzter = anfaenge.at(-1)!;
    let naechster = letzter + proZeile;
    if (naechster > beat.takte) return anfaenge;
    if (beat.wiederholungen.some((w) => w.takte === 2 && w.takt === naechster - 1)) naechster--;
    anfaenge.push(naechster);
  }
}

/**
 * Fiele ein Wiederholungszeichen für zwei Takte auf den Zeilenumbruch, stehen dort stattdessen die Noten selbst.
 * So hat jede Zeile gleich viele Takte, und niemand muss über den Umbruch zurückblättern. Der Beat bleibt, wie er ist.
 */
export function ausgeschrieben(beat: Beat, proZeile: number = TAKTE_PRO_ZEILE): Beat {
  const getrennt = beat.wiederholungen.filter((w) => w.takte === 2 && w.takt % proZeile === 0);
  if (!getrennt.length) return beat;
  const original = (takt: number): number => {
    const w = wiederholungBei(beat, takt);
    return w ? original(takt - w.takte) : takt;
  };
  return {
    ...beat,
    wiederholungen: beat.wiederholungen.filter((w) => !getrennt.includes(w)),
    noten: [...beat.noten, ...getrennt.flatMap((w) => [w.takt, w.takt + 1]).flatMap((takt) =>
      beat.noten.filter((n) => n.takt === original(takt)).map((n) => ({ ...n, takt })))],
  };
}

/**
 * Streng proportional: Im ganzen Beat ist gleiche Zeit gleich breit, unabhängig vom Inhalt. Sind alle Taktarten
 * gleich, sind es auch alle Takte. Sonst ist ein 3/4-Takt drei Viertel so breit wie ein 4/4-Takt daneben.
 */
export function geometrie(beat: Beat, proZeile: number = TAKTE_PRO_ZEILE): Geometrie {
  const anfaenge = zeilenanfaenge(beat, proZeile);
  const rand = MASS.takt - MASS.innen;
  const takte = beat.taktarten.map((art, i) => {
    const neu = i > 0 && !gleicheTaktart(art, beat.taktarten[i - 1]);
    const vorn = anfaenge.includes(i + 1);
    const flam = angabeBei(beat, i + 1)?.anfang && beat.noten.some((n) => n.flam && n.takt === i + 1 && n.start === 0);
    return { laenge: taktLaenge(art), wechsel: neu, extra: (neu && !vorn ? MASS.wechsel : 0) + (flam ? MASS.flam : 0) };
  });
  let proTick = MASS.innen / Math.max(...takte.map((t) => t.laenge));
  for (const [i, erster] of anfaenge.entries()) {
    const zeile = takte.slice(erster - 1, (anfaenge[i + 1] ?? Infinity) - 1);
    const fest = zeile.reduce((s, t) => s + rand + t.extra, 0);
    proTick = Math.min(proTick, (proZeile * MASS.takt - fest) / zeile.reduce((s, t) => s + t.laenge, 0));
  }
  let x: number = MASS.kopf;
  return {
    proTick,
    takte: takte.map((t, i) => {
      const links = anfaenge.includes(i + 1) ? MASS.kopf : x;
      x = links + t.extra + rand + t.laenge * proTick;
      return { links, rechts: x, null: links + t.extra + MASS.randLinks, wechsel: t.wechsel };
    }),
  };
}

export const zeitX = (g: Geometrie, takt: number, ticks: number) => g.takte[takt - 1].null + ticks * g.proTick;

/** Hier steht der Hals einer Note: bei den Händen rechts vom Kopf, bei den Füssen links. */
export const halsX = (g: Geometrie, takt: number, ticks: number, stimme: Stimme) =>
  zeitX(g, takt, ticks) + (stimme === 'oben' ? MASS.kopfbreite - HALSDICKE / 2 : HALSDICKE / 2);

export const linieY = (linie: number) => -linie / 2;

// ---------- Notenköpfe ----------

const KOPF: Record<Kopf, { viertel: Glyph; halb: Glyph; ganz: Glyph; ansatz: number }> = {
  normal: { viertel: 'normal', halb: 'normalHalb', ganz: 'normalGanz', ansatz: 0.17 },
  schraeg: { viertel: 'schraeg', halb: 'schraegHalb', ganz: 'schraegGanz', ansatz: 0.17 },
  kreuz: { viertel: 'kreuz', halb: 'kreuzHalb', ganz: 'kreuzGanz', ansatz: 0.44 },
  kreis: { viertel: 'kreis', halb: 'kreis', ganz: 'kreis', ansatz: 0 },
  'kreuz-kreis': { viertel: 'kreuzKreis', halb: 'kreuzKreisHalb', ganz: 'kreuzKreisGanz', ansatz: 0 },
  dreieck: { viertel: 'dreieck', halb: 'dreieckHalb', ganz: 'dreieckGanz', ansatz: -0.4 },
  'dreieck-leer': { viertel: 'dreieckLeer', halb: 'dreieckHalb', ganz: 'dreieckGanz', ansatz: -0.4 },
  raute: { viertel: 'raute', halb: 'rauteHalb', ganz: 'rauteGanz', ansatz: 0 },
  'raute-leer': { viertel: 'rauteLeer', halb: 'rauteHalb', ganz: 'rauteGanz', ansatz: 0 },
};
export const kopfGlyph = (kopf: Kopf, wert = 48): Glyph => KOPF[kopf][wert >= 192 ? 'ganz' : wert >= 96 ? 'halb' : 'viertel'];
const glyphBreite = (g: Glyph) => (g.startsWith('schraeg') ? MASS.kopfbreite : GLYPHEN[g].breite);

// ---------- Flam ----------

/** So gross ist die Vorschlagsnote, verglichen mit einer normalen. */
const KLEIN = 0.62;

/**
 * Kleine Achtel mit Strich durch den Hals, links von der Hauptnote und auf derselben Linie. Ein Bindebogen fehlt
 * mit Absicht: Am Schlagzeug ist er nicht nötig, und zwischen Händen und Füssen wäre er im Weg.
 * abstand ist der Weg vom linken Rand der kleinen Note zur Hauptnote.
 */
function flam(note: Note, { kopf, linie }: Instrument, auf: boolean, x: number, abstand: number): Element[] {
  const glyph = kopfGlyph(kopf);
  const b = glyphBreite(glyph) * KLEIN;
  const r = auf ? -1 : 1;
  const [links, y] = [x - abstand, linieY(linie!)];
  const hals = auf ? links + b - 0.05 : links + 0.05;
  // Nach unten zeigt das Fähnchen zurück zum Kopf und braucht dafür einen längeren Hals.
  const ende = y + r * (auf ? 2.1 : 2.7);
  const strich = (x1: number, y1: number, x2: number, y2: number, dicke: number): Element => ({ art: 'linie', teil: 'note', note, x1, y1, x2, y2, dicke });
  const hilfslinien = Array.from({ length: Math.max(0, Math.floor(Math.abs(linie!) / 2) - 2) }, (_, i) => linieY(Math.sign(linie!) * (6 + 2 * i)));
  return [
    ...hilfslinien.map((ly) => strich(links - 0.2, ly, links + b + 0.2, ly, LINIENDICKE)),
    { art: 'glyph', teil: 'note', note, glyph, x: links, y, skala: KLEIN },
    strich(hals, y + r * KOPF[kopf].ansatz * KLEIN, hals, ende, 0.09),
    { art: 'glyph', teil: 'note', note, glyph: auf ? 'fahne1oben' : 'fahne1unten', x: hals - 0.045, y: ende, skala: KLEIN },
    strich(hals - 0.45, ende - r * 1.2, hals + 0.6, ende - r * 0.45, 0.1),
  ];
}

// ---------- Stimmen ----------

interface Akkord extends Ereignis {
  noten: { note: Note; instrument: Instrument }[];
  x: number;
  hoch: number;
  tief: number;
  wert: number;
  punkt: boolean;
  fahnen: number;
  halsX: number;
  halsEnde: number;
}
const FAHNEN: Record<number, number> = { 24: 1, 12: 2, 6: 3 };

function zeichneStimme(
  raus: Element[], geo: Geometrie, taktart: Taktart, takt: number, stimme: Stimme, noten: { note: Note; instrument: Instrument }[],
  ereignisse: Ereignis[], fenster: Fenster[], klammern: Fenster[], einsaetze: number[], versatz: (start: number) => number,
  /** Noten beider Stimmen, deren Kringel und ^ über dieser Stimme stehen. */
  marken: { note: Note; instrument: Instrument }[] = [],
) {
  const auf = stimme === 'oben';
  const r = auf ? -1 : 1;
  const W = MASS.kopfbreite;

  const akkorde = ereignisse
    .map(({ start, dauer }): Akkord => {
      const gruppe = noten.filter((n) => n.note.start === start);
      const { wert, punkt } = schreibweise(dauer);
      const ys = gruppe.map((n) => linieY(n.instrument.linie!));
      const x = zeitX(geo, takt, start) + versatz(start);
      const fahnen = FAHNEN[wert] ?? 0;
      const hoch = Math.min(...ys), tief = Math.max(...ys);
      return {
        start, dauer, noten: gruppe, x, hoch, tief, wert, punkt, fahnen,
        halsX: auf ? x + W - HALSDICKE / 2 : x + HALSDICKE / 2,
        halsEnde: (auf ? hoch : tief) + r * (HALS + Math.max(0, fahnen - 2) * BALKENABSTAND),
      };
    });

  const gruppen = balkengruppen(akkorde, fenster, zaehlzeit(taktart));

  // Balken
  for (const g of gruppen) {
    if (g.length === 1) continue;
    const y = auf ? Math.min(...g.map((a) => a.halsEnde)) : Math.max(...g.map((a) => a.halsEnde));
    g.forEach((a) => (a.halsEnde = y));
    const balken = (x1: number, x2: number, ebene: number) => raus.push({
      art: 'flaeche', teil: 'balken', x: x1 - HALSDICKE / 2, b: x2 - x1 + HALSDICKE, h: BALKEN,
      y: auf ? y + ebene * BALKENABSTAND : y - ebene * BALKENABSTAND - BALKEN,
    });
    balken(g[0].halsX, g.at(-1)!.halsX, 0);
    for (let ebene = 1; ebene < 3; ebene++) {
      for (let i = 0; i < g.length; i++) {
        if (g[i].fahnen <= ebene) continue;
        let j = i;
        while (j + 1 < g.length && g[j + 1].fahnen > ebene) j++;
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
    const sortiert = [...a.noten].sort((m, n) => (auf ? m.instrument.linie! - n.instrument.linie! : n.instrument.linie! - m.instrument.linie!));
    let vorher = { linie: Infinity, versetzt: true };
    let versetzt = 0;
    for (const { note, instrument } of sortiert) {
      const linie = instrument.linie!;
      const y = linieY(linie);
      // Köpfe auf benachbarten Linien stehen abwechselnd links und rechts vom Hals.
      const anders = Math.abs(linie - vorher.linie) <= 1 && !vorher.versetzt;
      vorher = { linie, versetzt: anders };
      const glyph = kopfGlyph(instrument.kopf, a.wert);
      const breite = glyphBreite(glyph);
      const dx = anders ? r * -(W - HALSDICKE) : 0;
      if (anders && auf) versetzt = W;
      const x = a.x + dx + (auf && a.wert < 192 && !anders ? W - breite : 0);
      for (let l = 6; l <= Math.abs(linie); l += 2) {
        const ly = linieY(Math.sign(linie) * l);
        raus.push({ art: 'linie', teil: 'note', note, x1: a.x + dx - 0.4, x2: a.x + dx + breite + 0.4, y1: ly, y2: ly, dicke: LINIENDICKE });
      }
      raus.push({ art: 'glyph', teil: 'note', note, glyph, x, y });
      if (a.punkt) raus.push({ art: 'glyph', teil: 'note', note, glyph: 'punkt', x: a.x + W + versetzt + (a.noten.some((n) => n.note.akzent === 'leise') ? 1 : 0.35), y: linie % 2 === 0 ? y - 0.5 : y });
      if (note.akzent === 'leise') {
        raus.push({ art: 'strich', teil: 'note', note, x: x - 0.4, y, pfad: KLAMMER.links, dicke: 0.15 });
        raus.push({ art: 'strich', teil: 'note', note, x: x + breite + 0.55, y, pfad: KLAMMER.rechts, dicke: 0.15 });
      }
    }
    // Die Vorschlagsnote nimmt sich bis zum Schlag davor so viel Platz, dass ihr Fähnchen frei steht.
    const davor = Math.max(...einsaetze.filter((s) => s < a.start), -Infinity);
    const platz = davor < 0 ? 1.15 : (a.start - davor) * geo.proTick - W - 0.05;
    for (const { note, instrument } of sortiert) {
      if (!note.flam) continue;
      const klammer = note.akzent === 'leise' ? 0.45 : 0;
      raus.push(...flam(note, instrument, auf, a.x, Math.max(0.85 + klammer, Math.min(1.5 + klammer, platz))));
    }
    if (a.wert >= 192) continue;
    const { note, instrument } = sortiert[0];
    raus.push({
      art: 'linie', teil: 'note', note, x1: a.halsX, x2: a.halsX, dicke: HALSDICKE,
      y1: (auf ? a.tief : a.hoch) + r * KOPF[instrument.kopf].ansatz, y2: a.halsEnde,
    });
    if (a.fahnen && !mitBalken.has(a))
      raus.push({ art: 'glyph', teil: 'note', note, glyph: `fahne${a.fahnen}${auf ? 'oben' : 'unten'}` as Glyph, x: a.halsX - HALSDICKE / 2, y: a.halsEnde });
  }

  // Kringel und ^ stehen immer oben, über Hälsen, Balken und Notenlinien, auch wenn die Note den Hals nach unten hat.
  const raender = new Map(akkorde.map((a) => [a.start, a.halsEnde]));
  for (const [start, gruppe] of Map.groupBy(marken, (m) => m.note.start)) {
    const akkord = akkorde.find((a) => a.start === start);
    // Schlagen nur die Füsse, steht das Zeichen über allen Balken des Takts, nicht zwischen den Köpfen der Hände.
    const hals = !akkord ? Math.min(...akkorde.map((a) => a.halsEnde)) : akkord.wert >= 192 ? akkord.hoch - 0.6 : akkord.halsEnde;
    let y = Math.min(-2.2, hals, ...gruppe.map((m) => linieY(m.instrument.linie!) - 0.6));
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

  // Triolen: Ziffer, dazu eine Klammer, wenn nicht schon genau ein Balken die Gruppe zeigt.
  for (const f of klammern) {
    const drin = akkorde.filter((a) => a.start >= f.start && a.start < f.ende);
    // Noten der anderen Stimme und Pausen gehören mit in die Klammer.
    const letzte = Math.max(...einsaetze.filter((s) => s >= f.start && s < f.ende));
    // Klammer und Ziffer richten sich nach den Hälsen, nicht nach den Köpfen daneben.
    const x1 = halsX(geo, takt, f.start, stimme);
    const x2 = halsX(geo, takt, letzte, stimme);
    const enden = [...raender].flatMap(([start, y]) => (start >= f.start && start < f.ende ? [y] : []));
    const y = (auf ? Math.min(-2.5, ...enden) : Math.max(2.5, ...enden)) + r * 1.05;
    const lueckenlos = drin.reduce((s, a) => s + a.dauer, 0) === f.ende - f.start;
    const einBalken = lueckenlos && gruppen.some((g) => g.length === drin.length && g.every((a, i) => a === drin[i]));
    const m = einBalken ? (drin[0].halsX + drin.at(-1)!.halsX) / 2 : (x1 + x2) / 2;
    raus.push({ art: 'glyph', teil: 'triole', glyph: 'triole', x: m - 0.63, y: y + 0.75 });
    if (einBalken) continue;
    const l = (ax: number, ay: number, bx: number, by: number) =>
      raus.push({ art: 'linie', teil: 'triole', x1: ax, y1: ay, x2: bx, y2: by, dicke: 0.12 });
    l(x1, y - r * 0.6, x1, y);
    l(x1, y, m - 0.95, y);
    l(m + 0.95, y, x2, y);
    l(x2, y, x2, y - r * 0.6);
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

const SCHRIFT = { text: 2.2, zahl: 1.8, klammer: 1.9 };
/** Im Editor sind die Noten grösser, die Schrift darüber soll es nicht sein. */
const SCHRIFT_FEST = { text: 1.75, zahl: 1.35, klammer: 1.6 };
/** Grob geschätzt, reicht um Überlappungen zu vermeiden. */
const textbreite = (text: string, groesse: number) => [...text].length * groesse * 0.6;

/**
 * Alles über den Noten. Jedes Stück sitzt so tief, wie es der Platz darunter erlaubt: zuerst die Zählzahlen, dann
 * Texte und Zeichen, zuoberst die Klammern. Was sich in die Quere käme, rückt nach oben.
 */
function ueberDenNoten(beat: Beat, geo: Geometrie, zeile: Zeile, oben: number, fest: boolean, schritt: number | undefined, grenze: number, taktzahlen: boolean): Element[] {
  const schrift = fest ? SCHRIFT_FEST : SCHRIFT;
  const raus: Element[] = [];
  const belegt = zeile.elemente.filter((e) => e.teil !== 'system').map(kasten);
  const frei = (x1: number, x2: number) => Math.min(-2.3, ...belegt.filter((k) => k.x1 < x2 + 0.3 && k.x2 > x1 - 0.3).map((k) => k.y1)) - 0.55;
  const lege = (...elemente: Element[]) => { raus.push(...elemente); belegt.push(...elemente.map(kasten)); };
  const takte = Array.from({ length: zeile.takte }, (_, i) => zeile.ersterTakt + i);

  // Über dem Schlüssel ist fast immer frei. Dünn, damit sie nicht wie eine Zählzahl aussieht.
  if (taktzahlen) lege({ art: 'text', teil: 'angabe', x: 0, y: -2.75, text: String(zeile.ersterTakt), groesse: 1.9, fett: false, anker: 'links' });

  const stimmen = new Map<string, Set<Stimme>>();
  for (const n of beat.noten) {
    const i = instrumentVon(beat.key, n.instrument);
    if (!i || i.linie === null) continue;
    const ort = `${n.takt} ${n.start}`;
    stimmen.set(ort, (stimmen.get(ort) ?? new Set()).add(i.stimme));
  }
  const zahlen = takte.flatMap((takt) => {
    const art = beat.taktarten[takt - 1];
    const bleibend = new Set(beat.noten.filter((n) => n.takt === takt && n.zahl).map((n) => n.start));
    const raster = schritt && !wiederholungBei(beat, takt) ? zaehlung(art, schritt).filter((z) => !bleibend.has(z.start)) : [];
    // Die Zahl steht über dem Hals. Klingen nur die Füsse, ist das der linke, ausser sie stiesse dort an die Zahl davor.
    let davor = -Infinity;
    return [...[...bleibend].map((start) => ({ start, text: zaehlsilbe(art, start) })), ...raster].sort((a, b) => a.start - b.start).map(({ start, text }) => {
      const hier = stimmen.get(`${takt} ${start}`);
      const links = halsX(geo, takt, start, 'unten');
      const x = hier?.size === 1 && hier.has('unten') && links - davor >= schrift.zahl * 0.7 ? links : halsX(geo, takt, start, 'oben');
      davor = x;
      return { ort: { takt, start }, text, blass: !bleibend.has(start), x };
    });
  });
  // Im Editor bleibt die Höhe beim Setzen gleich, solange nichts so hoch hinaufragt.
  const hoehe = Math.min(fest ? oben + 1.4 : Infinity, ...zahlen.map(({ x }) => frei(x - 0.6, x + 0.6)));
  lege(...zahlen.map(({ x, text, ort, blass }): Element =>
    ({ art: 'text', teil: 'zahl', x, y: hoehe, text, groesse: schrift.zahl, fett: !blass || /\d/.test(text), anker: 'mitte', ort, ...(blass ? { blass } : {}) })));
  if (fest) belegt.push({ x1: -Infinity, x2: Infinity, y1: hoehe - schrift.zahl * 0.72, y2: hoehe });

  for (const takt of takte) {
    const a = angabeBei(beat, takt);
    if (!a) continue;
    const { links, rechts } = geo.takte[takt - 1];
    if (a.ziel || a.text) {
      const vorn = a.ziel ? 2.6 : 0;
      const groesse = schrift.text * Math.min(1, (grenze - vorn) / textbreite(a.text ?? '', schrift.text));
      const b = vorn + textbreite(a.text ?? '', groesse);
      const x = Math.max(0, Math.min(links + 0.2, grenze - b));
      const y = frei(x, x + b);
      const teile: Element[] = a.ziel ? zielzeichen(a.ziel, x + 1, y - 0.85) : [];
      if (a.text) teile.push({ art: 'text', teil: 'angabe', x: x + vorn, y, text: a.text, groesse, fett: true, anker: 'links' });
      lege(...teile);
    }
    if (a.sprung) {
      const text = SPRUENGE[a.sprung];
      const hinten = a.sprung === 'zu-coda' ? 2.5 : 0;
      const x2 = rechts - 0.2;
      const y = frei(x2 - hinten - textbreite(text, schrift.text), x2);
      lege({ art: 'text', teil: 'angabe', x: x2 - hinten, y, text, groesse: schrift.text, fett: false, anker: 'rechts' }, ...(hinten ? zielzeichen('coda', x2 - 0.95, y - 0.85) : []));
    }
    if (a.ende && a.ende > 2) {
      const text = `${a.ende}×`;
      lege({ art: 'text', teil: 'angabe', x: rechts, y: frei(rechts - textbreite(text, schrift.klammer), rechts), text, groesse: schrift.klammer, fett: true, anker: 'rechts' });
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
  /** Für den Editor: feste Zeilenhöhe aus dem Key, damit beim Setzen nichts springt, und Wiederholungszeichen bleiben immer stehen. */
  fest?: boolean;
  /** Zeichnet nur diese Noten, ohne System und Pausen, aber so lang wie im ganzen Beat (für die Vorschau beim Hovern). */
  nur?: Note[];
  /** Schreibt über den Anfang jeder Zeile die Nummer ihres ersten Takts. */
  taktzahlen?: boolean;
  /** Abstand der Zählzahlen, die beim Bearbeiten über den Noten stehen. */
  schritt?: number;
}

export function notenbild(eingabe: Beat, { proZeile = TAKTE_PRO_ZEILE, fest = false, nur, schritt, taktzahlen = false }: Optionen = {}): Zeile[] {
  const beat = ordne(fest || nur ? eingabe : ausgeschrieben(eingabe, proZeile));
  const alle = beat.noten.flatMap((note) => {
    const instrument = instrumentVon(beat.key, note.instrument);
    return instrument && instrument.linie !== null ? [{ note, instrument }] : [];
  });
  const proTakt = Map.groupBy(alle, (n) => n.note.takt);
  const geo = geometrie(beat, proZeile);
  const anfaenge = zeilenanfaenge(beat, proZeile);
  const zeilen: Zeile[] = [];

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
          const breite = ziffern.length * 1.6;
          ziffern.forEach((glyph, k) => el.push({ art: 'glyph', teil: 'system', glyph, x: mitte - breite / 2 + k * 1.6, y: i === 0 ? -1 : 1 }));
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

    for (let takt = erster; takt < erster + takte; takt++) {
      const noten = proTakt.get(takt) ?? [];
      let oben = noten.filter((n) => n.instrument.stimme === 'oben');
      let unten = noten.filter((n) => n.instrument.stimme === 'unten');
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
        const einsaetzeVon = (stimme: typeof noten) => stimme.map(({ note }) => ({ start: note.start, lang: note.lang }));
        const schrift = schreibe(einsaetzeVon(oben), einsaetzeVon(unten), art);
        if (nur) {
          const gezeigt = (stimme: typeof noten) => stimme.filter(({ note }) => nur.some((n) => selbe(n, note)));
          [oben, unten] = [gezeigt(oben), gezeigt(unten)];
          schrift.oben = schrift.oben.filter((e) => oben.some((n) => n.note.start === e.start));
          schrift.unten = schrift.unten.filter((e) => unten.some((n) => n.note.start === e.start));
        }
        const einsaetze = [...schrift.oben, ...schrift.unten, ...schrift.pausen].map((e) => e.start);

        const marken = [...oben, ...unten].filter((n) => n.instrument.zeichen || n.note.akzent === 'laut');
        if (oben.length || marken.length) zeichneStimme(teil, geo, art, takt, 'oben', oben, schrift.oben, schrift.triolenOben, schrift.triolenOben, einsaetze, () => 0, marken);
        if (unten.length) zeichneStimme(teil, geo, art, takt, 'unten', unten, schrift.unten, schrift.triolenUnten, schrift.klammernUnten, einsaetze, (start) =>
          oben.some((o) => o.note.start === start && unten.some((u) => u.note.start === start && Math.abs(u.instrument.linie! - o.instrument.linie!) <= 1))
            ? MASS.kopfbreite + 0.05 : 0);
        for (const p of schrift.pausen) {
          const { wert, punkt } = schreibweise(p.dauer === 3 ? 6 : p.dauer);
          const x = zeitX(geo, takt, p.start);
          teil.push({ art: 'glyph', teil: 'pause', glyph: `pause${p.dauer === 3 ? 3 : wert}` as Glyph, x, y: wert === 192 ? -1 : 0 });
          if (punkt) teil.push({ art: 'glyph', teil: 'pause', glyph: 'punkt', x: x + 1.4, y: -0.5 });
        }
      }
      el.push(...(nur ? teil.filter((e) => e.teil === 'note' || e.teil === 'balken') : teil));
    }
    zeilen.push({ ersterTakt: erster, takte, elemente: el, oben: 0, unten: 0, breite: rechts + 0.3 });
  }

  let [oben, unten] = grenzen(zeilen.flatMap((z) => z.elemente));
  if (fest) {
    const [festOben, festUnten] = festeGrenzen(beat);
    [oben, unten] = [Math.min(oben, festOben), Math.max(unten, festUnten)];
  }
  // Nur Zeilen, über denen wirklich etwas steht, werden höher.
  const grenze = Math.max(...zeilen.map((z) => z.breite)) - 0.3;
  return zeilen.map((z) => {
    const drueber = nur ? [] : ueberDenNoten(beat, geo, z, oben, fest, schritt, grenze, taktzahlen);
    return { ...z, elemente: [...z.elemente, ...drueber], oben: Math.min(oben, ...drueber.map((e) => kasten(e).y1 - 0.4)), unten };
  });
}

function festeGrenzen(beat: Beat): [number, number] {
  const linien = beat.key.instrumente.flatMap((i) => (i.linie === null ? [] : [i.linie]));
  return [linieY(Math.max(4, ...linien)) - 6.5, linieY(Math.min(-4, ...linien)) + 6.9];
}

function kasten(e: Element): { x1: number; x2: number; y1: number; y2: number } {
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
