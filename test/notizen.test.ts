import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { blaetter } from '../src/lib/blatt.ts';
import { leseKey, type Beat } from '../src/lib/modell.ts';
import { aehnlichkeit, beruehrt, fuegeZusammen, gleicheAb, lage, leseSicherung, linie, schreibeSicherung, taktspuren, verankere, type Notizen } from '../src/lib/notizen.ts';

const key = leseKey(JSON.parse(readFileSync('library/key.json', 'utf8')));
/** Jeder Takt hat Noten nach seiner Zahl, 0 ist leer. */
const song = (...inhalt: number[]): Beat => ({
  format: 1, titel: 'T', taktarten: inhalt.map(() => [4, 4]), takte: inhalt.length, wiederholungen: [], angaben: [], gabeln: [], key, notiz: '',
  noten: inhalt.flatMap((n, i) => Array.from({ length: n }, (_, k) => ({ instrument: 'snare', takt: i + 1, start: k * 12 }))),
  song: { interpret: 'X', tempo: 100, drummer: '', transcriber: '' },
});
const viele = (n: number) => Array.from({ length: n }, (_, i) => (i * 7) % 16);
const notiz = (takte: string[], ...bei: number[]): Notizen => ({ takte, striche: bei.map((takt) => ({ id: `s${takt}`, farbe: 'rot', takt, x: 0, y: 0, punkte: [0, 0] })) });
const bei = (alt: Beat, neu: Beat, ...takte: number[]) => gleicheAb(notiz(taktspuren(alt), ...takte), taktspuren(neu)).striche.map((s) => s.takt);

it('ein Strich steht genau dort, wo er gezeichnet wurde, auf jedem Blatt und auch am Rand', () => {
  for (const [nr, blatt] of blaetter(song(...viele(120))).entries()) for (const [x, y] of [[40, 20], [300, 400], [590, 830], [5, 500]]) {
    const punkte = [x, y, x + 12.3, y + 4.5, x - 30, y + 9];
    const s = verankere(blatt, 'blau', punkte);
    lage(blatt, s)!.forEach((p, i) => expect(Math.abs(p - punkte[i]), `Blatt ${nr}`).toBeLessThan(0.05));
    for (const anderes of blaetter(song(...viele(120)))) if (anderes.zeilen[0].zeile.ersterTakt !== blatt.zeilen[0].zeile.ersterTakt) expect(lage(anderes, s)).toBeNull();
  }
});
it('merkt sich den Takt unter dem Stift, ein Wort über den Taktstrich bleibt zusammen', () => {
  const [blatt] = blaetter(song(...viele(8)));
  const zweite = blatt.zeilen[1];
  const x = 36 + (zweite.zeile.grenzen[2] + 1) * blatt.punkte;
  expect(verankere(blatt, 'rot', [x, zweite.y + 5]).takt).toBe(7);
  expect(verankere(blatt, 'rot', [x, zweite.y + 5], 6)).toMatchObject({ takt: 6 });
  expect(lage(blatt, verankere(blatt, 'rot', [x, zweite.y + 5], 6))![0]).toBeCloseTo(x, 1);
});
it('Striche wandern mit ihrem Takt, wenn der Song geändert wird', () => {
  const a = song(1, 2, 3, 4, 5, 6);
  expect(bei(a, song(9, 9, 1, 2, 3, 4, 5, 6), 1, 4)).toEqual([3, 6]);       // vorne zwei dazu
  expect(bei(a, song(1, 2, 3, 9, 4, 5, 6), 3, 4)).toEqual([3, 5]);          // mittendrin einer dazu
  expect(bei(a, song(1, 2, 5, 6), 2, 3, 4, 5)).toEqual([2, 2, 2, 3]);       // zwei gelöscht: zum Nachbarn
  expect(bei(a, song(1, 2, 8, 4, 5, 6), 3)).toEqual([3]);                   // Takt selbst geändert
  expect(bei(a, song(1), 1, 6)).toEqual([1, 1]);
  expect(bei(a, song(5, 6), 1, 5)).toEqual([1, 1]);
  expect(bei(song(0, 0, 0, 4), song(0, 0, 0, 0, 4), 1, 4)).toEqual([1, 5]); // leere Takte
  expect(bei(a, a, 4)).toEqual([4]);
});
it('erkennt einen umbenannten Song an seinen Takten', () => {
  const a = taktspuren(song(...viele(40)));
  expect(aehnlichkeit(a, taktspuren({ ...song(...viele(40)), titel: 'Anders' }))).toBe(1);
  expect(aehnlichkeit(a, taktspuren(song(...viele(40).map((n) => (n + 3) % 16))))).toBeLessThan(0.9);
});
it('der Radierer trifft auch zwischen zwei Punkten', () => {
  expect(beruehrt([0, 0, 100, 0], 50, 3, 4)).toBe(true);
  expect(beruehrt([0, 0, 100, 0], 50, 6, 4)).toBe(false);
  expect(beruehrt([5, 5], 6, 6, 4)).toBe(true);
  expect(linie([1, 2])).toBe('M1 2h.01');
  expect(linie([0, 0, 10, 0, 20, 10])).toBe('M0 0Q10 0 15 5L20 10');
});
it('sichert Notizen und nimmt sie wieder dazu, ohne etwas zu verlieren oder zu verdoppeln', () => {
  const t = taktspuren(song(1, 2, 3)), datei = leseSicherung(schreibeSicherung({ 'Songs/A.beat.json': notiz(t, 1, 2) }));
  const da = notiz(taktspuren(song(9, 1, 2, 3)), 2, 4);
  const beide = fuegeZusammen(da, datei['Songs/A.beat.json']);
  expect(beide.striche.map((s) => [s.id, s.takt])).toEqual([['s2', 2], ['s4', 4], ['s1', 2]]);
  expect(() => leseSicherung('{}')).toThrow('keine gesicherte');
  expect(() => leseSicherung('abc')).toThrow('keine gesicherte');
  expect(() => leseSicherung(JSON.stringify({ art: 'drum-notebook-notizen', format: 1, songs: { a: { takte: [], striche: [{ id: 'x' }] } } }))).toThrow('beschädigt');
});
