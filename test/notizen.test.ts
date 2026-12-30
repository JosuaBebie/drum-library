import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { blaetter } from '../src/lib/blatt.ts';
import { leseBeat, leseKey, schreibeBeat, type Beat } from '../src/lib/modell.ts';
import {
  abgleich, aehnlichkeit, aktualisiere, ausschnitt, beruehrt, fasse, felder, fuegeZusammen, leer, leseSicherung, linie, platziere, schreibeSicherung, taktspuren, uebernimm, verschiebe,
  type Notizen, type Zug,
} from '../src/lib/notizen.ts';

const key = leseKey(JSON.parse(readFileSync('library/key.json', 'utf8')));
/** Jeder Takt ist an seiner Zahl zu erkennen, 0 ist leer. */
const song = (inhalt: number[], mehr: Partial<Beat> = {}): Beat => ({
  format: 1, titel: 'T', taktarten: inhalt.map(() => [4, 4]), takte: inhalt.length, wiederholungen: [], angaben: [], gabeln: [], key, notiz: '',
  noten: inhalt.flatMap((n, i) => Array.from({ length: 16 }, (_, k) => k).filter((k) => (n >> k) & 1).map((k) => ({ instrument: k < 8 ? 'snare' : 'kick', takt: i + 1, start: (k % 8) * 12 }))),
  song: { interpret: 'X', tempo: 100, drummer: '', transcriber: '' }, ...mehr,
});
const reihe = (n: number, ab = 1) => Array.from({ length: n }, (_, i) => ab + i);
const rechne = (b: Beat) => ({ roh: schreibeBeat(b), spuren: taktspuren(b), f: felder(blaetter(b)) });
const gerechnet = new WeakMap<Beat, ReturnType<typeof rechne>>();
const stand = (b: Beat) => { const s = gerechnet.get(b) ?? rechne(b); gerechnet.set(b, s); return s; };
const zug = (...punkte: number[]): Zug => ({ farbe: 'rot', punkte });
const neu = (b: Beat): Notizen => { const s = stand(b); return leer(s.roh, s.spuren); };
const weiter = (n: Notizen, b: Beat) => { const s = stand(b); return aktualisiere(n, s.roh, s.spuren, s.f); };
/** Notiz quer durch diese Takte, von Mitte zu Mitte. */
const durch = (b: Beat, ...takte: number[]) => {
  const { f } = stand(b), p = takte.flatMap((t) => { const x = f.get(t)!; return [(x.links + x.rechts) / 2, x.mitte]; });
  return fasse(f, f.get(takte[0])!.nr, [zug(...p, p.at(-2)! + 1, p.at(-1)!)]);
};
const takte = (n: Notizen) => n.notizen.map((x) => (x.pruefen ? `prüfen ${x.pruefen.takt}` : x.takte.map((t) => t.takt).join(' ')));

it('eine Notiz steht genau dort, wo sie geschrieben wurde, auf jedem Blatt und auch am Rand', () => {
  const b = song(reihe(320)), { f } = stand(b), blattzahl = blaetter(b).length;
  expect(blattzahl).toBeGreaterThan(2);
  for (let nr = 0; nr < blattzahl; nr++) for (const [x, y] of [[40, 20], [300, 400], [590, 830], [5, 500]]) {
    const zuege = [zug(x, y, x + 12.3, y + 4.5), zug(x - 30, y + 90)];
    const n = weiter({ ...neu(b), notizen: [fasse(f, nr, zuege)] }, b).notizen[0];
    const ort = platziere(n, f)!;
    expect(ort.nr).toBe(nr);
    verschiebe(n.zuege, ort.x, ort.y).forEach((z, i) => z.punkte.forEach((p, k) => expect(Math.abs(p - zuege[i].punkte[k])).toBeLessThan(0.06)));
  }
});
it('kennt alle Takte unter der Tinte', () => {
  const b = song(reihe(16)), { f } = stand(b), t6 = f.get(6)!, t7 = f.get(7)!;
  expect(durch(b, 6, 7, 11).takte.map((t) => t.takt)).toEqual([6, 7, 11]);
  // Ein schneller Zug mit nur zwei Punkten geht durch alle Takte dazwischen.
  expect(durch(b, 5, 8).takte.map((t) => t.takt)).toEqual([5, 6, 7, 8]);
  const wort = (x1: number, x2: number) => fasse(f, 0, [zug(x1, t6.oben + 1, x2, t6.oben + 1)]).takte.map((t) => t.takt);
  expect(wort(t6.links + 20, t7.links + 3)).toEqual([6]);
  expect(wort(t6.links + 20, t7.links + 60)).toEqual([6, 7]);
  expect(fasse(f, 0, [zug(300, 40, 400, 50)]).takte).toEqual([]);
});
it('findet alte Takte wieder und rät nie', () => {
  const a = (alt: number[], neu: number[]) => abgleich(alt.map(String), neu.map(String)).map((x) => (x === null ? null : x + 1));
  expect(a([1, 2, 3], [9, 1, 2, 3])).toEqual([2, 3, 4]);
  expect(a([1, 2, 3], [1, 9, 3])).toEqual([1, 2, 3]);        // nur geändert
  expect(a([1, 2, 3], [1, 3])).toEqual([1, null, 2]);         // gelöscht
  expect(a([1, 2, 3], [1, 8, 9, 3])).toEqual([1, null, 4]);   // welcher von beiden?
  expect(a([1, 0, 0, 2], [1, 0, 0, 0, 2])).toEqual([1, null, null, 5]); // gleiche Takte: welcher ist neu?
  expect(a([1, 0, 0, 2], [1, 0, 0, 2])).toEqual([1, 2, 3, 4]);
});
it('wandert als Ganzes mit, solange ihre Takte gleich zueinander stehen, sonst kommt sie unter «zu prüfen»', () => {
  const b = song(reihe(16));
  const n = { ...neu(b), notizen: [durch(b, 1), durch(b, 5, 6), durch(b, 6, 10), durch(b, 4, 8)] };
  expect(takte(weiter(n, song([91, ...reihe(16)])))).toEqual(['2', '6 7', '7 11', '5 9']);
  expect(takte(weiter(n, song([91, 92, 93, ...reihe(16)])))).toEqual(['4', 'prüfen 8', '9 13', '7 11']);
  expect(takte(weiter(n, song([1, 2, 3, 4, 5, 99, 6, ...reihe(10, 7)])))).toEqual(['1', 'prüfen 5', '7 11', 'prüfen 4']);
  expect(takte(weiter(n, song([1, 2, 3, 4, 6, ...reihe(10, 7)])))).toEqual(['1', 'prüfen 5', '5 9', 'prüfen 4']);
});
it('kommt zurück, sobald der Song wieder passt, und behält so lange die alten Noten', () => {
  const b = song(reihe(16)), n = { ...neu(b), notizen: [durch(b, 5, 6)] };
  const einmal = weiter(n, song([91, 92, 93, ...reihe(16)])), zweimal = weiter(einmal, song([91, 92, 93, 94, 95, ...reihe(16)]));
  expect(takte(einmal)).toEqual(['prüfen 8']);
  expect(Object.values(einmal.fassungen)).toEqual([n.beat]);
  expect(takte(zweimal)).toEqual(['10 11']);
  expect(takte(weiter(einmal, b))).toEqual(['5 6']);
  expect(weiter(einmal, b).fassungen).toEqual({});
  const alt = ausschnitt(einmal.notizen[0], felder(blaetter(leseBeat(JSON.parse(Object.values(einmal.fassungen)[0])))));
  const { f } = stand(b);
  expect(alt.ax).toBeLessThan(f.get(5)!.links);
  expect(alt.ax + alt.breite).toBeGreaterThan(f.get(6)!.rechts);
});
it('viele zufällige Änderungen: Jede gezeigte Notiz liegt unverformt auf genau ihren Takten', () => {
  let saat = 7;
  const zufall = (n: number) => { saat = (saat * 48271) % 2147483647; return saat % n; };
  let gezeigt = 0, geprueft = 0;
  for (let lauf = 0; lauf < 150; lauf++) {
    let naechster = 1000, inhalt = reihe(20 + zufall(50));
    const ids = [...inhalt];
    const arten = () => inhalt.map((n): Beat['taktarten'][number] => (n % 11 === 0 ? [2, 4] : [4, 4]));
    let b = song(inhalt, { taktarten: arten() });
    const wahl = Array.from({ length: 6 }, () => {
      const t = 1 + zufall(inhalt.length - 5), { f } = stand(b);
      return [t, ...[t + zufall(3), t + 4].filter((u) => zufall(2) && f.get(u)!.nr === f.get(t)!.nr)];
    });
    let n: Notizen = { ...neu(b), notizen: wahl.map((w) => durch(b, ...w)) };
    const anfang = n.notizen, gemeint = anfang.map((x) => x.takte.map((t) => ids[t.takt - 1]));
    for (let schritt = 0; schritt < 4; schritt++) {
      const wo = zufall(inhalt.length), was = zufall(3);
      inhalt = was === 0 ? inhalt.toSpliced(wo, 0, ...reihe(1 + zufall(4), (naechster += 10))) : was === 1 ? inhalt.toSpliced(wo, 1 + zufall(3)) : inhalt;
      b = song(inhalt, { taktarten: arten(), notiz: zufall(2) ? 'Eine Notiz unter dem Tempo' : '' });
      n = weiter(n, b);
      const { f } = stand(b);
      n.notizen.forEach((x, i) => {
        if (x.pruefen) { geprueft++; expect(n.fassungen[x.pruefen.fassung]).toBeTruthy(); return; }
        gezeigt++;
        expect(x.takte.map((t) => inhalt[t.takt - 1])).toEqual(gemeint[i]);
        const ort = platziere(x, f)!, zuege = verschiebe(x.zuege, ort.x, ort.y);
        // Neu gelesen berührt dieselbe Tinte dieselben Takte.
        expect(fasse(f, ort.nr, zuege).takte.map((t) => inhalt[t.takt - 1])).toEqual(gemeint[i]);
        const form = (z: Zug[]) => z[0].punkte.map((p, k) => p - z[0].punkte[k % 2]);
        form(x.zuege).forEach((p, k) => expect(Math.abs(p - form(anfang[i].zuege)[k])).toBeLessThan(0.15));
      });
    }
  }
  expect(gezeigt).toBeGreaterThan(1000);
  expect(geprueft).toBeGreaterThan(300);
});
it('erkennt einen umbenannten Song an seinen Takten', () => {
  const a = taktspuren(song(reihe(40)));
  expect(aehnlichkeit(a, taktspuren(song(reihe(40), { titel: 'Anders' })))).toBe(1);
  expect(aehnlichkeit(a, taktspuren(song(reihe(40, 20))))).toBeLessThan(0.9);
});
it('der Radierer trifft auch zwischen zwei Punkten', () => {
  expect(beruehrt([0, 0, 100, 0], 50, 3, 4)).toBe(true);
  expect(beruehrt([0, 0, 100, 0], 50, 6, 4)).toBe(false);
  expect(beruehrt([5, 5], 6, 6, 4)).toBe(true);
  expect(linie([1, 2])).toBe('M1 2h.01');
  expect(linie([0, 0, 10, 0, 20, 10])).toBe('M0 0Q10 0 15 5L20 10');
});
it('übernimmt Notizen aus 0.22.0 an derselben Stelle', () => {
  const b = song(reihe(16)), { f, roh, spuren } = stand(b), t = f.get(6)!;
  const n = uebernimm({ takte: spuren, striche: [{ id: 'a', farbe: 'blau', takt: 6, x: 0.5, y: 1, punkte: [0, 0, 2, 1] }, { id: 'b', farbe: 'rot', takt: 6, x: 0.55, y: 1, punkte: [0, 0] }] }, roh, spuren, f);
  expect(n.notizen.map((x) => [x.zuege.length, x.takte.map((k) => k.takt)])).toEqual([[2, [6]]]);
  expect(n.notizen[0].zuege[0].punkte[0]).toBeCloseTo((t.rechts - t.links) / 2, 1);
  const s = stand(song([91, 92, ...reihe(16)]));
  expect(takte(uebernimm({ takte: spuren, striche: [{ id: 'a', farbe: 'blau', takt: 6, x: 0.5, y: 1, punkte: [0, 0] }] }, s.roh, s.spuren, s.f))).toEqual(['8']);
});
it('sichert Notizen und nimmt sie wieder dazu, auch wenn der Song inzwischen anders ist', () => {
  const b = song(reihe(8)), n = { ...neu(b), notizen: [durch(b, 1), durch(b, 6)] };
  const datei = leseSicherung(schreibeSicherung({ a: n })).a, spaeter = song([90, ...reihe(8)]);
  const da = weiter({ ...n, notizen: [n.notizen[0]] }, spaeter);
  const beide = weiter(fuegeZusammen(da, datei) as Notizen, spaeter);
  expect(takte(beide)).toEqual(['2', '7']);
  expect(beide.fassungen).toEqual({});
  expect(() => leseSicherung('{}')).toThrow('keine gesicherte');
  expect(() => leseSicherung('abc')).toThrow('keine gesicherte');
  expect(() => leseSicherung(JSON.stringify({ art: 'drum-notebook-notizen', format: 2, songs: { a: { ...n, notizen: [{ id: 'x' }] } } }))).toThrow('beschädigt');
});
