import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { expect, it } from 'vitest';
import { leseKey, neuerBeat, type Beat } from '../src/lib/modell.ts';
import { seiten, songPdf } from '../src/lib/pdfexport.ts';

const key = leseKey(JSON.parse(readFileSync('library/key.json', 'utf8')));
const song = (takte: number): Beat => ({
  ...neuerBeat('Dvořák & Söhne 漢', key), takte, taktarten: Array(takte).fill([4, 4]),
  noten: key.instrumente.filter((i) => i.linie !== null).map((i, k) => ({ instrument: i.id, takt: 1 + (k % takte), start: 0, akzent: 'leise' })),
  angaben: [{ takt: 1, text: 'Vers', ziel: 'segno' }],
  song: { interpret: 'X', tempo: 104, drummer: '', transcriber: '' },
});
const schrift = (name: string) => new Uint8Array(readFileSync(`node_modules/@fontsource/overpass/files/overpass-${name}-normal.woff2`));
const schriften = { normal: [schrift('latin-400'), schrift('latin-ext-400')], fett: [schrift('latin-700'), schrift('latin-ext-700')] };

it('verteilt alle Zeilen auf Seiten, ohne eine zu verlieren oder über den Rand zu setzen', () => {
  const blaetter = seiten(song(200));
  expect(blaetter.flat().map((z) => z.zeile.ersterTakt)).toEqual(Array.from({ length: 50 }, (_, i) => i * 4 + 1));
  expect(blaetter.length).toBeGreaterThan(2);
  for (const blatt of blaetter) expect(blatt.at(-1)!.y).toBeLessThan(780);
});
it('macht A4-Seiten', async () => {
  const b = song(100);
  const pdf = await PDFDocument.load(await songPdf(b, schriften));
  expect(pdf.getPageCount()).toBe(seiten(b).length);
  expect(pdf.getPage(0).getSize()).toEqual({ width: 595.28, height: 841.89 });
});
it('exportiert nur Songs', async () => {
  const { song: _, ...ohne } = song(1);
  await expect(songPdf(ohne, schriften)).rejects.toThrow(/Songs/);
});
