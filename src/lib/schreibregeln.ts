import { GRUNDWERTE, istTriolisch, kuerze, taktLaenge, zaehlzeit, type Taktart } from './zeit.ts';

// Das Regelwerk der Darstellung. Hinein geht nur, WO geschlagen wird, heraus kommt, wie man es schreibt.
// Womit im Editor geschrieben wurde (16tel-Raster, Triolen-Raster …), spielt hier keine Rolle.
//
//  1. Eine Note reicht bis zum nächsten Schlag derselben Stimme, höchstens bis zum Ende ihrer Zählzeit.
//  2. Geht das nicht mit einer einzigen Note auf, endet sie auf der wichtigsten Stelle dazwischen.
//  3. Liegt ein Schlag neben dem geraden Raster, ist es eine Triole: die grösste, in die alles passt.
//     Über mehrere Zählzeiten (Vierteltriole) geht sie nur, wenn ihr zweiter und dritter Schlag da sind.
//  4. Länger als eine Zählzeit wird eine Note nur auf Wunsch (`lang`) und nur, solange Platz ist.
//  5. Pausen stehen nur, wo beide Stimmen schweigen, so gross wie möglich, nie über eine Zählzeit hinaus.
//  6. Balken verbinden alles mit Fähnchen innerhalb einer Zählzeit oder Triole.

export interface Einsatz { start: number; lang?: number }
export interface Ereignis { start: number; dauer: number }
/** Eine Triole. einheit = ein Drittel davon. */
export interface Fenster { start: number; ende: number; einheit: number }

const sortiert = (werte: number[]) => [...new Set(werte)].sort((a, b) => a - b);

/** Regel 3 für eine Stimme. `andere` sind die Schläge der anderen Stimme: Eine Vierteltriole kann auf beide verteilt sein. */
export function triolen(eigene: number[], andere: number[], taktart: Taktart): Fenster[] {
  const ende = taktLaenge(taktart);
  const ohneBedingung = zaehlzeit(taktart) === 72 ? 24 : 48;
  const fertig: Fenster[] = [];
  for (const laenge of [192, 96, 48, 24, 12]) {
    const einheit = laenge / 3;
    for (let start = 0; start + laenge <= ende; start += laenge) {
      if (fertig.some((f) => start < f.ende && start + laenge > f.start)) continue;
      const drin = (alle: number[]) => alle.filter((t) => t >= start && t < start + laenge).map((t) => t - start);
      const passt = (alle: number[]) => alle.every((t) => t % einheit === 0);
      const [e, a] = [drin(eigene), drin(andere)];
      if (!e.some((t) => t % 3) || !passt(e)) continue;
      const zusammen = passt(a) ? [...e, ...a] : e;
      if (laenge > ohneBedingung && !(zusammen.includes(einheit) && zusammen.includes(2 * einheit))) continue;
      fertig.push({ start, ende: start + laenge, einheit });
    }
  }
  return fertig.sort((a, b) => a.start - b.start);
}

const GERADE = GRUNDWERTE.flatMap((w) => (w > 6 ? [w * 1.5, w] : [w]));
/** Wie wichtig eine Stelle im Takt ist: Schlag vor Achtel vor 16tel. */
const gewicht = (t: number) => { let g = 3; while (t % (g * 2) === 0 && g < 192) g *= 2; return g; };

/** Regeln 1, 2 und 4 für eine Stimme. dauer 0 heisst: Der Schlag liegt zu nah am nächsten, um ihn zu schreiben. */
export function dauern(einsaetze: Einsatz[], fenster: Fenster[], taktart: Taktart): Ereignis[] {
  const ende = taktLaenge(taktart);
  const zz = zaehlzeit(taktart);
  return einsaetze.map(({ start, lang }, i) => {
    const naechster = einsaetze[i + 1]?.start ?? ende;
    const f = fenster.find((w) => start >= w.start && start < w.ende);
    if (f) return { start, dauer: Math.min(naechster, f.ende) - start };
    if (start % 3) return { start, dauer: 0 };
    const frei = Math.min(naechster, fenster.find((w) => w.start > start)?.start ?? ende) - start;
    if (lang) {
      const dauer = kuerze(lang, frei);
      if (dauer > zz && !istTriolisch(dauer)) return { start, dauer };
    }
    const anker = Math.floor(start / zz) * zz;
    const platz = Math.min(frei, anker + zz - start);
    if (GERADE.includes(platz)) return { start, dauer: platz };
    const wahl = GERADE.filter((w) => w < platz).sort((a, b) => gewicht(start - anker + b) - gewicht(start - anker + a) || b - a);
    return { start, dauer: wahl[0] ?? 0 };
  });
}

/**
 * Regel 5. `ereignisse` und `fenster` beider Stimmen zusammen, nach start geordnet.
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
      if (f) {
        // Mischen sich gerade Noten und Triolen, bleiben Reste, die keine ganze Triolennote lang sind: keine Pause.
        const rest = (t - f.start) % f.einheit;
        if (rest || platz < f.einheit) { t = Math.min(stopp, t + f.einheit - rest); continue; }
      }
      const werte = f ? [128, 64, 32, 16, 8, 4] : [192, 96, 48, 24, 12, 6, 3];
      const wert = werte.find((w) => w <= platz && (t - anker) % w === 0) ?? werte.find((w) => w <= platz);
      if (!wert) { t = stopp; continue; }
      ergebnis.push({ start: t, dauer: wert });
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

/** Regel 6: aufeinanderfolgende Achtel und kürzere innerhalb derselben Zählzeit oder Triole. */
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

export interface Schrift {
  oben: Ereignis[];
  unten: Ereignis[];
  triolenOben: Fenster[];
  triolenUnten: Fenster[];
  /** Die Klammern unten: Spielen beide Stimmen dieselbe Triole, reicht die Klammer oben. */
  klammernUnten: Fenster[];
  pausen: Ereignis[];
}

/** Wie ein Takt geschrieben wird. Noten derselben Stimme am selben Ort gelten als ein Schlag. */
export function schreibe(oben: Einsatz[], unten: Einsatz[], taktart: Taktart): Schrift {
  const stimme = (alle: Einsatz[]) => {
    const orte = Map.groupBy(alle, (e) => e.start);
    return sortiert([...orte.keys()]).map((start): Einsatz => {
      const wuensche = orte.get(start)!.map((e) => e.lang ?? 0);
      return { start, lang: Math.min(...wuensche) || undefined };
    });
  };
  const [o, u] = [stimme(oben), stimme(unten)];
  const [so, su] = [o, u].map((e) => e.map((x) => x.start));
  const triolenOben = triolen(so, su, taktart);
  const triolenUnten = triolen(su, so, taktart);
  const klammernUnten = triolenUnten.filter((f) => !triolenOben.some((h) => h.start <= f.start && h.ende >= f.ende));
  const eo = dauern(o, triolenOben, taktart), eu = dauern(u, triolenUnten, taktart);
  return {
    oben: eo, unten: eu, triolenOben, triolenUnten, klammernUnten,
    pausen: pausen(
      [...eo, ...eu].sort((a, b) => a.start - b.start),
      [...triolenOben, ...klammernUnten].sort((a, b) => a.start - b.start || b.ende - a.ende),
      taktart,
    ),
  };
}
