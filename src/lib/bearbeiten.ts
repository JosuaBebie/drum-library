import { taktnummern } from './ablauf.ts';
import { angabeBei, passtWiederholung, wiederholungBei, type Akzent, type Beat, type Instrument, type Key, type Note, type Taktangabe, type Wiederholung } from './modell.ts';
import { schreibe } from './schreibregeln.ts';
import { taktLaenge, wunschLaenge, type Taktart } from './zeit.ts';

// Alle Funktionen geben einen neuen Beat zurück und verändern den alten nie (wichtig für Rückgängig).

export const instrumentVon = (key: Key, id: string) => key.instrumente.find((i) => i.id === id);

export const aufLinie = (key: Key, linie: number): Instrument[] => key.instrumente.filter((i) => i.linie === linie);

/** Entfernt Doppelte und Noten, die zu nah an der nächsten liegen, um sie zu schreiben. */
export function ordne(beat: Beat): Beat {
  const einmalig = [...new Map(beat.noten.map((n) => [`${n.takt}|${n.start}|${n.instrument}`, n])).values()];
  const noten = [...Map.groupBy(einmalig, (n) => n.takt)].flatMap(([takt, alle]) => {
    for (;;) {
      const zuNah = schreibe(alle, beat.taktarten[takt - 1]).schlaege.find((e) => !e.dauer);
      if (!zuNah) return alle;
      alle = alle.filter((n) => n.start !== zuNah.start);
    }
  });
  return { ...beat, noten };
}

/** Setzt Noten zu den vorhandenen dazu. null, wenn eine zu nah an einer Nachbarnote läge. */
export function setzeNoten(beat: Beat, dazu: Note[]): Beat | null {
  // Ein Akkord hat einen Hals und eine Länge: Die zuletzt gesetzte Note bestimmt, ob er lang klingt.
  const roh = [...beat.noten.map((n) => {
    const neu = dazu.find((d) => n.takt === d.takt && n.start === d.start);
    return neu ? { ...n, lang: neu.lang } : n;
  }), ...dazu];
  const neu = ordne({ ...beat, noten: roh });
  const erwartet = new Set(roh.map((n) => `${n.takt}|${n.start}|${n.instrument}`)).size;
  return neu.noten.length === erwartet ? neu : null;
}

export const setzeNote = (beat: Beat, note: Note) => setzeNoten(beat, [note]);

export const selbe = (a: Note, b: Note) => a.instrument === b.instrument && a.takt === b.takt && a.start === b.start;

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

/** Ohne → laut → leise → ohne. Steht über dem Schlag schon ein ^ von einer anderen Note, geht es gleich zu leise. */
export function naechsterAkzent(beat: Beat, note: Note): Akzent | undefined {
  if (note.akzent) return note.akzent === 'laut' ? 'leise' : undefined;
  const schonLaut = beat.noten.some((n) => n.takt === note.takt && n.start === note.start && n.akzent === 'laut');
  return schonLaut ? 'leise' : 'laut';
}

export function wechsleAkzent(beat: Beat, note: Note): Beat {
  const akzent = naechsterAkzent(beat, note);
  return { ...beat, noten: beat.noten.map((n) => {
    if (!selbe(n, note)) return n;
    const { akzent: _, ...ohne } = n;
    return akzent ? { ...ohne, akzent } : ohne;
  }) };
}

/** Macht aus allen genannten Noten Flams, oder wieder einfache Noten, wenn schon alle welche sind. */
export function wechsleFlam(beat: Beat, noten: Note[]): Beat {
  const gemeint = (n: Note) => noten.some((m) => selbe(m, n));
  const weg = beat.noten.filter(gemeint).every((n) => n.flam);
  return { ...beat, noten: beat.noten.map((n) => {
    if (!gemeint(n)) return n;
    const { flam: _, ...ohne } = n;
    return weg ? ohne : { ...ohne, flam: true };
  }) };
}

/** Neue Takte übernehmen die Taktart des letzten. */
export function setzeTakte(beat: Beat, takte: number): Beat {
  return {
    ...beat,
    takte,
    taktarten: Array.from({ length: takte }, (_, i) => beat.taktarten[i] ?? beat.taktarten.at(-1)!),
    noten: beat.noten.filter((n) => n.takt <= takte),
    wiederholungen: beat.wiederholungen.filter((w) => w.takt + w.takte - 1 <= takte),
    angaben: beat.angaben.filter((a) => a.takt <= takte),
  };
}

/** Kopierte Noten: Abstand zur ersten Note in Ticks, damit sie sich an jeder Stelle einfügen lassen. */
export type Kopie = { instrument: string; abstand: number; lang?: number; akzent?: Akzent; flam?: true; zahl?: true }[];

const taktanfang = (beat: Beat, takt: number) => beat.taktarten.slice(0, takt - 1).reduce((s, t) => s + taktLaenge(t), 0);

export function kopiere(beat: Beat, noten: Note[]): Kopie {
  const orte = noten.map((n) => taktanfang(beat, n.takt) + n.start);
  const erste = Math.min(...orte);
  return noten.map((n, i) => ({ instrument: n.instrument, abstand: orte[i] - erste, ...(n.lang ? { lang: n.lang } : {}), ...(n.akzent ? { akzent: n.akzent } : {}), ...(n.flam ? { flam: n.flam } : {}), ...(n.zahl ? { zahl: n.zahl } : {}) }));
}

/**
 * Fügt eine Kopie so ein, dass ihre erste Note an der genannten Stelle steht. Vorhandene Noten bleiben, fehlende Takte
 * kommen hinten dazu. Geht es nicht ganz, wird nichts eingefügt und der Grund kommt als Text zurück.
 */
export function fuegeEin(beat: Beat, kopie: Kopie, takt: number, start: number): { beat: Beat; noten: Note[] } | string {
  if (kopie.some((k) => (instrumentVon(beat.key, k.instrument)?.linie ?? null) === null)) return 'Ein kopiertes Instrument fehlt im Key dieses Beats';
  let ziel = beat;
  const noten: Note[] = [];
  for (const { instrument, abstand, lang, akzent, flam, zahl } of kopie) {
    let t = takt, s = start + abstand;
    for (;; t++) {
      if (t > ziel.takte) ziel = setzeTakte(ziel, t);
      const laenge = taktLaenge(ziel.taktarten[t - 1]);
      if (s < laenge) break;
      s -= laenge;
    }
    if (wiederholungBei(ziel, t)) return `In Takt ${taktnummern(ziel)[t - 1]} steht eine Wiederholung. Lösch sie zuerst.`;
    const wunsch = lang && wunschLaenge(lang, ziel.taktarten[t - 1]);
    noten.push({ instrument, takt: t, start: s, ...(wunsch ? { lang: wunsch } : {}), ...(akzent ? { akzent } : {}), ...(flam ? { flam } : {}), ...(zahl ? { zahl } : {}) });
  }
  const neu = setzeNoten(ziel, noten);
  return neu ? { beat: neu, noten } : 'Hier lägen Noten zu nah beieinander';
}

/** Nach diesem Takt lässt sich etwas einfügen, ohne ein Wiederholungszeichen für zwei Takte zu trennen. */
function einfuegestelle(beat: Beat, nach: number): number {
  const w = wiederholungBei(beat, nach);
  return w ? w.takt + w.takte - 1 : nach;
}

/**
 * Fügt nach dem genannten Takt leere mit derselben Taktart ein, alles dahinter rückt weiter.
 * Ein Wiederholungszeichen für zwei Takte wird nicht getrennt, die neuen Takte kommen dann dahinter.
 */
export function fuegeTaktEin(beat: Beat, nach: number, anzahl = 1): Beat {
  const letzter = einfuegestelle(beat, nach);
  const rueck = <T extends { takt: number }>(x: T): T => (x.takt > letzter ? { ...x, takt: x.takt + anzahl } : x);
  const taktarten = beat.taktarten.toSpliced(letzter, 0, ...Array<Taktart>(anzahl).fill(beat.taktarten[letzter - 1]));
  // Ohne geänderten Takt gleicht setzeTaktart nur die Wiederholungen an ihr neues Original an.
  return setzeTaktart({ ...beat, takte: beat.takte + anzahl, taktarten, noten: beat.noten.map(rueck), wiederholungen: beat.wiederholungen.map(rueck), angaben: beat.angaben.map(rueck) }, [], [4, 4]);
}

/**
 * Entfernt den genannten Takt samt Noten, alles dahinter rückt nach. Ein Wiederholungszeichen für zwei Takte geht
 * als Ganzes. Hat ein Zeichen danach zu wenig Takte vor sich, bleibt an seiner Stelle ein leerer Takt.
 */
export function loescheTakt(beat: Beat, takt: number): Beat {
  const w = wiederholungBei(beat, takt);
  const [erster, anzahl] = w ? [w.takt, w.takte] : [takt, 1];
  const rest = <T extends { takt: number }>(liste: T[]) => liste
    .filter((x) => x.takt < erster || x.takt >= erster + anzahl)
    .map((x) => (x.takt > erster ? { ...x, takt: x.takt - anzahl } : x));
  return setzeTaktart({
    ...beat,
    takte: beat.takte - anzahl,
    taktarten: beat.taktarten.toSpliced(erster - 1, anzahl),
    noten: rest(beat.noten),
    wiederholungen: rest(beat.wiederholungen).filter(passtWiederholung),
    angaben: rest(beat.angaben),
  }, [], [4, 4]);
}

/** Ändert die Taktart der genannten Takte. Wiederholungen folgen ihrem Original. */
export function setzeTaktart(beat: Beat, takte: number[], taktart: Taktart): Beat {
  const taktarten = beat.taktarten.map((alt, i) => (takte.includes(i + 1) ? taktart : alt));
  for (const w of [...beat.wiederholungen].sort((a, b) => a.takt - b.takt))
    for (let t = w.takt; t < w.takt + w.takte; t++) taktarten[t - 1] = taktarten[t - 1 - w.takte];
  return ordne({ ...beat, taktarten, noten: beat.noten.filter((n) => n.start < taktLaenge(taktarten[n.takt - 1])) });
}

/**
 * Fügt nach dem genannten Takt ein Wiederholungszeichen ein. Vorhandene Takte bleiben, auch leere, und rücken weiter.
 * null, wenn davor zu wenig Takte stehen.
 */
export function setzeWiederholung(beat: Beat, takte: 1 | 2, nach = beat.takte): Beat | null {
  const neu: Wiederholung = { takt: einfuegestelle(beat, nach) + 1, takte };
  if (!passtWiederholung(neu)) return null;
  const lang = fuegeTaktEin(beat, nach, takte);
  return setzeTaktart({ ...lang, wiederholungen: [...lang.wiederholungen, neu].sort((a, b) => a.takt - b.takt) }, [], [4, 4]);
}

export const loescheWiederholungen = (beat: Beat, weg: Wiederholung[]): Beat =>
  ({ ...beat, wiederholungen: beat.wiederholungen.filter((w) => !weg.some((x) => x.takt === w.takt)) });

const amSelbenOrt = (a: Note, b: Note) => a.takt === b.takt && a.start === b.start;

/** Haben alle Schläge dieser Noten schon eine Zählzahl? */
export const mitZahl = (beat: Beat, noten: Note[]) =>
  noten.length > 0 && noten.every((n) => beat.noten.some((m) => m.zahl && amSelbenOrt(m, n)));

/** Blendet die Zählzahlen über den Schlägen dieser Noten dauerhaft ein, oder aus, wenn schon alle da sind. */
export function schalteZahlen(beat: Beat, noten: Note[]): Beat {
  const weg = mitZahl(beat, noten);
  return { ...beat, noten: beat.noten.map((n) => {
    if (!noten.some((m) => amSelbenOrt(m, n))) return n;
    const { zahl: _, ...ohne } = n;
    return weg ? ohne : { ...ohne, zahl: true };
  }) };
}

/** Ändert einzelne Angaben eines Takts. undefined, leerer Text und leere Klammer entfernen die Angabe. */
export function setzeAngabe(beat: Beat, takt: number, neu: Partial<Omit<Taktangabe, 'takt'>>): Beat {
  const teile = Object.entries({ ...angabeBei(beat, takt), ...neu }).filter(([name, w]) =>
    name !== 'takt' && w !== undefined && w !== '' && !(Array.isArray(w) && !w.length));
  const rest = beat.angaben.filter((a) => a.takt !== takt);
  return { ...beat, angaben: teile.length ? [...rest, { takt, ...Object.fromEntries(teile) }].sort((a, b) => a.takt - b.takt) : rest };
}

/** Was fehlt, damit sich die Sprünge und Wiederholungen spielen lassen. */
export function fehlendeZeichen(beat: Beat): string[] {
  const fehlt = new Set<string>();
  const gibtEs = (passt: (a: Taktangabe) => boolean) => beat.angaben.some(passt);
  for (const { takt, sprung, anfang } of beat.angaben) {
    if (anfang && !gibtEs((a) => a.takt >= takt && !!a.ende)) fehlt.add('Ende der Wiederholung');
    if (!sprung) continue;
    if (sprung.startsWith('ds') && !gibtEs((a) => a.ziel === 'segno' && a.takt <= takt)) fehlt.add('Segno davor');
    if (sprung.endsWith('-fine') && !gibtEs((a) => a.sprung === 'fine' && a.takt < takt)) fehlt.add('Fine davor');
    if (sprung === 'dc-coda' || sprung === 'ds-coda') {
      if (!gibtEs((a) => a.sprung === 'zu-coda' && a.takt < takt)) fehlt.add('To Coda davor');
      if (!gibtEs((a) => a.ziel === 'coda' && a.takt > takt)) fehlt.add('Coda danach');
    }
    if (sprung === 'zu-coda' && !gibtEs((a) => a.sprung === 'dc-coda' || a.sprung === 'ds-coda')) fehlt.add('D.S. al Coda oder D.C. al Coda');
    if (sprung === 'fine' && !gibtEs((a) => a.sprung === 'dc-fine' || a.sprung === 'ds-fine')) fehlt.add('D.S. al Fine oder D.C. al Fine');
  }
  return [...fehlt];
}
