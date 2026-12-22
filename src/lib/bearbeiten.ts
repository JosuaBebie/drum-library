import type { Beat, Instrument, Key, Note } from './modell.ts';
import { kuerze, taktLaenge, type Taktart } from './zeit.ts';

// Alle Funktionen geben einen neuen Beat zurück und verändern den alten nie (wichtig für Rückgängig).

export const instrumentVon = (key: Key, id: string) => key.instrumente.find((i) => i.id === id);
const stimmeVon = (beat: Beat, n: Note) => instrumentVon(beat.key, n.instrument)?.stimme;

export const aufLinie = (key: Key, linie: number): Instrument[] => key.instrumente.filter((i) => i.linie === linie);

/**
 * Stellt die Regeln innerhalb jeder Stimme her: Gleichzeitige Noten haben eine gemeinsame Dauer, keine Note
 * klingt in die nächste oder über den Taktstrich, kein Instrument steht doppelt an derselben Stelle.
 */
export function ordne(beat: Beat): Beat {
  const ende = taktLaenge(beat.taktart);
  const gruppen = Map.groupBy(beat.noten, (n) => `${n.takt}|${stimmeVon(beat, n)}`);
  const noten = [...gruppen.values()].flatMap((gruppe) => {
    const starts = [...new Set(gruppe.map((n) => n.start))].sort((a, b) => a - b);
    return starts.flatMap((start, i) => {
      const akkord = gruppe.filter((n) => n.start === start);
      const platz = (starts[i + 1] ?? ende) - start;
      const dauer = kuerze(Math.min(...akkord.map((n) => n.dauer)), platz);
      return [...new Set(akkord.map((n) => n.instrument))].map((instrument) => ({ instrument, takt: akkord[0].takt, start, dauer }));
    });
  });
  // dauer 0: Zwei Noten liegen enger beieinander, als sich schreiben lässt.
  return { ...beat, noten: noten.filter((n) => n.dauer > 0) };
}

/** Setzt eine Note. null, wenn sie zu nah an einer Nachbarnote derselben Stimme läge. */
export function setzeNote(beat: Beat, note: Note): Beat | null {
  const stimme = stimmeVon(beat, note);
  const gleich = (n: Note) => n.takt === note.takt && n.start === note.start && stimmeVon(beat, n) === stimme;
  const roh = [...beat.noten.map((n) => (gleich(n) ? { ...n, dauer: note.dauer } : n)), note];
  const neu = ordne({ ...beat, noten: roh });
  const erwartet = new Set(roh.map((n) => `${n.takt}|${n.start}|${n.instrument}`)).size;
  return neu.noten.length === erwartet ? neu : null;
}

const selbe = (a: Note, b: Note) => a.instrument === b.instrument && a.takt === b.takt && a.start === b.start;

export const loescheNote = (beat: Beat, note: Note): Beat => ({ ...beat, noten: beat.noten.filter((n) => !selbe(n, note)) });

/** Das Instrument, zu dem ein Klick wechselt; undefined = der Klick löscht. */
export function naechstesInstrument(beat: Beat, note: Note): Instrument | undefined {
  const linie = instrumentVon(beat.key, note.instrument)?.linie;
  if (linie == null) return undefined;
  const reihe = aufLinie(beat.key, linie);
  return reihe.slice(reihe.findIndex((i) => i.id === note.instrument) + 1)
    .find((i) => !beat.noten.some((n) => selbe(n, { ...note, instrument: i.id })));
}

export function wechsleNote(beat: Beat, note: Note): Beat {
  const naechstes = naechstesInstrument(beat, note);
  const ohne = loescheNote(beat, note);
  return naechstes ? (setzeNote(ohne, { ...note, instrument: naechstes.id }) ?? beat) : ohne;
}

export function setzeTakte(beat: Beat, takte: number): Beat {
  return { ...beat, takte, noten: beat.noten.filter((n) => n.takt <= takte) };
}

export function setzeTaktart(beat: Beat, taktart: Taktart): Beat {
  const ende = taktLaenge(taktart);
  return ordne({ ...beat, taktart, noten: beat.noten.filter((n) => n.start < ende) });
}
