import fontkit from '@pdf-lib/fontkit';
import { existsSync, readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';
import { expect, it } from 'vitest';
import { leseKey, neuerBeat, type Beat } from '../src/lib/modell.ts';
import { A4, anordnung, blaetter, gruppiere, LEISTE, LUECKE, umbrich } from '../src/lib/blatt.ts';
import { SCHRIFT_IDS, SCHRIFTEN } from '../src/lib/schriften.ts';
import { songPdf } from '../src/lib/pdfexport.ts';

const key = leseKey(JSON.parse(readFileSync('test/daten/key.json', 'utf8')));
const song = (takte: number): Beat => ({
  ...neuerBeat('Dvořák & Söhne 漢', key), takte, taktarten: Array(takte).fill([4, 4]),
  noten: key.instrumente.filter((i) => i.linie !== null).map((i, k) => ({ instrument: i.id, takt: 1 + (k % takte), start: 0, akzent: 'leise' })),
  angaben: [{ takt: 1, text: 'Vers', ziel: 'segno' }],
  song: { interpret: 'X', tempo: 104, drummer: '', transcriber: '' },
});
const schrift = (name: string, dicke: number) => ['latin', 'latin-ext'].map((teil) => new Uint8Array(readFileSync(`node_modules/@fontsource/${name}/files/${name}-${teil}-${dicke}-normal.woff2`)));
const schriften = { normal: schrift('overpass', 400), fett: schrift('overpass', 700), titel: schrift('syne', 700), interpret: schrift('syne', 500) };

it('verteilt alle Zeilen auf Seiten, ohne eine zu verlieren oder über den Rand zu setzen', () => {
  const seiten = blaetter(song(200));
  expect(seiten.flatMap((s) => s.zeilen).map((z) => z.zeile.ersterTakt)).toEqual(Array.from({ length: 50 }, (_, i) => i * 4 + 1));
  expect(seiten.length).toBeGreaterThan(2);
  for (const s of seiten) expect(s.zeilen.at(-1)!.y).toBeLessThan(780);
});
it('spart ein fast leeres letztes Blatt, ohne die Noten stark zu verkleinern', () => {
  const gespart: number[] = [];
  let vorher = 0;
  for (let zeilen = 10; zeilen <= 60; zeilen++) {
    const seiten = blaetter(song(zeilen * 4));
    expect(seiten.flatMap((s) => s.zeilen).length).toBe(zeilen);
    expect(seiten.length).toBeGreaterThanOrEqual(vorher);
    vorher = seiten.length;
    const { punkte } = seiten[0];
    expect(punkte).toBeGreaterThan(3.15 * 0.87);
    if (punkte < 3.1) gespart.push(zeilen);
    for (const s of seiten) {
      for (const [i, { zeile, y }] of s.zeilen.entries()) {
        const ende = y + (zeile.unten - zeile.oben) * punkte;
        expect(ende).toBeLessThanOrEqual(s.zeilen[i + 1]?.y ?? 841.89 - 36);
        if (zeile.takte === 4) expect(zeile.breite * punkte).toBeCloseTo(595.28 - 72, 0);
      }
    }
    if (seiten.length === 2) expect(seiten[1].zeilen.length).toBeGreaterThan(1);
  }
  expect(gespart.length).toBeGreaterThan(0);
});
it('macht A4-Seiten', async () => {
  const b = song(100);
  const pdf = await PDFDocument.load(await songPdf(b, schriften));
  expect(pdf.getPageCount()).toBe(blaetter(b).length);
  expect(pdf.getPage(0).getSize()).toEqual({ width: 595.28, height: 841.89 });
});
it('exportiert nur Songs', async () => {
  const { song: _, ...ohne } = song(1);
  await expect(songPdf(ohne, schriften)).rejects.toThrow(/Songs/);
});
it('zeigt Drummer und Transcriber nur, wenn sie angegeben sind, und macht der Notiz Platz', () => {
  const texte = (b: Beat) => blaetter(b)[0].texte.map((s) => s.text).join('|');
  const b = song(4);
  expect(texte(b)).not.toMatch(/Drummer|Transcriber/);
  expect(texte({ ...b, song: { ...b.song!, drummer: 'Y' } })).toMatch(/Drummer: Y/);
  const mit = { ...b, notiz: 'Ghost Notes ganz leise '.repeat(20) };
  expect(texte(mit)).toMatch(/Ghost Notes/);
  expect(blaetter(mit)[0].zeilen[0].y).toBeGreaterThan(Math.max(...blaetter(mit)[0].texte.filter((s) => s.text.includes('Ghost')).map((s) => s.y)));
});
it('bricht an Wörtern um, zu lange Wörter mittendrin', () => {
  expect(umbrich('eins zwei  drei', 9)).toEqual(['eins zwei', 'drei']);
  expect(umbrich('abcdefgh', 3)).toEqual(['abc', 'def', 'gh']);
  expect(umbrich(' ', 9)).toEqual([]);
});
it('füllt die Seitenbreite, auch wenn ein langer Takt die anderen schmaler macht', () => {
  const b = song(8);
  for (const taktarten of [b.taktarten, b.taktarten.map((t, i): Beat['taktarten'][number] => (i === 5 ? [5, 4] : t))]) {
    const [blatt] = blaetter({ ...b, taktarten });
    const breite = Math.max(...blatt.zeilen.map((z) => z.zeile.breite)) * blatt.punkte;
    expect(breite).toBeCloseTo(595.28 - 72, 0);
  }
});
it('setzt jede wählbare Schrift ins PDF, lange Titel passen aufs Blatt', async () => {
  const b = { ...song(1), titel: 'Smells Like Teen Spirit and 50 Ways To Leave Your Lover' };
  for (const id of SCHRIFT_IDS) {
    const { titel, interpret, breite, mass } = SCHRIFTEN[id];
    const dateien = (dicke: number) => ['latin', 'latin-ext'].map((t) => `node_modules/@fontsource/${id}/files/${id}-${t}-${dicke}-normal.woff2`).filter(existsSync).map((d) => new Uint8Array(readFileSync(d)));
    const font = fontkit.create(dateien(titel)[0]) as unknown as { unitsPerEm: number; layout(t: string): { advanceWidth: number } };
    const satz = blaetter(b, { titel: id, interpret: id })[0].texte[0];
    expect((font.layout(b.titel).advanceWidth / font.unitsPerEm) * satz.groesse, id).toBeLessThan(595.28 - 72);
    expect(satz.groesse, id).toBeCloseTo(Math.min(27 * mass, (595.28 - 72) / (b.titel.length * breite)), 5);
    await songPdf(b, { ...schriften, titel: dateien(titel), interpret: dateien(interpret) }, { titel: id, interpret: id });
  }
});
it('schreibt auf jedes Blatt über jede Zeile die Nummer ihres ersten Takts, ohne andere Texte zu berühren', () => {
  const b: Beat = { ...song(30), angaben: [{ takt: 1, text: 'Ein sehr langer Text, der über die ganze Zeile geht und noch weiter und weiter und weiter und weiter und weiter und weiter und weiter' }, { takt: 7, ziel: 'coda' }] };
  for (const { zeile } of blaetter(b).flatMap((s) => s.zeilen)) {
    const texte = zeile.elemente.filter((e) => e.art === 'text');
    const nummer = texte.find((e) => e.x === 0 && e.text === String(zeile.ersterTakt))!;
    expect(nummer, `Takt ${zeile.ersterTakt}`).toBeTruthy();
    for (const t of texte) if (t !== nummer && t.x < 4) expect(t.y).toBeLessThan(nummer.y - nummer.groesse * 0.7);
  }
});

it('zeigt Blätter so gross wie möglich, ganz sichtbar und im Querformat zu zweit', () => {
  const verhaeltnis = A4.hoehe / A4.breite;
  for (const [b, h, spalten] of [[820, 1106, 1], [1180, 746, 2], [1024, 768, 2], [768, 1024, 1], [1440, 790, 2], [1920, 1080, 2], [390, 760, 1], [844, 340, 2]] as const) {
    const a = anordnung(b, h, 5);
    expect([b, h, a.spalten]).toEqual([b, h, spalten]);
    expect(a.breite * a.spalten + LUECKE * (a.spalten - 1)).toBeLessThanOrEqual(b - (a.leiste === 'seite' ? LEISTE : 0));
    expect(a.breite * verhaeltnis).toBeLessThanOrEqual(h - (a.leiste === 'oben' ? LEISTE : 0));
  }
  expect(anordnung(1180, 746, 1).spalten).toBe(1);
});

it('beim Durchspielen beginnt jeder Song auf einem neuen Bildschirm', () => {
  expect(gruppiere([3, 1, 2], 2)).toEqual([
    { song: 0, von: 0, bis: 2 }, { song: 0, von: 2, bis: 3 }, { song: 1, von: 3, bis: 4 }, { song: 2, von: 4, bis: 6 },
  ]);
  expect(gruppiere([2, 1], 1).map((g) => g.song)).toEqual([0, 0, 1]);
});
