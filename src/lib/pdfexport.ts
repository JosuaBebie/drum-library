import fontkit from '@pdf-lib/fontkit';
import { LineCapStyle, PDFDocument, rgb, type PDFPage } from 'pdf-lib';
import { A4, blaetter, RAND, type Satz, type Schrift } from './blatt.ts';
import { GLYPHEN } from './glyphen.ts';
import { ANHANG, schreibeBeat, type Beat } from './modell.ts';
import { STANDARD, type Einstellungen } from './schriften.ts';
import type { Element } from './notenbild.ts';

// Zeichnet die Blätter aus blatt.ts in ein PDF. Im PDF wächst y nach oben.

const TINTE = rgb(0, 0, 0);

/** Der Teil von fontkit, den wir brauchen; die mitgelieferten Typen kennen ihn nicht vollständig. */
interface Font {
  unitsPerEm: number;
  hasGlyphForCodePoint(code: number): boolean;
  layout(text: string): { glyphs: { path: { scale(x: number, y: number): { toSVG(): string } } }[]; positions: { xAdvance: number; xOffset: number }[] };
}

/** Die Schriften als Dateien. Je mehrere, weil Sonderzeichen wie ř in einer eigenen Datei liegen. */
export type Schriften = Record<Schrift, Uint8Array[]>;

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

export async function songPdf(beat: Beat, schriften: Schriften, wahl: Einstellungen = STANDARD): Promise<Uint8Array> {
  const { song } = beat;
  if (!song) throw new Error('Nur Songs lassen sich exportieren');
  const pdf = await PDFDocument.create();
  pdf.setTitle(beat.titel);
  pdf.setAuthor(song.interpret);
  const fonts = Object.fromEntries(Object.entries(schriften).map(([name, dateien]) => [name, dateien.map((d) => fontkit.create(d) as unknown as Font)])) as Record<Schrift, Font[]>;

  const schreibe = (seite: PDFPage, { text, x, y, groesse, schrift, anker }: Satz) => {
    const { formen, breite } = setze(text, fonts[schrift]);
    const links = x - (anker === 'links' ? 0 : anker === 'mitte' ? (breite * groesse) / 2 : breite * groesse);
    for (const f of formen) seite.drawSvgPath(f.pfad, { x: links + f.x * groesse, y: A4.hoehe - y, scale: f.skala * groesse, color: TINTE });
  };

  const zeichne = (seite: PDFPage, el: Element, x0: number, y0: number, punkte: number) => {
    const X = (x: number) => x0 + x * punkte;
    const Y = (y: number) => A4.hoehe - y0 - y * punkte;
    // Glyphen und Striche rechnen in Zehnteln eines Zwischenraums.
    const scale = punkte / 10;
    switch (el.art) {
      case 'glyph': return seite.drawSvgPath(GLYPHEN[el.glyph].pfad, { x: X(el.x), y: Y(el.y), scale: scale * (el.skala ?? 1), color: TINTE });
      case 'strich': return seite.drawSvgPath(el.pfad, { x: X(el.x), y: Y(el.y), scale, borderColor: TINTE, borderWidth: el.dicke * 10 });
      case 'linie': return seite.drawLine({ start: { x: X(el.x1), y: Y(el.y1) }, end: { x: X(el.x2), y: Y(el.y2) }, thickness: el.dicke * punkte, color: TINTE, lineCap: LineCapStyle.Butt });
      case 'flaeche': return seite.drawRectangle({ x: X(el.x), y: Y(el.y + el.h), width: el.b * punkte, height: el.h * punkte, color: TINTE });
      case 'kreis': return seite.drawCircle({ x: X(el.x), y: Y(el.y), size: el.r * punkte, borderColor: TINTE, borderWidth: 0.14 * punkte });
      case 'text': return schreibe(seite, { text: el.text, x: X(el.x), y: y0 + el.y * punkte, groesse: el.groesse * punkte, schrift: el.fett ? 'fett' : 'normal', anker: el.anker });
    }
  };

  for (const blatt of blaetter(beat, wahl)) {
    const seite = pdf.addPage([A4.breite, A4.hoehe]);
    for (const satz of blatt.texte) schreibe(seite, satz);
    if (blatt.tempo) zeichne(seite, { art: 'glyph', teil: 'note', glyph: 'knopf48', x: 0, y: 0 }, blatt.tempo.x, blatt.tempo.y, blatt.tempo.punkte);
    for (const { zeile, y } of blatt.zeilen) for (const el of zeile.elemente) zeichne(seite, el, RAND, y - zeile.oben * blatt.punkte, blatt.punkte);
  }
  await pdf.attach(new TextEncoder().encode(schreibeBeat(beat)), ANHANG, { mimeType: 'application/json', description: 'Noten für das Drum Notebook' });
  return pdf.save();
}
