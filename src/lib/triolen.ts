import { istTriolisch } from './zeit.ts';

export interface Ereignis { start: number; dauer: number }
export interface Fenster { start: number; ende: number }

/**
 * Findet die Triolengruppen einer Stimme in einem Takt. Eine Gruppe umfasst drei gleiche Werte. Steht nur
 * «lang + kurz» (Shuffle), ist sie anderthalbmal so lang wie die lange Note.
 */
export function triolenFenster(ereignisse: Ereignis[], taktEnde: number): Fenster[] {
  const triolisch = ereignisse.filter((e) => istTriolisch(e.dauer));
  const roh = triolisch.map((e): Fenster => {
    const fenster = (laenge: number) => {
      const start = Math.floor(e.start / laenge) * laenge;
      return { start, ende: start + laenge };
    };
    const kurz = fenster(e.dauer * 1.5);
    const passt = e.start + e.dauer <= kurz.ende;
    const partner = triolisch.some((p) => p !== e && p.dauer < e.dauer && p.start >= kurz.start && p.start < kurz.ende);
    if (passt && partner) return kurz;
    let laenge = e.dauer * 3;
    while (e.start + e.dauer > fenster(laenge).ende && laenge < taktEnde) laenge *= 2;
    return fenster(laenge);
  });
  // Überlappende Fenster sind ineinander geschachtelt: Das grössere gewinnt.
  return roh
    .sort((a, b) => a.start - b.start || b.ende - a.ende)
    .reduce<Fenster[]>((fertig, f) => {
      const letztes = fertig.at(-1);
      if (letztes && f.start < letztes.ende) letztes.ende = Math.max(letztes.ende, f.ende);
      else fertig.push({ ...f });
      return fertig;
    }, [])
    .map((f) => ({ start: f.start, ende: Math.min(f.ende, taktEnde) }));
}
