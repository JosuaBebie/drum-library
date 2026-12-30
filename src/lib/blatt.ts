import type { Beat } from './modell.ts';
import { SCHRIFTEN, STANDARD, type Einstellungen } from './schriften.ts';
import { notenbild, ZEILENBREITE, type Zeile } from './notenbild.ts';

// Verteilt einen Song auf A4-Seiten. Vorschau (ui/Blatt.svelte) und Export (pdfexport.ts) zeichnen beide genau das.
// Masse in Punkt (1/72 Zoll), y wächst nach unten.

export const A4 = { breite: 595.28, hoehe: 841.89 };
export const RAND = 36;
const INNEN = A4.breite - 2 * RAND;
const UNTEN = A4.hoehe - 48;
const ABSTAND = 5;
/** So eng darf es werden, wenn dafür ein Blatt wegfällt. Kleiner als 88 % wären die Noten auf dem Pult schlecht zu lesen. */
const UNTEN_ENG = A4.hoehe - 38;
const ABSTAND_ENG = 2;
const KLEINSTENS = 0.88;

export type Schrift = 'titel' | 'interpret' | 'normal' | 'fett';
export interface Satz { text: string; x: number; y: number; groesse: number; schrift: Schrift; anker: 'links' | 'mitte' | 'rechts' }
export interface Blatt {
  /** So viele Punkte ist ein Zwischenraum gross, im ganzen Song gleich. */
  punkte: number;
  /** y ist der obere Rand der Notenzeile. */
  zeilen: { zeile: Zeile; y: number }[];
  texte: Satz[];
  /** Ort der Viertelnote vor dem Tempo, `punkte` ist ihre Grösse pro Zwischenraum. */
  tempo?: { x: number; y: number; punkte: number };
}

/** Kleiner, wenn der Text sonst nicht passt. Die Breite ist geschätzt, damit Vorschau und Export gleich rechnen. */
const passend = (text: string, groesse: number, platz: number, proZeichen: number) => Math.min(groesse, platz / ([...text].length * proZeichen));

export function umbrich(text: string, zeichen: number): string[] {
  const zeilen: string[] = [];
  for (const wort of text.split(/\s+/).filter(Boolean).flatMap((w) => w.match(new RegExp(`.{1,${zeichen}}`, 'gu')) ?? [])) {
    if (zeilen.length && zeilen.at(-1)!.length + 1 + wort.length <= zeichen) zeilen[zeilen.length - 1] += ` ${wort}`;
    else zeilen.push(wort);
  }
  return zeilen;
}

/** Vier 4/4-Takte füllen die Seite. Macht ein langer Takt alle Zeilen schmaler, wird dafür alles etwas grösser. */
function setze(beat: Beat, weit: number) {
  const zeilen = notenbild(beat, { taktzahlen: true, weit });
  const punkte = INNEN / Math.max((ZEILENBREITE * weit) / 1.3, ...zeilen.map((z) => z.breite));
  return { zeilen, punkte, hoehe: zeilen.reduce((h, z) => h + (z.unten - z.oben) * punkte, 0) };
}

/** Verteilt die Zeilen auf Seiten. Geht es etwas enger und höchstens `KLEINSTENS` kleiner mit weniger Blättern, dann so. */
function verteile(beat: Beat, oben: number): { punkte: number; seiten: Blatt['zeilen'][] } {
  const lege = ({ zeilen, punkte }: ReturnType<typeof setze>, abstand: number, unten: number) => {
    const seiten: Blatt['zeilen'][] = [[]];
    let y = oben;
    for (const zeile of zeilen) {
      const hoehe = (zeile.unten - zeile.oben) * punkte;
      if (y + hoehe > unten && seiten.at(-1)!.length) { seiten.push([]); y = RAND; }
      seiten.at(-1)!.push({ zeile, y });
      y += hoehe + abstand;
    }
    return seiten;
  };
  const normal = setze(beat, 1);
  const seiten = lege(normal, ABSTAND, UNTEN);
  const ziel = seiten.length - 1;
  if (!ziel) return { punkte: normal.punkte, seiten };

  const platz = UNTEN_ENG - oben + (ziel - 1) * (UNTEN_ENG - RAND) - (normal.zeilen.length - ziel) * ABSTAND_ENG;
  // Zuerst geschätzt, damit nicht jede Grösse gesetzt werden muss. Ganz genau ist es erst, wenn die Zeilen verteilt sind.
  for (let skala = Math.min(1, Math.ceil((platz / normal.hoehe) * 50 + 1) / 50); skala >= KLEINSTENS - 1e-9; skala -= 0.02) {
    const satz = skala === 1 ? normal : setze(beat, 1 / skala);
    for (let abstand = ABSTAND; abstand >= ABSTAND_ENG; abstand -= 0.5) {
      const eng = lege(satz, abstand, UNTEN_ENG);
      if (eng.length <= ziel) return { punkte: satz.punkte, seiten: eng };
    }
  }
  return { punkte: normal.punkte, seiten };
}

export function blaetter(beat: Beat, wahl: Einstellungen = STANDARD): Blatt[] {
  const { song } = beat;
  if (!song) throw new Error('Nur Songs haben Blätter');
  const [t, i] = [SCHRIFTEN[wahl.titel], SCHRIFTEN[wahl.interpret]];
  const mitte = A4.breite / 2, rechts = A4.breite - RAND;
  const kopf: Satz[] = [
    { text: beat.titel, x: mitte, y: 60, groesse: passend(beat.titel, 27 * t.mass, INNEN, t.breite), schrift: 'titel', anker: 'mitte' },
    { text: song.interpret, x: mitte, y: 82, groesse: passend(song.interpret, 14 * i.mass, INNEN, i.breite), schrift: 'interpret', anker: 'mitte' },
    { text: `= ${song.tempo}`, x: RAND + 9, y: 113.5, groesse: 11, schrift: 'fett', anker: 'links' },
  ];
  const mitwirkende = [song.drummer && `Drummer: ${song.drummer}`, song.transcriber && `Transcriber: ${song.transcriber}`].filter(Boolean);
  mitwirkende.forEach((text, i) => kopf.push({ text, x: rechts, y: 113.5 - (mitwirkende.length - 1 - i) * 12, groesse: passend(text, 9, INNEN * 0.7, 0.55), schrift: 'normal', anker: 'rechts' }));
  // Die Notiz gilt für den ganzen Song, darum steht sie beim Tempo, bevor es losgeht.
  const notiz = umbrich(beat.notiz, 105);
  notiz.forEach((text, i) => kopf.push({ text, x: RAND, y: 130 + i * 12, groesse: 9, schrift: 'normal', anker: 'links' }));

  const oben = 122 + (notiz.length ? notiz.length * 12 + 4 : 0);
  const { punkte, seiten: verteilt } = verteile(beat, oben);
  const seiten: Blatt[] = verteilt.map((zeilen, i) => ({ punkte, zeilen, texte: i ? [] : kopf, ...(i ? {} : { tempo: { x: RAND, y: 112, punkte: 3.6 } }) }));
  seiten.forEach((s, i) => s.texte.push({ text: `${i + 1}/${seiten.length}`, x: mitte, y: A4.hoehe - 24, groesse: 9, schrift: 'normal', anker: 'mitte' }));
  return seiten;
}

export interface Gruppe {
  /** Welcher Song, von 0 an. */
  song: number;
  /** Erstes Blatt der Gruppe und das erste danach, über alle Songs gezählt. */
  von: number;
  bis: number;
}
/** Was beim Durchspielen miteinander auf den Bildschirm kommt. Ein Song beginnt immer in einer neuen Gruppe. */
export function gruppiere(seitenProSong: number[], spalten: number): Gruppe[] {
  const gruppen: Gruppe[] = [];
  let anfang = 0;
  seitenProSong.forEach((seiten, song) => {
    const ende = anfang + seiten;
    for (let von = anfang; von < ende; von += spalten) gruppen.push({ song, von, bis: Math.min(von + spalten, ende) });
    anfang = ende;
  });
  return gruppen;
}

export interface Anordnung {
  /** So viele Blätter stehen nebeneinander. */
  spalten: 1 | 2;
  /** Breite eines Blatts, bei der es ganz sichtbar ist. */
  breite: number;
  /** Wo die Knöpfe Platz haben, ohne Noten zu verdecken und mit dem kleinsten Verlust. */
  leiste: 'seite' | 'oben';
}
export const LEISTE = 56;
export const LUECKE = 12;

/** Grösste Blätter, die ganz auf den Bildschirm passen. Zwei nebeneinander, wenn sie dafür kaum kleiner werden. */
export function anordnung(breite: number, hoehe: number, seiten: number): Anordnung {
  const passe = (spalten: 1 | 2): Anordnung => {
    const mit = (b: number, h: number) => Math.max(1, Math.floor(Math.min((b - LUECKE * (spalten - 1)) / spalten, (h * A4.breite) / A4.hoehe)));
    const [seite, oben] = [mit(breite - LEISTE, hoehe), mit(breite, hoehe - LEISTE)];
    return seite >= oben ? { spalten, breite: seite, leiste: 'seite' } : { spalten, breite: oben, leiste: 'oben' };
  };
  const [eins, zwei] = [passe(1), passe(2)];
  return seiten > 1 && zwei.breite >= eins.breite * 0.8 ? zwei : eins;
}
