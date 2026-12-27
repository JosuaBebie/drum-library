import fontkit from '@pdf-lib/fontkit';
import { LineCapStyle, PDFDocument, rgb, type PDFPage } from 'pdf-lib';
import { GLYPHEN } from './glyphen.ts';
import type { Beat } from './modell.ts';
import { notenbild, ZEILENBREITE, type Element, type Zeile } from './notenbild.ts';

// Setzt einen Song auf A4-Seiten. Das Notenbild kommt aus notenbild.ts, hier wird es nur verteilt und gezeichnet.
// Masse in Punkt (1/72 Zoll), y zählt wie im Notenbild von oben nach unten.

const A4 = { breite: 595.28, hoehe: 841.89 };
const RAND = 36;
/** So viele Punkte ist ein Zwischenraum breit: 4 Takte füllen die Seitenbreite. */
const PUNKTE = (A4.breite - 2 * RAND) / ZEILENBREITE;
const KOPF = 122;
const UNTEN = A4.hoehe - 48;
const ABSTAND = 5;
const TINTE = rgb(0, 0, 0);

/** Der Teil von fontkit, den wir brauchen; die mitgelieferten Typen kennen ihn nicht vollständig. */
interface Font {
  unitsPerEm: number;
  hasGlyphForCodePoint(code: number): boolean;
  layout(text: string): { glyphs: { path: { scale(x: number, y: number): { toSVG(): string } } }[]; positions: { xAdvance: number; xOffset: number }[] };
}

/** Verteilt die Zeilen auf Seiten. y ist der obere Rand der Zeile. */
export function seiten(beat: Beat): { zeile: Zeile; y: number }[][] {
  const blaetter: { zeile: Zeile; y: number }[][] = [[]];
  let y = KOPF;
  for (const zeile of notenbild(beat)) {
    const hoehe = (zeile.unten - zeile.oben) * PUNKTE;
    if (y + hoehe > UNTEN && blaetter.at(-1)!.length) {
      blaetter.push([]);
      y = RAND;
    }
    blaetter.at(-1)!.push({ zeile, y });
    y += hoehe + ABSTAND;
  }
  return blaetter;
}

/** Die Schrift als Dateien. Je Schnitt mehrere, weil Sonderzeichen wie ř in einer eigenen Datei liegen. */
export interface Schriften { normal: Uint8Array[]; fett: Uint8Array[] }
type Anker = 'links' | 'mitte' | 'rechts';

/** Buchstaben als Formen, 1 = Schriftgrösse, y nach unten. So braucht das PDF keine eingebettete Schrift. */
function setze(text: string, schnitte: Font[]): { formen: { pfad: string; x: number; skala: number }[]; breite: number } {
  const laeufe: { font: Font; text: string }[] = [];
  for (const z of text.normalize('NFC')) {
    const font = schnitte.find((s) => s.hasGlyphForCodePoint(z.codePointAt(0)!));
    const wo = font ?? schnitte[0];
    if (laeufe.at(-1)?.font === wo) laeufe.at(-1)!.text += font ? z : '?';
    else laeufe.push({ font: wo, text: font ? z : '?' });
  }
  const formen = [];
  let x = 0;
  for (const { font, text } of laeufe) {
    const skala = 1 / font.unitsPerEm;
    const { glyphs, positions } = font.layout(text);
    for (const [i, glyph] of glyphs.entries()) {
      const pfad = glyph.path.scale(1, -1).toSVG();
      if (pfad) formen.push({ pfad, x: x + positions[i].xOffset * skala, skala });
      x += positions[i].xAdvance * skala;
    }
  }
  return { formen, breite: x };
}

export async function songPdf(beat: Beat, schriften: Schriften): Promise<Uint8Array> {
  const { song } = beat;
  if (!song) throw new Error('Nur Songs lassen sich exportieren');
  const pdf = await PDFDocument.create();
  pdf.setTitle(beat.titel);
  pdf.setAuthor(song.interpret);
  const [normal, fett] = [schriften.normal, schriften.fett].map((dateien) => dateien.map((d) => fontkit.create(d) as unknown as Font));

  const schreibe = (seite: PDFPage, text: string, x: number, y: number, groesse: number, dick = false, anker: Anker = 'links', platz = Infinity) => {
    const { formen, breite } = setze(text, dick ? fett : normal);
    const g = Math.min(groesse, platz / breite);
    const links = x - (anker === 'links' ? 0 : anker === 'mitte' ? (breite * g) / 2 : breite * g);
    for (const f of formen) seite.drawSvgPath(f.pfad, { x: links + f.x * g, y: A4.hoehe - y, scale: f.skala * g, color: TINTE });
  };

  const zeichne = (seite: PDFPage, el: Element, x0: number, y0: number, punkte = PUNKTE) => {
    const X = (x: number) => x0 + x * punkte;
    const Y = (y: number) => A4.hoehe - y0 - y * punkte;
    // Glyphen und Striche rechnen in Zehnteln eines Zwischenraums.
    const scale = punkte / 10;
    switch (el.art) {
      case 'glyph': return seite.drawSvgPath(GLYPHEN[el.glyph].pfad, { x: X(el.x), y: Y(el.y), scale, color: TINTE });
      case 'strich': return seite.drawSvgPath(el.pfad, { x: X(el.x), y: Y(el.y), scale, borderColor: TINTE, borderWidth: el.dicke * 10 });
      case 'linie': return seite.drawLine({ start: { x: X(el.x1), y: Y(el.y1) }, end: { x: X(el.x2), y: Y(el.y2) }, thickness: el.dicke * punkte, color: TINTE, lineCap: LineCapStyle.Butt });
      case 'flaeche': return seite.drawRectangle({ x: X(el.x), y: Y(el.y + el.h), width: el.b * punkte, height: el.h * punkte, color: TINTE });
      case 'kreis': return seite.drawCircle({ x: X(el.x), y: Y(el.y), size: el.r * punkte, borderColor: TINTE, borderWidth: 0.14 * punkte });
      case 'text': return schreibe(seite, el.text, X(el.x), y0 + el.y * punkte, el.groesse * punkte, el.fett, el.anker);
    }
  };

  const blaetter = seiten(beat);
  for (const [i, zeilen] of blaetter.entries()) {
    const seite = pdf.addPage([A4.breite, A4.hoehe]);
    const mitte = A4.breite / 2, rechts = A4.breite - RAND;
    if (i === 0) {
      schreibe(seite, beat.titel, mitte, 58, 24, true, 'mitte', rechts - RAND);
      schreibe(seite, song.interpret, mitte, 78, 14, false, 'mitte', rechts - RAND);
      zeichne(seite, { art: 'glyph', teil: 'note', glyph: 'knopf48', x: 0, y: 0 }, RAND, 112, 3.6);
      schreibe(seite, `= ${song.tempo}`, RAND + 9, 113.5, 11, true);
      const mitwirkende = [song.drummer && `Drummer: ${song.drummer}`, song.transcriber && `Transcriber: ${song.transcriber}`].filter(Boolean);
      mitwirkende.forEach((text, k) => schreibe(seite, text, rechts, 113.5 - (mitwirkende.length - 1 - k) * 12, 9, false, 'rechts', (rechts - RAND) * 0.7));
    }
    for (const { zeile, y } of zeilen) for (const el of zeile.elemente) zeichne(seite, el, RAND, y - zeile.oben * PUNKTE);
    schreibe(seite, `${i + 1}/${blaetter.length}`, mitte, A4.hoehe - 24, 9, false, 'mitte');
  }
  return pdf.save();
}
