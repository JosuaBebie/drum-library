import { elternpfad, type Eintrag } from './pfade.ts';

export interface Fund { eintrag: Eintrag; zusatz: string; kapitel: string }

/** Gross und klein, Akzente und Apostrophe spielen keine Rolle. */
const einfach = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f'’`´]/g, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
/** Ohne Lücken, damit «hihat» auch «Hi-Hat» findet. */
const dicht = (t: string) => t.replaceAll(' ', '');

/**
 * Findet Kapitel und Stücke, bei denen jedes Wort im Namen, im Kapitel oder in den Angaben vorkommt. `angaben` nennt pro
 * Pfad zum Beispiel Interpret und Drummer. Treffer im Namen kommen zuerst.
 */
export function suche(baum: Eintrag[], eingabe: string, angaben: Record<string, string[]> = {}): Fund[] {
  const worte = einfach(eingabe).split(' ').filter(Boolean);
  if (!worte.length) return [];
  const funde: (Fund & { rang: number })[] = [];
  const gehe = (eintraege: Eintrag[]) => {
    for (const eintrag of eintraege) {
      const name = einfach(eintrag.name);
      const kapitel = elternpfad(eintrag.pfad).split('/').join(' / ');
      const extra = angaben[eintrag.pfad] ?? [eintrag.gesperrt?.interpret, eintrag.gesperrt?.drummer].filter((t) => t !== undefined);
      const felder = [name, einfach(kapitel), ...extra.map(einfach)];
      const drin = (wort: string, in_: string[]) => in_.some((f) => f.includes(wort) || dicht(f).includes(wort));
      if (worte.every((w) => drin(w, felder))) {
        const rang = name.startsWith(worte[0]) ? 0 : worte.every((w) => drin(w, [name])) ? 1 : 2;
        funde.push({ eintrag, zusatz: extra[0] ?? '', kapitel, rang });
      }
      if (eintrag.kinder) gehe(eintrag.kinder);
    }
  };
  gehe(baum);
  return funde.sort((a, b) => a.rang - b.rang).map(({ rang: _, ...f }) => f);
}
