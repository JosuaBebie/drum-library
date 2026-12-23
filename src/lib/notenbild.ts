import { instrumentVon, ordne } from './bearbeiten.ts';
import { GLYPHEN, type Glyph } from './glyphen.ts';
import { TAKTE_PRO_ZEILE, wiederholungBei, type Beat, type Instrument, type Kopf, type Note, type Stimme, type Wiederholung } from './modell.ts';
import { triolenFenster, type Ereignis, type Fenster } from './triolen.ts';
import { gleicheTaktart, istTriolisch, schreibweise, taktLaenge, zaehlzeit, type Taktart } from './zeit.ts';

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
} as const;
export const ZEILENBREITE = MASS.kopf + TAKTE_PRO_ZEILE * MASS.takt + 0.3;

const HALS = 3.5;
const LINIENDICKE = 0.13;
const HALSDICKE = 0.12;
const BALKEN = 0.5;
const BALKENABSTAND = 0.75;

export type Element = { note?: Note; wiederholung?: Wiederholung; teil: 'system' | 'note' | 'pause' | 'balken' | 'triole' | 'wiederholung' } & (
  | { art: 'glyph'; glyph: Glyph; x: number; y: number }
  | { art: 'linie'; x1: number; y1: number; x2: number; y2: number; dicke: number }
  | { art: 'flaeche'; x: number; y: number; b: number; h: number }
  | { art: 'kreis'; x: number; y: number; r: number }
);
export interface Zeile { ersterTakt: number; takte: number; elemente: Element[]; oben: number; unten: number; breite: number }

export interface Geometrie {
  /** Pro Takt: linker und rechter Taktstrich und der Ort des ersten Schlags. */
  takte: { links: number; rechts: number; null: number; wechsel: boolean }[];
  proTick: number;
}

/**
 * Streng proportional: Im ganzen Beat ist gleiche Zeit gleich breit, unabhängig vom Inhalt. Sind alle Taktarten
 * gleich, sind es auch alle Takte. Sonst ist ein 3/4-Takt drei Viertel so breit wie ein 4/4-Takt daneben.
 */
export function geometrie(beat: Beat): Geometrie {
  const rand = MASS.takt - MASS.innen;
  const takte = beat.taktarten.map((art, i) => {
    const neu = i > 0 && !gleicheTaktart(art, beat.taktarten[i - 1]);
    const vorn = i % TAKTE_PRO_ZEILE === 0;
    return { laenge: taktLaenge(art), wechsel: neu, extra: neu && !vorn ? MASS.wechsel : 0 };
  });
  let proTick = MASS.innen / Math.max(...takte.map((t) => t.laenge));
  for (let i = 0; i < takte.length; i += TAKTE_PRO_ZEILE) {
    const zeile = takte.slice(i, i + TAKTE_PRO_ZEILE);
    const fest = zeile.reduce((s, t) => s + rand + t.extra, 0);
    proTick = Math.min(proTick, (TAKTE_PRO_ZEILE * MASS.takt - fest) / zeile.reduce((s, t) => s + t.laenge, 0));
  }
  let x: number = MASS.kopf;
  return {
    proTick,
    takte: takte.map((t, i) => {
      const links = i % TAKTE_PRO_ZEILE === 0 ? MASS.kopf : x;
      x = links + t.extra + rand + t.laenge * proTick;
      return { links, rechts: x, null: links + t.extra + MASS.randLinks, wechsel: t.wechsel };
    }),
  };
}

export const zeitX = (g: Geometrie, takt: number, ticks: number) => g.takte[takt - 1].null + ticks * g.proTick;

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

// ---------- Triolen und Pausen ----------

/**
 * Füllt die Lücken, in denen keine Stimme klingt, mit möglichst grossen Pausen, die nicht über eine Zählzeit
 * hinausgehen. Hände und Füsse teilen sich die Pausen. `ereignisse` und `fenster` sind nach start geordnet.
 */
export function pausen(ereignisse: Ereignis[], fenster: Fenster[], taktart: Taktart): Ereignis[] {
  const ende = taktLaenge(taktart);
  const zz = zaehlzeit(taktart);
  const ergebnis: Ereignis[] = [];

  const fuelle = (von: number, bis: number) => {
    let t = von;
    while (t < bis) {
      const f = fenster.find((w) => t >= w.start && t < w.ende);
      const anker = f ? f.start : Math.floor(t / zz) * zz;
      const naechstesFenster = fenster.find((w) => w.start > t)?.start ?? ende;
      const stopp = Math.min(bis, f ? f.ende : Math.min(anker + zz, naechstesFenster));
      const platz = stopp - t;
      if (!f && platz === 72 && t === anker) {
        ergebnis.push({ start: t, dauer: 72 });
        t = stopp;
        continue;
      }
      const werte = f ? [128, 64, 32, 16, 8, 4, 2, 1] : [192, 96, 48, 24, 12, 6, 3];
      if (f) {
        // Mischen sich gerade Noten und Triolen, bleiben Reste, die keine ganze Triolennote lang sind: keine Pause.
        const einheit = Math.min(...ereignisse.filter((e) => istTriolisch(e.dauer) && e.start >= f.start && e.start < f.ende).map((e) => e.dauer));
        const rest = (t - f.start) % einheit;
        if (rest || platz < einheit) { t = Math.min(stopp, t + einheit - rest); continue; }
      }
      const wert = werte.find((w) => w <= platz && (t - anker) % w === 0) ?? werte.find((w) => w <= platz);
      if (!wert) { t = stopp; continue; }
      // Kürzer als eine 64tel lässt sich nicht zeichnen, die Position stimmt trotzdem.
      if (wert >= 3) ergebnis.push({ start: t, dauer: wert });
      t += wert;
    }
  };

  let t = 0;
  for (const e of ereignisse) {
    fuelle(t, e.start);
    t = Math.max(t, e.start + e.dauer);
  }
  fuelle(t, ende);
  return ergebnis;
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

/** Balkengruppen: aufeinanderfolgende Achtel und kürzere innerhalb derselben Zählzeit oder Triole. */
export function balkengruppen<T extends Ereignis & { fahnen: number }>(akkorde: T[], fenster: Fenster[], zz: number): T[][] {
  const gruppen: T[][] = [];
  let zuletzt = '';
  for (const a of akkorde) {
    const lang = fenster.find((f) => f.ende - f.start > zz && a.start >= f.start && a.start < f.ende);
    const schluessel = a.fahnen === 0 ? '' : lang ? `t${lang.start}` : `z${Math.floor(a.start / zz)}`;
    if (schluessel && schluessel === zuletzt) gruppen.at(-1)!.push(a);
    else if (schluessel) gruppen.push([a]);
    zuletzt = schluessel;
  }
  return gruppen;
}

function zeichneStimme(
  raus: Element[], geo: Geometrie, taktart: Taktart, takt: number, stimme: Stimme, noten: { note: Note; instrument: Instrument }[],
  fenster: Fenster[], klammern: Fenster[], einsaetze: number[], versatz: (start: number) => number,
) {
  const auf = stimme === 'oben';
  const r = auf ? -1 : 1;
  const W = MASS.kopfbreite;

  const akkorde = [...Map.groupBy(noten, (n) => n.note.start)]
    .sort(([a], [b]) => a - b)
    .map(([start, gruppe]): Akkord => {
      const { wert, punkt } = schreibweise(gruppe[0].note.dauer);
      const ys = gruppe.map((n) => linieY(n.instrument.linie!));
      const x = zeitX(geo, takt, start) + versatz(start);
      const fahnen = FAHNEN[wert] ?? 0;
      const hoch = Math.min(...ys), tief = Math.max(...ys);
      return {
        start, dauer: gruppe[0].note.dauer, noten: gruppe, x, hoch, tief, wert, punkt, fahnen,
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
      if (a.punkt) raus.push({ art: 'glyph', teil: 'note', note, glyph: 'punkt', x: a.x + W + versetzt + 0.35, y: linie % 2 === 0 ? y - 0.5 : y });
      if (instrument.zeichen) {
        const mx = x + breite / 2, my = a.hoch - 1.15;
        raus.push({ art: 'kreis', teil: 'note', note, x: mx, y: my, r: 0.36 });
        if (instrument.zeichen === 'halboffen')
          raus.push({ art: 'linie', teil: 'note', note, x1: mx - 0.42, y1: my + 0.55, x2: mx + 0.42, y2: my - 0.55, dicke: 0.12 });
      }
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

  // Triolen: Ziffer, dazu eine Klammer, wenn nicht schon genau ein Balken die Gruppe zeigt.
  for (const f of klammern) {
    const drin = akkorde.filter((a) => a.start >= f.start && a.start < f.ende);
    // Noten der anderen Stimme und Pausen gehören mit in die Klammer.
    const letzte = Math.max(...einsaetze.filter((s) => s >= f.start && s < f.ende));
    const x1 = zeitX(geo, takt, f.start);
    const x2 = zeitX(geo, takt, letzte) + W;
    const kante = auf ? Math.min(-2.5, ...drin.map((a) => a.halsEnde)) : Math.max(2.5, ...drin.map((a) => a.halsEnde));
    const y = kante + r * 1.05;
    const m = (x1 + x2) / 2;
    raus.push({ art: 'glyph', teil: 'triole', glyph: 'triole', x: m - 0.63, y: y + 0.75 });
    const lueckenlos = drin.reduce((s, a) => s + a.dauer, 0) === f.ende - f.start;
    const einBalken = lueckenlos && gruppen.some((g) => g.length === drin.length && g.every((a, i) => a === drin[i]));
    if (einBalken) continue;
    const l = (ax: number, ay: number, bx: number, by: number) =>
      raus.push({ art: 'linie', teil: 'triole', x1: ax, y1: ay, x2: bx, y2: by, dicke: 0.12 });
    l(x1, y - r * 0.6, x1, y);
    l(x1, y, m - 0.95, y);
    l(m + 0.95, y, x2, y);
    l(x2, y, x2, y - r * 0.6);
  }
}

// ---------- Ganzer Beat ----------

export interface Optionen {
  /** Feste Zeilenhöhe aus dem Key statt aus dem Inhalt, damit im Editor beim Setzen nichts springt. */
  fest?: boolean;
  /** Nur die Noten, ohne System und Pausen (für die Vorschau beim Hovern). */
  nurNoten?: boolean;
}

export function notenbild(eingabe: Beat, { fest = false, nurNoten = false }: Optionen = {}): Zeile[] {
  const beat = ordne(eingabe);
  const alle = beat.noten.flatMap((note) => {
    const instrument = instrumentVon(beat.key, note.instrument);
    return instrument && instrument.linie !== null ? [{ note, instrument }] : [];
  });
  const proTakt = Map.groupBy(alle, (n) => n.note.takt);
  const geo = geometrie(beat);
  const zeilen: Zeile[] = [];

  for (let erster = 1; erster <= beat.takte; erster += TAKTE_PRO_ZEILE) {
    const takte = Math.min(TAKTE_PRO_ZEILE, beat.takte - erster + 1);
    const el: Element[] = [];
    const rechts = geo.takte[erster + takte - 2].rechts;
    const system = (x1: number, y1: number, x2: number, y2: number, dicke: number) =>
      el.push({ art: 'linie', teil: 'system', x1, y1, x2, y2, dicke });

    if (!nurNoten) {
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
      for (let i = 1; i <= takte; i++) {
        const x = geo.takte[erster + i - 2].rechts;
        if (erster + i - 1 === beat.takte) {
          system(x - 0.95, -2, x - 0.95, 2, 0.16);
          system(x - 0.25, -2, x - 0.25, 2, 0.5);
        } else system(x, -2, x, 2, 0.16);
      }
    }

    for (let takt = erster; takt < erster + takte; takt++) {
      const noten = proTakt.get(takt) ?? [];
      const oben = noten.filter((n) => n.instrument.stimme === 'oben');
      const unten = noten.filter((n) => n.instrument.stimme === 'unten');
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
        const ereignisse = (stimme: typeof noten): Ereignis[] =>
          [...new Map(stimme.map(({ note }) => [note.start, note])).values()].sort((a, b) => a.start - b.start);
        const [hand, fuss] = [ereignisse(oben), ereignisse(unten)];
        const [handTriolen, fussTriolen] = [hand, fuss].map((e) => triolenFenster(e, taktLaenge(art)));
        // Spielen beide Stimmen dieselbe Triole, reicht die Klammer oben.
        const nurFuss = fussTriolen.filter((f) => !handTriolen.some((h) => h.start <= f.start && h.ende >= f.ende));
        const alleEreignisse = [...hand, ...fuss].sort((a, b) => a.start - b.start);
        const alleTriolen = [...handTriolen, ...nurFuss].sort((a, b) => a.start - b.start || b.ende - a.ende);
        const ruhe = pausen(alleEreignisse, alleTriolen, art);
        const einsaetze = [...alleEreignisse, ...ruhe].map((e) => e.start);

        if (oben.length) zeichneStimme(teil, geo, art, takt, 'oben', oben, handTriolen, handTriolen, einsaetze, () => 0);
        if (unten.length) zeichneStimme(teil, geo, art, takt, 'unten', unten, fussTriolen, nurFuss, einsaetze, (start) =>
          oben.some((o) => o.note.start === start && unten.some((u) => u.note.start === start && Math.abs(u.instrument.linie! - o.instrument.linie!) <= 1))
            ? MASS.kopfbreite + 0.05 : 0);
        for (const p of ruhe) {
          const { wert, punkt } = schreibweise(p.dauer === 3 ? 6 : p.dauer);
          const x = zeitX(geo, takt, p.start);
          teil.push({ art: 'glyph', teil: 'pause', glyph: `pause${p.dauer === 3 ? 3 : wert}` as Glyph, x, y: wert === 192 ? -1 : 0 });
          if (punkt) teil.push({ art: 'glyph', teil: 'pause', glyph: 'punkt', x: x + 1.4, y: -0.5 });
        }
      }
      el.push(...(nurNoten ? teil.filter((e) => e.teil === 'note') : teil));
    }
    zeilen.push({ ersterTakt: erster, takte, elemente: el, oben: 0, unten: 0, breite: rechts + 0.3 });
  }

  const [oben, unten] = fest ? festeGrenzen(beat) : grenzen(zeilen.flatMap((z) => z.elemente));
  return zeilen.map((z) => ({ ...z, oben, unten }));
}

function festeGrenzen(beat: Beat): [number, number] {
  const linien = beat.key.instrumente.flatMap((i) => (i.linie === null ? [] : [i.linie]));
  return [linieY(Math.max(4, ...linien)) - 6.4, linieY(Math.min(-4, ...linien)) + 6.4];
}

function grenzen(elemente: Element[]): [number, number] {
  let oben = -3, unten = 3;
  for (const e of elemente) {
    const [a, b] = e.art === 'linie' ? [Math.min(e.y1, e.y2), Math.max(e.y1, e.y2)]
      : e.art === 'flaeche' ? [e.y, e.y + e.h]
        : e.art === 'kreis' ? [e.y - e.r, e.y + e.r]
          : e.teil === 'triole' ? [e.y - 1.5, e.y]
            : e.teil === 'wiederholung' && e.y < 0 ? [e.y - 1.6, e.y] : e.teil === 'pause' ? [e.y - 1.7, e.y + 1.7] : [e.y - 0.7, e.y + 0.7];
    oben = Math.min(oben, a);
    unten = Math.max(unten, b);
  }
  return [oben - 0.8, unten + 0.8];
}
