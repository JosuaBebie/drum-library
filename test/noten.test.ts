import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loescheNoten, ordne, setzeNote, setzeTaktart, setzeTakte, setzeWiederholung, wechsleNote } from '../src/lib/bearbeiten.ts';
import { sichtbarGeaendert, uebernehmeKey, verwaist, weichtAb } from '../src/lib/keyabgleich.ts';
import { leseBeat, leseKey, neuerBeat, schreibeBeat, type Beat, type Key } from '../src/lib/modell.ts';
import { geometrie, MASS, notenbild, pausen, zeitX, ZEILENBREITE, type Element } from '../src/lib/notenbild.ts';
import { triolenFenster } from '../src/lib/triolen.ts';
import { alsBruch, ausBruch, kuerze, zaehlung, type Taktart } from '../src/lib/zeit.ts';

const key = leseKey(JSON.parse(readFileSync('library/key.json', 'utf8')));
const N = (instrument: string, start: string, dauer: string, takt = 1) => ({ instrument, takt, start: ausBruch(start), dauer: ausBruch(dauer) });
const beat = (noten: Beat['noten'], { taktart = [4, 4], takte = 1, ...rest }: Partial<Beat> & { taktart?: Taktart } = {}): Beat =>
  ({ ...neuerBeat('Test', key), takte, taktarten: Array<Taktart>(takte).fill(taktart), noten, ...rest });
const kurz = (b: Beat | null) => b?.noten.map((n) => `${n.instrument} ${alsBruch(n.start)} ${alsBruch(n.dauer)}`).sort();
const alsText = (e: { start: number; dauer: number }[]) => e.map((p) => `${alsBruch(p.start)}:${alsBruch(p.dauer)}`);
const elemente = (b: Beat) => notenbild(b).flatMap((z) => z.elemente);
const balken = (b: Beat) => elemente(b).filter((e): e is Element & { art: 'flaeche' } => e.teil === 'balken');
const glyphen = (b: Beat, teil: string) => elemente(b).flatMap((e) => (e.art === 'glyph' && e.teil === teil ? [e.glyph] : []));

describe('Zeit', () => {
  it('liest und schreibt Brüche exakt', () => {
    expect(ausBruch('2/8')).toBe(48);
    expect(alsBruch(ausBruch('1/12'))).toBe('1/12');
    expect(() => ausBruch('1/7')).toThrow();
    expect(() => ausBruch('0.5')).toThrow();
  });
  it('kürzt auf schreibbare Dauern', () => {
    expect(kuerze(48, 24)).toBe(24);
    expect(kuerze(48, 30)).toBe(24);
    expect(kuerze(48, 2)).toBe(0);
  });
});

describe('Datei', () => {
  it('überlebt Schreiben und Lesen', () => {
    const b = beat([N('hihat', '1/12', '1/12'), N('kick', '3/16', '3/16')], { notiz: 'mit "Zitat"' });
    expect(leseBeat(JSON.parse(schreibeBeat(b)))).toEqual({ ...b });
  });
  it('meldet Fehler mit Ort', () => {
    const roh = JSON.parse(schreibeBeat(beat([N('kick', '0', '1/4')])));
    expect(() => leseBeat({ ...roh, noten: [{ ...roh.noten[0], instrument: 'x' }] })).toThrow(/Note 1.*x/);
    expect(() => leseBeat({ ...roh, noten: [{ ...roh.noten[0], takt: 2 }] })).toThrow(/takt/);
    expect(() => leseBeat({ ...roh, noten: [{ ...roh.noten[0], start: '1/1' }] })).toThrow(/ausserhalb/);
  });
});

describe('Noten setzen', () => {
  it('kürzt die vorherige Note derselben Stimme, nicht die der anderen', () => {
    const b = beat([N('hihat', '0', '1/4'), N('kick', '0', '1/4')]);
    expect(kurz(setzeNote(b, N('snare', '1/8', '1/8')))).toEqual(['hihat 0 1/8', 'kick 0 1/4', 'snare 1/8 1/8']);
  });
  it('gibt einem Akkord eine gemeinsame Dauer', () => {
    expect(kurz(setzeNote(beat([N('hihat', '0', '1/4')]), N('snare', '0', '1/8')))).toEqual(['hihat 0 1/8', 'snare 0 1/8']);
  });
  it('kürzt die neue Note an der nächsten Note und am Taktstrich', () => {
    expect(kurz(setzeNote(beat([N('hihat', '1/8', '1/8')]), N('snare', '0', '1/4')))).toContain('snare 0 1/8');
    expect(kurz(setzeNote(beat([]), N('snare', '7/8', '1/2')))).toEqual(['snare 7/8 1/8']);
  });
  it('lehnt Noten ab, die zu nah liegen', () => {
    expect(setzeNote(beat([N('hihat', '1/32', '1/32')]), N('snare', '1/48', '1/48'))).toBeNull();
  });
  it('verändert den alten Beat nicht', () => {
    const b = beat([N('hihat', '0', '1/4')]);
    const vorher = structuredClone(b);
    setzeNote(b, N('snare', '1/8', '1/8'));
    expect(b).toEqual(vorher);
  });
  it('wechselt auf derselben Linie und löscht am Ende', () => {
    let b = beat([N('snare', '0', '1/4')]);
    b = wechsleNote(b, b.noten[0]);
    expect(kurz(b)).toEqual(['crossstick 0 1/4']);
    expect(wechsleNote(b, b.noten[0]).noten).toEqual([]);
  });
  it('entfernt bei kürzerer Taktart nur, was nicht mehr passt', () => {
    expect(kurz(setzeTaktart(beat([N('kick', '0', '1/1'), N('snare', '3/4', '1/4')]), [1], [3, 4]))).toEqual(['kick 0 3/4']);
  });
});

describe('Noten löschen', () => {
  const setze = (b: Beat, ...noten: Beat['noten']) => noten.reduce((x, n) => setzeNote(x, n)!, b);
  const ohne = (b: Beat, ...starts: string[]) => loescheNoten(b, b.noten.filter((n) => starts.includes(alsBruch(n.start))));

  it('gibt der gekürzten Note ihre Länge zurück, die Triole verschwindet samt Pausen', () => {
    const vorher = beat([N('kick', '1/2', '1/4')]);
    const triole = setze(vorher, N('kick', '2/3', '1/6'), N('kick', '5/6', '1/6'));
    expect(kurz(triole)).toContain('kick 1/2 1/6');
    const danach = ohne(triole, '2/3', '5/6');
    expect(danach.noten).toEqual(vorher.noten);
    expect(elemente(danach)).toEqual(elemente(vorher));
  });
  it('löst eine Triole auf, von der nur der Schlag bleibt, auch einzeln gelöscht und nach dem Laden', () => {
    const b = leseBeat(JSON.parse(schreibeBeat(beat([N('snare', '0', '1/12'), N('snare', '1/12', '1/12'), N('snare', '1/6', '1/12')]))));
    const eine = ohne(b, '1/12');
    expect(kurz(eine)).toEqual(['snare 0 1/12', 'snare 1/6 1/12']); // noch immer eine Triole
    expect(kurz(ohne(eine, '1/6'))).toEqual(['snare 0 1/8']);
  });
  it('lässt andere Triolen im selben Takt in Ruhe', () => {
    const b = beat([N('snare', '0', '1/12'), N('snare', '1/12', '1/12'), N('snare', '1/2', '1/12')]);
    expect(kurz(ohne(b, '1/12'))).toEqual(['snare 0 1/8', 'snare 1/2 1/12']);
  });
  it('löst beim Wechseln des Instruments nichts auf', () => {
    const b = beat([N('snare', '0', '1/12'), N('snare', '1/6', '1/12')]);
    expect(kurz(wechsleNote(b, b.noten[1]))).toEqual(['crossstick 1/6 1/12', 'snare 0 1/12']);
  });
});

describe('Taktart pro Takt und Wiederholungen', () => {
  const hin = (b: Beat) => leseBeat(JSON.parse(schreibeBeat(b)));

  it('ändert nur den gewählten Takt und überlebt Schreiben und Lesen', () => {
    const b = setzeTaktart(beat([N('kick', '3/4', '1/4', 1), N('kick', '3/4', '1/4', 2)], { takte: 3 }), [2], [3, 4]);
    expect(b.taktarten).toEqual([[4, 4], [3, 4], [4, 4]]);
    expect(b.noten.map((n) => n.takt)).toEqual([1]);
    expect(hin(b)).toEqual(b);
    expect(setzeTakte(b, 4).taktarten).toHaveLength(4);
    expect(schreibeBeat(beat([]))).toContain('"taktart": [4, 4]');
    expect(() => leseBeat({ ...JSON.parse(schreibeBeat(b)), takte: 4 })).toThrow(/taktarten/);
  });
  it('hält gleiche Zeit gleich breit und passt immer in die Zeile', () => {
    const arten: Taktart[][] = [[[4, 4], [3, 4], [4, 4], [7, 8]], [[3, 4], [6, 8], [3, 4], [6, 8]], [[4, 4], [4, 4], [4, 4], [4, 4], [3, 4]]];
    for (const taktarten of arten) {
      const b = beat([], { takte: taktarten.length, taktarten });
      const g = geometrie(b);
      const viertel = taktarten.map((_, i) => zeitX(g, i + 1, 48) - zeitX(g, i + 1, 0));
      viertel.forEach((v) => expect(v).toBeCloseTo(viertel[0]));
      notenbild(b).forEach((z) => expect(z.breite).toBeLessThanOrEqual(ZEILENBREITE + 1e-9));
    }
  });
  it('schreibt die Taktart an jeden Wechsel', () => {
    const b = beat([], { takte: 5, taktarten: [[4, 4], [3, 4], [3, 4], [4, 4], [3, 4]] });
    expect(glyphen(b, 'system').filter((g) => g.startsWith('zahl'))).toHaveLength(8);
  });
  it('setzt Wiederholungen in den nächsten freien Takt und überschreibt nichts', () => {
    const b = beat([N('kick', '0', '1/4')], { takte: 2, taktart: [3, 4] });
    const eins = setzeWiederholung(b, 1, 1)!;
    expect(eins.wiederholungen).toEqual([{ takt: 2, takte: 1 }]);
    const zwei = setzeWiederholung(eins, 1, 2)!;
    expect([zwei.takte, zwei.wiederholungen.at(-1)]).toEqual([4, { takt: 3, takte: 2 }]);
    expect(zwei.noten).toEqual(b.noten);
    expect(hin(zwei)).toEqual(zwei);
    expect(glyphen(zwei, 'wiederholung')).toEqual(['wiederholung1', 'wiederholung2', 'zwei']);
    expect(glyphen(zwei, 'pause')).not.toContain('pause192');
  });
  it('setzt keine 2-Takt-Wiederholung über den Zeilenumbruch', () => {
    const voll = beat([1, 2, 3].map((t) => N('kick', '0', '1/4', t)), { takte: 3 });
    expect(setzeWiederholung(voll, 1, 2)).toBeNull();
  });
  it('Wiederholungen folgen der Taktart ihres Originals und enden mit ihrem Takt', () => {
    const b = setzeWiederholung(beat([N('kick', '0', '1/4')], { takte: 2 }), 1, 1)!;
    expect(setzeTaktart(b, [1], [3, 4]).taktarten).toEqual([[3, 4], [3, 4]]);
    expect(setzeTakte(b, 1).wiederholungen).toEqual([]);
  });
});

describe('Zählzahlen', () => {
  const z = (schritt: number, art: Taktart = [2, 4]) => zaehlung(art, schritt).map((x) => x.text).join(' ');
  it('folgen der Notenlänge', () => {
    expect(z(96, [4, 4])).toBe('1 3');
    expect(z(48)).toBe('1 2');
    expect(z(24)).toBe('1 + 2 +');
    expect(z(12)).toBe('1 e + a 2 e + a');
    expect(z(6)).toBe('1 · e · + · a · 2 · e · + · a ·');
    expect(z(16)).toBe('1 + a 2 + a');
    expect(z(8)).toBe('1 · · + · · 2 · · + · ·');
    expect(z(24, [6, 8])).toBe('1 2 3 4 5 6');
  });
});

describe('Pausen und Triolen', () => {
  const p = (e: [string, string][], art: [number, number] = [4, 4]) => {
    const ereignisse = e.map(([start, dauer]) => ({ start: ausBruch(start), dauer: ausBruch(dauer) }));
    return alsText(pausen(ereignisse, triolenFenster(ereignisse, (art[0] * 192) / art[1]), art));
  };
  it('geht nicht über eine Zählzeit hinaus', () => {
    expect(p([['0', '1/8']])).toEqual(['1/8:1/8', '1/4:1/4', '1/2:1/4', '3/4:1/4']);
    expect(p([['3/16', '1/16']]).slice(0, 2)).toEqual(['0:1/8', '1/8:1/16']);
    expect(p([['0', '3/8']], [6, 8])).toEqual(['3/8:3/8']);
  });
  it('füllt Triolen mit Triolenpausen', () => {
    expect(p([['1/12', '1/12']]).slice(0, 2)).toEqual(['0:1/12', '1/6:1/12']);
  });
  it('erkennt die Gruppen', () => {
    const f = (e: [number, number][]) => triolenFenster(e.map(([start, dauer]) => ({ start, dauer })), 192).map((w) => [w.start, w.ende]);
    expect(f([[0, 16], [16, 16], [32, 16]])).toEqual([[0, 48]]);
    expect(f([[0, 32], [32, 16]])).toEqual([[0, 48]]); // Shuffle
    expect(f([[0, 32], [32, 32], [64, 32]])).toEqual([[0, 96]]); // Vierteltriole
    expect(f([[24, 8], [32, 8], [40, 8]])).toEqual([[24, 48]]); // 16tel-Triole
  });
  it('Noten und Pausen füllen jede Stimme lückenlos', () => {
    const e = [[0, 24], [48, 16], [80, 16], [96, 12], [120, 6]].map(([start, dauer]) => ({ start, dauer }));
    const alle = [...e, ...pausen(e, triolenFenster(e, 192), [4, 4])].sort((a, b) => a.start - b.start);
    let t = 0;
    for (const x of alle) { expect(x.start).toBe(t); t += x.dauer; }
    expect(t).toBe(192);
  });
});

describe('Notenbild', () => {
  it('setzt Noten streng proportional, unabhängig vom Inhalt', () => {
    const x = (t: number) => zeitX(geometrie(beat([])), 1, t);
    expect(x(48) - x(0)).toBeCloseTo(2 * (x(72) - x(48)));
    expect(x(48) - x(0)).toBeCloseTo(x(192 - 48) - x(96));
    const kick = (b: Beat) => elemente(b).find((e) => e.note?.instrument === 'kick' && e.art === 'glyph') as { x: number };
    const voll = beat([N('kick', '1/2', '1/4'), ...Array.from({ length: 16 }, (_, i) => N('hihat', `${i}/16`, '1/16'))]);
    expect(kick(voll).x).toBe(kick(beat([N('kick', '1/2', '1/4')])).x);
  });
  it('stellt vier Takte in eine Zeile', () => {
    const z = notenbild(beat([], { takte: 6 }));
    expect(z.map((r) => r.takte)).toEqual([4, 2]);
    const g = geometrie(beat([], { takte: 6 }));
    expect(zeitX(g, 5, 0)).toBe(zeitX(g, 1, 0));
    expect(MASS.innen / 32).toBeGreaterThan(MASS.kopfbreite);
  });
  it('verbindet Achtel pro Zählzeit mit Balken', () => {
    expect(balken(beat(Array.from({ length: 8 }, (_, i) => N('hihat', `${i}/8`, '1/8'))))).toHaveLength(4);
    expect(balken(beat(Array.from({ length: 6 }, (_, i) => N('hihat', `${i}/8`, '1/8')), { taktart: [6, 8] }))).toHaveLength(2);
    expect(glyphen(beat([N('snare', '0', '1/8')]), 'note')).toContain('fahne1oben');
  });
  it('zeichnet bei punktierter Achtel und 16tel einen kurzen zweiten Balken nach links', () => {
    const [lang, stummel] = balken(beat([N('snare', '0', '3/16'), N('snare', '3/16', '1/16')]));
    expect(stummel.b).toBeLessThan(lang.b / 2);
    expect(stummel.x + stummel.b).toBeCloseTo(lang.x + lang.b);
  });
  it('klammert Triolen nur, wenn kein Balken sie zeigt', () => {
    const klammern = (b: Beat) => elemente(b).filter((e) => e.teil === 'triole' && e.art === 'linie').length;
    const achtel = beat([N('snare', '0', '1/12'), N('snare', '1/12', '1/12'), N('snare', '1/6', '1/12')]);
    expect(glyphen(achtel, 'triole')).toHaveLength(1);
    expect(klammern(achtel)).toBe(0);
    expect(klammern(beat([N('snare', '0', '1/12'), N('snare', '1/6', '1/12')]))).toBe(4);
  });
  it('zeigt nur eine Pause, wo Hände und Füsse schweigen', () => {
    // Josuas Beispiel vom 23.12.
    const b = beat([N('snare', '1/8', '1/8'), N('tom-hoch', '1/4', '1/12'), N('kick', '3/4', '1/12'), N('snare', '5/6', '1/12')]);
    const x = (t: string) => zeitX(geometrie(b), 1, ausBruch(t));
    const pausenX = elemente(b).flatMap((e) => (e.art === 'glyph' && e.teil === 'pause' ? [[e.glyph, e.x]] : []));
    expect(pausenX).toEqual([['pause24', x('0')], ['pause24', x('1/3')], ['pause24', x('5/12')], ['pause48', x('1/2')], ['pause24', x('11/12')]]);
    expect(glyphen(b, 'triole')).toHaveLength(2);
  });
  it('schreibt keine Pause, solange die andere Stimme klingt', () => {
    expect(glyphen(beat([N('kick', '0', '1/4'), N('snare', '1/4', '1/4'), N('kick', '1/2', '1/4'), N('snare', '3/4', '1/4')]), 'pause')).toEqual([]);
    // Gerade Achtel unten, Triole oben: Der Rest dazwischen ist keine ganze Triolennote.
    expect(glyphen(beat([N('kick', '0', '1/8'), N('snare', '1/6', '1/12'), N('kick', '1/4', '1/4'), N('kick', '1/2', '1/2')]), 'pause')).toEqual([]);
  });
  it('zeigt leere Takte als ganze Pause und schweigende Stimmen gar nicht', () => {
    expect(glyphen(beat([]), 'pause')).toEqual(['pause192']);
    expect(glyphen(beat(Array.from({ length: 4 }, (_, i) => N('kick', `${i}/4`, '1/4'))), 'pause')).toEqual([]);
  });
});

describe('Haupt-Key', () => {
  const mit = (aenderung: (k: Key) => void) => { const k = structuredClone(key); aenderung(k); return k; };
  const b = beat([N('snare', '0', '1/4'), N('cowbell', '1/4', '1/4')]);

  it('lässt alte Beats unverändert und meldet nur Abweichungen', () => {
    const neu = mit((k) => (k.instrumente.find((i) => i.id === 'snare')!.linie = 2));
    const vorher = JSON.stringify(notenbild(b));
    expect(weichtAb(b, key)).toBe(false);
    expect(weichtAb(b, mit((k) => k.instrumente.reverse()))).toBe(false);
    expect(weichtAb(b, neu)).toBe(true);
    expect(JSON.stringify(notenbild(b))).toBe(vorher);
    expect([...sichtbarGeaendert(b, neu)]).toEqual(['snare']);
    expect(uebernehmeKey(b, neu).key.instrumente.find((i) => i.id === 'snare')!.linie).toBe(2);
  });
  it('behält Instrumente, die im Haupt-Key fehlen', () => {
    const neu = mit((k) => (k.instrumente = k.instrumente.filter((i) => i.id !== 'cowbell')));
    const danach = uebernehmeKey(b, neu);
    expect(verwaist(b, neu).map((i) => i.id)).toEqual(['cowbell']);
    expect(danach.noten).toHaveLength(2);
    expect(weichtAb(danach, neu)).toBe(false);
    expect(leseBeat(JSON.parse(schreibeBeat(danach)))).toBeTruthy();
  });
  it('ordnet neu, wenn ein Instrument die Stimme wechselt', () => {
    const neu = mit((k) => (k.instrumente.find((i) => i.id === 'kick')!.stimme = 'oben'));
    const c = beat([N('kick', '0', '1/4'), N('hihat', '0', '1/8'), N('hihat', '1/8', '1/8')]);
    expect(kurz(uebernehmeKey(c, neu))).toContain('kick 0 1/8');
    expect(ordne(c).noten).toHaveLength(3);
  });
});
