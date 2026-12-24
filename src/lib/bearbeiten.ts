import { passtWiederholung, type Beat, type Instrument, type Key, type Note, type Wiederholung } from './modell.ts';
import { schreibe } from './schreibregeln.ts';
import { taktLaenge, type Taktart } from './zeit.ts';

// Alle Funktionen geben einen neuen Beat zurück und verändern den alten nie (wichtig für Rückgängig).

export const instrumentVon = (key: Key, id: string) => key.instrumente.find((i) => i.id === id);
const stimmeVon = (beat: Beat, n: Note) => instrumentVon(beat.key, n.instrument)?.stimme;

export const aufLinie = (key: Key, linie: number): Instrument[] => key.instrumente.filter((i) => i.linie === linie);

/** Entfernt Doppelte und Noten, die zu nah an der nächsten derselben Stimme liegen, um sie zu schreiben. */
export function ordne(beat: Beat): Beat {
  const einmalig = [...new Map(beat.noten.map((n) => [`${n.takt}|${n.start}|${n.instrument}`, n])).values()];
  const noten = [...Map.groupBy(einmalig, (n) => n.takt)].flatMap(([takt, alle]) => {
    for (;;) {
      const zuNah = (['oben', 'unten'] as const).flatMap((stimme) => {
        const eigene = alle.filter((n) => stimmeVon(beat, n) === stimme);
        const start = schreibe(eigene, [], beat.taktarten[takt - 1]).oben.find((e) => !e.dauer)?.start;
        return eigene.filter((n) => n.start === start);
      });
      if (!zuNah.length) return alle;
      alle = alle.filter((n) => !zuNah.includes(n));
    }
  });
  return { ...beat, noten };
}

/** Setzt eine Note. null, wenn sie zu nah an einer Nachbarnote derselben Stimme läge. */
export function setzeNote(beat: Beat, note: Note): Beat | null {
  const stimme = stimmeVon(beat, note);
  const gleich = (n: Note) => n.takt === note.takt && n.start === note.start && stimmeVon(beat, n) === stimme;
  // Ein Akkord hat einen Hals und eine Länge: Die zuletzt gesetzte Note bestimmt, ob er lang klingt.
  const roh = [...beat.noten.map((n) => (gleich(n) ? { ...n, lang: note.lang } : n)), note];
  const neu = ordne({ ...beat, noten: roh });
  const erwartet = new Set(roh.map((n) => `${n.takt}|${n.start}|${n.instrument}`)).size;
  return neu.noten.length === erwartet ? neu : null;
}

const selbe = (a: Note, b: Note) => a.instrument === b.instrument && a.takt === b.takt && a.start === b.start;

export const loescheNoten = (beat: Beat, weg: Note[]): Beat =>
  ({ ...beat, noten: beat.noten.filter((n) => !weg.some((w) => selbe(n, w))) });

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
  if (!naechstes) return loescheNoten(beat, [note]);
  const ohne = { ...beat, noten: beat.noten.filter((n) => !selbe(n, note)) };
  return setzeNote(ohne, { ...note, instrument: naechstes.id }) ?? beat;
}

/** Neue Takte übernehmen die Taktart des letzten. */
export function setzeTakte(beat: Beat, takte: number): Beat {
  return {
    ...beat,
    takte,
    taktarten: Array.from({ length: takte }, (_, i) => beat.taktarten[i] ?? beat.taktarten.at(-1)!),
    noten: beat.noten.filter((n) => n.takt <= takte),
    wiederholungen: beat.wiederholungen.filter((w) => w.takt + w.takte - 1 <= takte),
  };
}

/** Ändert die Taktart der genannten Takte. Wiederholungen folgen ihrem Original. */
export function setzeTaktart(beat: Beat, takte: number[], taktart: Taktart): Beat {
  const taktarten = beat.taktarten.map((alt, i) => (takte.includes(i + 1) ? taktart : alt));
  for (const w of [...beat.wiederholungen].sort((a, b) => a.takt - b.takt))
    for (let t = w.takt; t < w.takt + w.takte; t++) taktarten[t - 1] = taktarten[t - 1 - w.takte];
  return ordne({ ...beat, taktarten, noten: beat.noten.filter((n) => n.start < taktLaenge(taktarten[n.takt - 1])) });
}

/**
 * Hängt ein Wiederholungszeichen hinter den letzten Takt. Vorhandene Takte bleiben, auch leere.
 * null, wenn davor zu wenig Takte stehen oder zwei Takte nicht mehr in die Zeile passen.
 */
export function setzeWiederholung(beat: Beat, takte: 1 | 2): Beat | null {
  const neu: Wiederholung = { takt: beat.takte + 1, takte };
  if (!passtWiederholung(neu)) return null;
  const lang = setzeTakte(beat, beat.takte + takte);
  return setzeTaktart({ ...lang, wiederholungen: [...lang.wiederholungen, neu] }, [], [4, 4]);
}

export const loescheWiederholungen = (beat: Beat, weg: Wiederholung[]): Beat =>
  ({ ...beat, wiederholungen: beat.wiederholungen.filter((w) => !weg.some((x) => x.takt === w.takt)) });
