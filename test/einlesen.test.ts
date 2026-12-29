import { readFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { beforeAll, expect, it } from 'vitest';
import type { Bild } from '../src/lib/bildlesen.ts';
import { liesNoten } from '../src/lib/einlesen.ts';
import { leseKey, neuerBeat, type Beat, type Note } from '../src/lib/modell.ts';
import { liesAnhang, liesPdf, type Seite } from '../src/lib/pdflesen.ts';
import { songPdf } from '../src/lib/pdfexport.ts';

// Ein Song wird als PDF exportiert und von dort wieder eingelesen: aus den Zeichnungen, aus einem sauberen Bild und
// aus einem schiefen, unscharfen Scan mit Schatten.

const key = leseKey(JSON.parse(readFileSync('test/daten/key.json', 'utf8')));
const schrift = (name: string, dicke: number) => ['latin', 'latin-ext'].map((teil) => new Uint8Array(readFileSync(`node_modules/@fontsource/${name}/files/${name}-${teil}-${dicke}-normal.woff2`)));
const schriften = { normal: schrift('overpass', 400), fett: schrift('overpass', 700), titel: schrift('syne', 700), interpret: schrift('syne', 500) };

const an = (kopf: string, linie: number) => key.instrumente.find((i) => i.kopf === kopf && i.linie === linie && !i.zeichen)!.id;
const [hihat, snare, kick] = [an('kreuz', 5), an('normal', 1), an('normal', -3)];
const n = (instrument: string, takt: number, start: number, akzent?: Note['akzent']): Note => ({ instrument, takt, start, ...(akzent ? { akzent } : {}) });
const achtel = (takt: number, anzahl = 8) => Array.from({ length: anzahl }, (_, i) => n(hihat, takt, i * 24));
const beat: Beat = {
  ...neuerBeat('Probe', key), takte: 8,
  taktarten: [[4, 4], [4, 4], [4, 4], [4, 4], [4, 4], [4, 4], [3, 4], [3, 4]],
  noten: [
    ...achtel(1), n(kick, 1, 0), n(snare, 1, 48), n(kick, 1, 96), n(snare, 1, 144),
    ...achtel(2), n(kick, 2, 0), n(snare, 2, 48), n(kick, 2, 96), n(kick, 2, 120), n(snare, 2, 144),
    ...[0, 12, 24, 36, 48, 60, 72, 84, 96, 108, 120, 132].map((s) => n(snare, 4, s)), n(kick, 4, 144),
    // Der Apostroph des Chokes darf beim Einlesen nicht stören.
    ...[0, 48, 96, 144].map((s) => ({ ...n(hihat, 5, s), choke: true as const })), n(kick, 5, 0), n(kick, 5, 96),
    ...achtel(6), n(kick, 6, 0), n(snare, 6, 48), n(kick, 6, 72), n(snare, 6, 144),
    ...achtel(7, 6), n(kick, 7, 0), n(snare, 7, 48), n(snare, 7, 96),
    ...achtel(8, 6), n(kick, 8, 0), n(snare, 8, 96),
  ],
  wiederholungen: [{ takt: 3, takte: 1 }],
  angaben: [{ takt: 5, anfang: true }, { takt: 6, ende: 2 }],
  song: { interpret: 'X', tempo: 104, drummer: '', transcriber: '' },
};

let daten: Uint8Array;
let seiten: Seite[];
const oeffne = () => pdfjs.getDocument({ data: daten.slice(), disableFontFace: true, fontExtraProperties: true, verbosity: 0 }).promise;
const kurz = (b: Beat) => b.noten.map((x) => { const i = b.key.instrumente.find((q) => q.id === x.instrument)!; return `${x.takt}:${x.start} ${i.kopf}${i.linie}`; }).sort();

/** Die erste Seite als Bild, auf Wunsch gekippt, unscharf und mit einem Schatten nach rechts. */
async function scan(grad = 0, weich = 0): Promise<Bild> {
  const seite = await (await oeffne()).getPage(1);
  const v = seite.getViewport({ scale: 4 });
  const [a, c] = [createCanvas(v.width, v.height), createCanvas(v.width, v.height)];
  await seite.render({ canvas: a as never, canvasContext: a.getContext('2d') as never, viewport: v }).promise;
  const x = c.getContext('2d');
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  x.translate(c.width / 2, c.height / 2);
  x.rotate((grad * Math.PI) / 180);
  if (weich) x.filter = `blur(${weich}px)`;
  x.drawImage(a, -c.width / 2, -c.height / 2);
  const { data } = x.getImageData(0, 0, c.width, c.height);
  const grau = Uint8Array.from({ length: c.width * c.height }, (_, i) => data[4 * i] * (weich ? 0.85 - (0.25 * (i % c.width)) / c.width : 1));
  return { breite: c.width, hoehe: c.height, grau };
}
const keinBild = () => Promise.reject(new Error('nicht nötig'));

beforeAll(async () => {
  daten = await songPdf(beat, schriften);
  seiten = await liesPdf((await oeffne()) as never, pdfjs as never);
});

it('legt die Noten dem exportierten PDF bei', async () => {
  expect(kurz((await liesAnhang((await oeffne()) as never))!)).toEqual(kurz(beat));
});
it('liest Noten, Taktarten und Wiederholungen aus den Zeichnungen', async () => {
  const e = (await liesNoten(seiten, keinBild, key))!;
  expect(kurz(e.beat)).toEqual(kurz(beat));
  expect(e.beat.taktarten).toEqual(beat.taktarten);
  expect(e.beat.wiederholungen).toEqual(beat.wiederholungen);
  expect(e.beat.angaben).toEqual(expect.arrayContaining([expect.objectContaining({ takt: 5, anfang: true }), expect.objectContaining({ takt: 6, ende: 2 })]));
  expect(e).toMatchObject({ unsicher: [], neu: [], ausBild: false });
});
it('liest auch Noten, bei denen die Hälse der Füsse nach unten zeigen', async () => {
  // Mit Version 0.10.1 exportiert, als es noch zwei Stimmen gab. So drucken es auch viele Verlage.
  const pdf = await pdfjs.getDocument({ data: new Uint8Array(readFileSync('test/daten/haelse-nach-unten.pdf')), disableFontFace: true, fontExtraProperties: true, verbosity: 0 }).promise;
  const e = (await liesNoten(await liesPdf(pdf as never, pdfjs as never), keinBild, key))!;
  expect(kurz(e.beat)).toEqual(kurz(beat));
  expect(e.unsicher).toEqual([]);
});
it('liest auch ein zusammengerücktes Zeichen für zwei Takte', async () => {
  const eng: Beat = { ...neuerBeat('Eng', key), takte: 6, taktarten: Array(6).fill([4, 4]), noten: [...achtel(1), ...achtel(2), n(kick, 2, 0), ...achtel(3), n(snare, 3, 48), ...achtel(6)], wiederholungen: [{ takt: 4, takte: 2 }], song: beat.song };
  const pdf = await pdfjs.getDocument({ data: await songPdf(eng, schriften), disableFontFace: true, fontExtraProperties: true, verbosity: 0 }).promise;
  const e = (await liesNoten(await liesPdf(pdf as never, pdfjs as never), keinBild, key))!;
  expect(e.beat.wiederholungen).toEqual(eng.wiederholungen);
  expect(kurz(e.beat)).toEqual(kurz(eng));
});
it('liest auch 16/8 mit zwei Takten pro Zeile und Zeilen mit einzelnen 2/4-Takten', async () => {
  for (const taktarten of [Array(5).fill([16, 8]), [[4, 4], [2, 4], [4, 4], [4, 4], [4, 4], [4, 4]]] as Beat['taktarten'][]) {
    const b: Beat = { ...neuerBeat('Lang', key), takte: taktarten.length, taktarten, noten: taktarten.flatMap((_, i) => [n(kick, i + 1, 0), n(snare, i + 1, 48)]), song: beat.song };
    const pdf = await pdfjs.getDocument({ data: await songPdf(b, schriften), disableFontFace: true, fontExtraProperties: true, verbosity: 0 }).promise;
    const e = (await liesNoten(await liesPdf(pdf as never, pdfjs as never), keinBild, key))!;
    expect(e.beat.taktarten).toEqual(b.taktarten);
    expect(kurz(e.beat)).toEqual(kurz(b));
  }
});
it('liest dasselbe aus einem Bild', async () => {
  const e = (await liesNoten([null], () => scan(), key))!;
  expect(kurz(e.beat)).toEqual(kurz(beat));
  expect(e.beat.taktarten).toEqual(beat.taktarten);
  expect(e.ausBild).toBe(true);
}, 20_000);
it('kommt mit einem schiefen, unscharfen Scan zurecht', async () => {
  const e = (await liesNoten([null], () => scan(0.8, 1), key))!;
  const [soll, ist] = [kurz(beat), new Set(kurz(e.beat))];
  expect(e.beat.takte).toBe(8);
  expect(soll.filter((x) => ist.has(x)).length / soll.length).toBeGreaterThan(0.85);
}, 20_000);
it('nimmt das Bild, wenn die Köpfe im PDF nicht zu deuten sind', async () => {
  const ohne = seiten.map((s) => ({ ...s, formen: s.formen.filter((f) => f.x2 - f.x1 > 40 || f.y2 - f.y1 > 20) }));
  const e = (await liesNoten(ohne, () => scan(), key))!;
  expect(e.ausBild).toBe(true);
  expect(kurz(e.beat)).toEqual(kurz(beat));
}, 20_000);
it('meldet, wenn auf der Seite keine Noten stehen', async () => {
  const leer = { breite: 1200, hoehe: 1700, grau: new Uint8Array(1200 * 1700).fill(250) };
  expect(await liesNoten([null], async () => leer, key)).toBeNull();
});
