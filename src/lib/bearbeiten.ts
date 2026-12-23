import { passtWiederholung, wiederholungBei, type Beat, type Instrument, type Key, type Note, type Wiederholung } from './modell.ts';
import { triolenFenster } from './triolen.ts';
import { istTriolisch, kuerze, taktLaenge, type Taktart } from './zeit.ts';

// Alle Funktionen geben einen neuen Beat zurück und verändern den alten nie (wichtig für Rückgängig).

export const instrumentVon = (key: Key, id: string) => key.instrumente.find((i) => i.id === id);
const stimmeVon = (beat: Beat, n: Note) => instrumentVon(beat.key, n.instrument)?.stimme;

export const aufLinie = (key: Key, linie: number): Instrument[] => key.instrumente.filter((i) => i.linie === linie);

/**
 * Stellt die Regeln innerhalb jeder Stimme her: Gleichzeitige Noten haben eine gemeinsame Dauer, keine Note
 * klingt in die nächste oder über den Taktstrich, kein Instrument steht doppelt an derselben Stelle.
 */
export function ordne(beat: Beat): Beat {
  const gruppen = Map.groupBy(beat.noten, (n) => `${n.takt}|${stimmeVon(beat, n)}`);
  const noten = [...gruppen.values()].flatMap((gruppe) => {
    const ende = taktLaenge(beat.taktarten[gruppe[0].takt - 1]);
    const starts = [...new Set(gruppe.map((n) => n.start))].sort((a, b) => a - b);
    return starts.flatMap((start, i) => {
      const akkord = gruppe.filter((n) => n.start === start);
      const platz = (starts[i + 1] ?? ende) - start;
      const voll = Math.min(...akkord.map((n) => n.voll ?? n.dauer));
      const dauer = kuerze(voll, platz);
      return [...new Set(akkord.map((n) => n.instrument))].map((instrument): Note =>
        ({ instrument, takt: akkord[0].takt, start, dauer, ...(voll === dauer ? {} : { voll }) }));
    });
  });
  // dauer 0: Zwei Noten liegen enger beieinander, als sich schreiben lässt.
  return { ...beat, noten: noten.filter((n) => n.dauer > 0) };
}

/** Setzt eine Note. null, wenn sie zu nah an einer Nachbarnote derselben Stimme läge. */
export function setzeNote(beat: Beat, note: Note): Beat | null {
  const stimme = stimmeVon(beat, note);
  const gleich = (n: Note) => n.takt === note.takt && n.start === note.start && stimmeVon(beat, n) === stimme;
  const roh = [...beat.noten.map((n) => (gleich(n) ? { ...n, dauer: note.dauer, voll: note.voll } : n)), note];
  const neu = ordne({ ...beat, noten: roh });
  const erwartet = new Set(roh.map((n) => `${n.takt}|${n.start}|${n.instrument}`)).size;
  return neu.noten.length === erwartet ? neu : null;
}

const selbe = (a: Note, b: Note) => a.instrument === b.instrument && a.takt === b.takt && a.start === b.start;

/** Löscht Noten. Was sie gekürzt hatten, wird wieder so lang wie vorher, und halb gelöschte Triolen lösen sich auf. */
export function loescheNoten(beat: Beat, weg: Note[]): Beat {
  const rest = ordne({ ...beat, noten: beat.noten.filter((n) => !weg.some((w) => selbe(n, w))) });
  const stimme = (n: Note) => `${n.takt}|${stimmeVon(beat, n)}`;
  const vorher = Map.groupBy(beat.noten, stimme);
  const betroffen = Map.groupBy(weg, stimme);
  const noten = [...Map.groupBy(rest.noten, stimme)].flatMap(([s, gruppe]) => {
    const geloescht = betroffen.get(s);
    if (!geloescht) return gruppe;
    const fenster = triolenFenster(vorher.get(s)!, taktLaenge(beat.taktarten[gruppe[0].takt - 1]));
    // Liegt in einer Triole nichts mehr zwischen den geraden Schlägen, ist sie keine mehr: gleiche Note, ohne Triole.
    const aufgeloest = fenster.filter((f) => {
      const drin = (n: Note) => n.start >= f.start && n.start < f.ende;
      return geloescht.some(drin) && gruppe.filter(drin).every((n) => n.start % 3 === 0);
    });
    return gruppe.map((n) => (istTriolisch(n.dauer) && aufgeloest.some((f) => n.start >= f.start && n.start < f.ende)
      ? { ...n, dauer: n.dauer * 1.5, voll: undefined } : n));
  });
  return ordne({ ...rest, noten });
}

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
 * Setzt ein Wiederholungszeichen in den ersten freien Platz ab Takt `ab` und hängt nötigenfalls Takte an.
 * Geschriebene Noten werden nie überschrieben. null, wenn es keinen passenden Platz gibt.
 */
export function setzeWiederholung(beat: Beat, ab: number, takte: 1 | 2): Beat | null {
  const frei = (t: number) => t > beat.takte || (!wiederholungBei(beat, t) && !beat.noten.some((n) => n.takt === t));
  for (let takt = Math.max(ab, takte + 1); takt <= beat.takte + 1; takt++) {
    const neu: Wiederholung = { takt, takte };
    if (!passtWiederholung(neu) || !frei(takt) || !frei(takt + takte - 1)) continue;
    const lang = setzeTakte(beat, Math.max(beat.takte, takt + takte - 1));
    const wiederholungen = [...lang.wiederholungen, neu].sort((a, b) => a.takt - b.takt);
    return setzeTaktart({ ...lang, wiederholungen }, [], [4, 4]);
  }
  return null;
}

export const loescheWiederholungen = (beat: Beat, weg: Wiederholung[]): Beat =>
  ({ ...beat, wiederholungen: beat.wiederholungen.filter((w) => !weg.some((x) => x.takt === w.takt)) });
