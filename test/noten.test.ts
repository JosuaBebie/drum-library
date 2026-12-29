import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { fehlendeZeichen, fuegeEin, fuegeTaktEin, kopiere, loescheGabel, loescheNoten, loescheTakt, mitZahl, schalteGabel, schalteZahlen, setzeAngabe, setzeGabeltext, setzeNote, setzeTaktart, setzeTakte, setzeWiederholung, wechsleAkzent, wechsleNote, wechsleZusatz } from '../src/lib/bearbeiten.ts';
import { ersetzeInstrument, keyaenderungen, uebernehmeKey, verwaist, weichtAb } from '../src/lib/keyabgleich.ts';
import { leseBeat, leseKey, neuerBeat, schreibeBeat, type Beat, type Taktangabe, type Key, type Note } from '../src/lib/modell.ts';
import { geometrie, halsX, kasten, MASS, notenbild, zeilen, zeitX, ZEILENBREITE, type Element } from '../src/lib/notenbild.ts';
import { einrasten, ziel, type Raster } from '../src/lib/raster.ts';
import { schreibe } from '../src/lib/schreibregeln.ts';
import { taktbereiche, taktnummern } from '../src/lib/ablauf.ts';
import { aktionVon, anzeige, einwand, kuerzelVon, leseTasten, STANDARDTASTEN } from '../src/lib/tasten.ts';
import { alsBruch, ausBruch, kuerze, wunschLaenge, zaehlung, type Taktart } from '../src/lib/zeit.ts';

const key = leseKey(JSON.parse(readFileSync('test/daten/key.json', 'utf8')));
/** raster = die Notenlänge, die beim Schreiben eingestellt war. */
const N = (instrument: string, start: string, raster = '1/4', takt = 1): Note => {
  const lang = wunschLaenge(ausBruch(raster), [4, 4]);
  return { instrument, takt, start: ausBruch(start), ...(lang ? { lang } : {}) };
};
const beat = (noten: Beat['noten'], { taktart = [4, 4], takte = 1, ...rest }: Partial<Beat> & { taktart?: Taktart } = {}): Beat =>
  ({ ...neuerBeat('Test', key), takte, taktarten: Array<Taktart>(takte).fill(taktart), noten, ...rest });
/** Takt 1, wie er geschrieben wird: Instrument, Ort, notierte Länge. */
const kurz = (b: Beat | null) => {
  if (!b) return undefined;
  const hier = b.noten.filter((n) => n.takt === 1);
  const { schlaege } = schreibe(hier, b.taktarten[0]);
  return hier.map((n) => `${n.instrument} ${alsBruch(n.start)} ${alsBruch(schlaege.find((e) => e.start === n.start)!.dauer)}`).sort();
};
const alsText = (e: { start: number; dauer: number }[]) => e.map((p) => `${alsBruch(p.start)}:${alsBruch(p.dauer)}`);
const anfaenge = (b: Beat, proZeile?: number) => zeilen(b, proZeile).anfaenge;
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
  it('kürzt die vorherige Note, auf jedem Instrument', () => {
    const b = beat([N('hihat', '0', '1/4'), N('kick', '0', '1/4')]);
    expect(kurz(setzeNote(b, N('snare', '1/8', '1/8')))).toEqual(['hihat 0 1/8', 'kick 0 1/8', 'snare 1/8 1/8']);
  });
  it('gibt einem Akkord eine gemeinsame Dauer', () => {
    expect(kurz(setzeNote(beat([N('hihat', '0', '1/2')]), N('snare', '0', '1/8')))).toEqual(['hihat 0 1/4', 'snare 0 1/4']);
    expect(kurz(setzeNote(beat([N('hihat', '0', '1/8')]), N('snare', '0', '1/2')))).toEqual(['hihat 0 1/2', 'snare 0 1/2']);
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
  const ohne = (b: Beat, ...starts: string[]) => loescheNoten(b, b.noten.filter((n) => starts.includes(alsBruch(n.start))));
  it('hinterlässt keine Spur: Es sieht aus, als wäre die Note nie da gewesen', () => {
    const vorher = beat([N('kick', '1/2'), N('hihat', '0', '1/2')]);
    const triole = [N('kick', '2/3'), N('kick', '5/6'), N('hihat', '1/8')].reduce((x, n) => setzeNote(x, n)!, vorher);
    expect(glyphen(triole, 'triole')).toHaveLength(1);
    expect(elemente(ohne(triole, '2/3', '5/6', '1/8'))).toEqual(elemente(vorher));
  });
  it('löst eine Triole auf, von der nur der Schlag bleibt', () => {
    const b = beat([N('snare', '0'), N('snare', '1/12'), N('snare', '1/6'), N('snare', '1/2'), N('snare', '7/12')]);
    expect(kurz(ohne(b, '1/12'))).toEqual(['snare 0 1/12', 'snare 1/2 1/12', 'snare 1/6 1/12', 'snare 7/12 1/12']);
    expect(kurz(ohne(b, '1/12', '1/6'))).toEqual(['snare 0 1/4', 'snare 1/2 1/12', 'snare 7/12 1/12']);
  });
});

describe('Kopieren und Einfügen', () => {
  const orte = (b: Beat) => b.noten.map((n) => `${n.instrument} ${n.takt} ${alsBruch(n.start)}`).sort();
  const eingefuegt = (r: ReturnType<typeof fuegeEin>) => { if (typeof r === 'string') throw new Error(r); return r.beat; };
  const muster = [N('hihat', '1/4'), N('kick', '1/4'), N('hihat', '5/16')];

  it('setzt die erste Note an die Stelle und behält Abstände und Vorhandenes', () => {
    const b = beat([...muster, N('snare', '3/4')]);
    const neu = eingefuegt(fuegeEin(b, kopiere(b, muster), 1, ausBruch('3/4')));
    expect(orte(neu)).toEqual(orte(beat([...b.noten, N('hihat', '3/4'), N('kick', '3/4'), N('hihat', '13/16')])));
    expect(b.noten).toHaveLength(4);
  });
  it('geht über den Taktstrich und hängt fehlende Takte an', () => {
    const b = beat(muster);
    const neu = eingefuegt(fuegeEin(b, kopiere(b, muster), 1, ausBruch('15/16')));
    expect(neu.takte).toBe(2);
    expect(neu.noten).toContainEqual(N('hihat', '0', '1/4', 2));
    expect(leseBeat(JSON.parse(schreibeBeat(neu))).noten).toHaveLength(6);
  });
  it('zählt Abstände über Takte mit verschiedener Taktart', () => {
    const b = { ...beat([N('kick', '0'), N('kick', '1/4', '1/4', 2)], { takte: 3 }), taktarten: [[3, 4], [4, 4], [4, 4]] as Taktart[] };
    expect(kopiere(b, b.noten).map((k) => alsBruch(k.abstand))).toEqual(['0', '1/1']);
    expect(orte(eingefuegt(fuegeEin(b, kopiere(b, b.noten), 2, 0)))).toContain('kick 3 0');
  });
  it('verdoppelt nichts und behält lange Noten', () => {
    const b = beat([N('crash', '0', '1/1')], { takte: 2 });
    expect(eingefuegt(fuegeEin(b, kopiere(b, b.noten), 1, 0)).noten).toEqual(b.noten);
    expect(eingefuegt(fuegeEin(b, kopiere(b, b.noten), 2, 0)).noten[1].lang).toBe(192);
  });
  it('fügt lieber nichts ein, als etwas zu verlieren', () => {
    const wdh = setzeWiederholung(beat(muster), 1)!;
    expect(fuegeEin(wdh, kopiere(wdh, muster), 1, ausBruch('15/16'))).toMatch(/Takt 2 steht eine Wiederholung/);
    const eng = beat([N('snare', '1/4')]);
    expect(fuegeEin(eng, [{ instrument: 'hihat', abstand: 0 }], 1, 47)).toMatch(/zu nah/);
    expect(fuegeEin(eng, [{ instrument: 'splash', abstand: 0 }], 1, 0)).toMatch(/fehlt im Key/);
  });
  it('zeigt in der Vorschau genau die neuen Noten, so lang wie nachher', () => {
    const b = beat([N('snare', '3/16')]);
    const r = fuegeEin(b, [{ instrument: 'hihat', abstand: 0 }, { instrument: 'hihat', abstand: 12 }], 1, 0);
    if (typeof r === 'string') throw new Error(r);
    const vorschau = notenbild(r.beat, { nur: r.noten }).flatMap((z) => z.elemente);
    expect(vorschau.every((e) => e.teil === 'balken' || r.noten.some((n) => n.start === e.note?.start && n.instrument === e.note.instrument))).toBe(true);
    const koepfe = (el: Element[]) => el.filter((e) => e.art === 'glyph' && e.note?.instrument === 'hihat');
    expect(koepfe(vorschau)).toEqual(koepfe(elemente(r.beat)));
  });
  it('rastet auf der gewählten Notenlänge ein', () => {
    const wo = (ticks: number) => einrasten(beat([]), { takt: 1, ticks }, { wert: 24, art: 'gerade' });
    expect([-9, 10, 13, 500].map(wo)).toEqual([0, 0, 24, 168]);
  });
});

describe('Akzente und Kringel', () => {
  const erste = (b: Beat, instrument: string) => b.noten.find((n) => n.instrument === instrument)!;
  const rechts = (b: Beat, instrument: string) => wechsleAkzent(b, erste(b, instrument));

  it('Rechtsklick geht ohne → laut → leise → ohne', () => {
    const start = beat([N('snare', '1/4'), N('snare', '1/2')]);
    let b = start;
    const folge = [1, 2, 3].map(() => { b = rechts(b, 'snare'); return erste(b, 'snare').akzent; });
    expect(folge).toEqual(['laut', 'leise', undefined]);
    expect(b).toEqual(start);
    expect(rechts(start, 'snare').noten[1]).toEqual(start.noten[1]);
  });
  it('ein Akkord bekommt nur ein ^', () => {
    const b = rechts(rechts(beat([N('hihat', '0'), N('snare', '0'), N('kick', '0')]), 'hihat'), 'snare');
    expect(b.noten.map((n) => n.akzent)).toEqual(['laut', 'leise', undefined]);
    expect(erste(rechts(b, 'kick'), 'kick').akzent).toBe('leise');
    const alle = { ...b, noten: b.noten.map((n) => ({ ...n, akzent: 'laut' as const })) };
    expect(elemente(alle).filter((e) => e.art === 'strich')).toHaveLength(1);
  });
  it('überlebt Datei, Instrumentwechsel und Kopieren', () => {
    const b = rechts(beat([N('snare', '1/4')]), 'snare');
    expect(leseBeat(JSON.parse(schreibeBeat(b)))).toEqual(b);
    expect(wechsleNote(b, b.noten[0]).noten[0].akzent).toBe('laut');
    const r = fuegeEin(b, kopiere(b, b.noten), 1, ausBruch('1/2'));
    expect(typeof r === 'string' ? r : r.noten[0].akzent).toBe('laut');
    expect(() => leseBeat(JSON.parse(schreibeBeat(b).replace('"laut"', '"x"')))).toThrow(/akzent/);
  });
  it('stehen ausserhalb der Balken, die Triolenziffer noch weiter draussen', () => {
    const muster = ['0', '1/12', '1/6'].map((s) => ({ ...N('hihat-offen', s, '1/12'), akzent: 'laut' as const }));
    const el = elemente(beat(muster));
    const balkenOben = Math.min(...balken(beat(muster)).map((e) => e.y));
    const kreise = el.flatMap((e) => (e.art === 'kreis' ? [e.y + e.r] : []));
    const dach = el.flatMap((e) => (e.art === 'strich' ? [e.y] : []));
    const ziffer = el.find((e) => e.teil === 'triole' && e.art === 'glyph') as Element & { art: 'glyph' };
    expect(kreise).toHaveLength(3);
    expect(Math.max(...kreise)).toBeLessThan(balkenOben);
    expect(dach).toHaveLength(3);
    expect(Math.max(...dach) + 1.1).toBeLessThan(Math.min(...kreise) - 0.72);
    expect(ziffer.y).toBeLessThan(Math.min(...dach));
  });
  it('alle Hälse einer Zeile enden auf gleicher Höhe, der oberste Balken auch', () => {
    const b = beat([
      N('crash', '0', '1/8'), N('hihat', '1/8', '1/8'), N('snare', '1/4', '1/16'), N('snare', '5/16', '1/16'), N('kick', '1/2'), N('kick', '3/4', '1/8'),
      N('snare', '0', '1/32', 2), N('snare', '1/32', '1/32', 2), N('snare', '1/2', '1/2', 2), N('kick', '0', '1/8', 5), N('kick', '1/8', '1/8', 5)], { takte: 5 });
    const [erste, zweite] = notenbild(b);
    const enden = (z: typeof erste) => z.elemente.flatMap((e) => (e.art === 'linie' && e.teil === 'note' && e.x1 === e.x2 ? [Math.min(e.y1, e.y2)] : []));
    const oben = (z: typeof erste) => Math.min(...z.elemente.flatMap((e) => (e.art === 'flaeche' ? [e.y] : [])));
    expect(enden(erste)).toHaveLength(9);
    expect(new Set([...enden(erste), oben(erste)]).size).toBe(1);
    // Jede Zeile für sich: Ohne hohe Noten liegen die Balken tiefer.
    expect(new Set([...enden(zweite), oben(zweite)]).size).toBe(1);
    expect(oben(zweite)).toBeGreaterThan(oben(erste));
  });
  it('auch bei den Füssen oben, über Linien und Balken der Hände', () => {
    const dach = (b: Beat) => (elemente(b).find((e) => e.art === 'strich') as Element & { art: 'strich' }).y;
    const kick = { ...N('kick', '1/16'), akzent: 'laut' as const };
    expect(dach(beat([kick])) + 1.1).toBeLessThan(-2);
    const zwischen = beat([N('hihat', '0'), N('hihat', '1/8'), kick]);
    expect(dach(zwischen) + 1.1).toBeLessThan(Math.min(...balken(zwischen).map((e) => e.y)));
    const daneben = beat([N('hihat', '0'), N('hihat', '1/8'), { ...kick, start: ausBruch('3/16') }]);
    expect(dach(daneben)).toBe(dach(zwischen));
  });
});

describe('Zeilen im Editor', () => {
  const lang = (takte: number, wiederholungen: Beat['wiederholungen'] = []) => beat([], { takte, wiederholungen });
  it('haben höchstens zwei Takte, die Übersicht vier', () => {
    expect(anfaenge(lang(5), 2)).toEqual([1, 3, 5]);
    expect(anfaenge(lang(5))).toEqual([1, 5]);
    expect(notenbild(lang(5), { proZeile: 2 }).map((z) => z.takte)).toEqual([2, 2, 1]);
  });
  it('trennen ein Wiederholungszeichen für zwei Takte nie', () => {
    const b = lang(8, [{ takt: 6, takte: 2 }]);
    expect(anfaenge(b, 2)).toEqual([1, 3, 5, 8]); // 5 und 6+7
    for (const z of notenbild(b, { proZeile: 2 })) expect(z.breite).toBeLessThanOrEqual(MASS.kopf + 2 * MASS.takt + 0.3 + 1e-9);
  });
  it('bleiben auch bei Taktwechseln in der Breite', () => {
    const b = { ...lang(4), taktarten: [[4, 4], [3, 4], [12, 8], [4, 4]] as Taktart[] };
    for (const z of notenbild(b, { proZeile: 2 })) expect(z.breite).toBeLessThanOrEqual(MASS.kopf + 2 * MASS.takt + 0.3 + 1e-9);
  });
});

describe('Schreibregeln', () => {
  const linie = (starts: number[], art: Taktart = [4, 4]) => schreibe(starts.map((start) => ({ start })), art);
  const laengen = (starts: string[], art?: Taktart) => linie(starts.map(ausBruch), art).schlaege.map((e) => alsBruch(e.dauer)).join(' ');

  it('das Raster beim Schreiben ändert das Notenbild nicht (Josuas Beispiel vom 24.12.)', () => {
    const mit = (raster: Raster) => {
      let b = beat([]);
      const klick = (instrument: string, start: string) => {
        const linie = key.instrumente.find((i) => i.id === instrument)!.linie!;
        const z = ziel(b, { takt: 1, ticks: ausBruch(start), linie }, raster);
        if (!z || !('neu' in z)) throw new Error('trifft nicht');
        b = setzeNote(b, { ...z.neu, instrument })!;
      };
      for (let i = 0; i < 8; i++) klick('hihat', `${i}/8`);
      for (const s of ['1/4', '3/4']) klick('snare', s);
      for (const s of ['0', '1/8', '3/8', '1/2']) klick('kick', s);
      return b;
    };
    const [achtel, sechzehntel, zweiunddreissigstel] = [24, 12, 6].map((wert) => mit({ wert, art: 'gerade' }));
    expect(schreibeBeat(sechzehntel)).toBe(schreibeBeat(achtel));
    expect(schreibeBeat(zweiunddreissigstel)).toBe(schreibeBeat(achtel));
    expect(balken(sechzehntel)).toHaveLength(4); // vier Achtelpaare, nirgends ein zweiter Balken
    expect(glyphen(sechzehntel, 'note').filter((g) => g.startsWith('fahne'))).toEqual([]);
  });
  it('kennt alle 16tel-Muster einer Zählzeit', () => {
    const tafel: Record<string, string> = {
      'x...': '1/4', 'xx..': '1/16 3/16', 'x.x.': '1/8 1/8', 'x..x': '3/16 1/16',
      'xxx.': '1/16 1/16 1/8', 'x.xx': '1/8 1/16 1/16', 'xx.x': '1/16 1/8 1/16', 'xxxx': '1/16 1/16 1/16 1/16',
      '.x..': '3/16', '..x.': '1/8', '...x': '1/16', '.xx.': '1/16 1/8', '.x.x': '1/8 1/16', '..xx': '1/16 1/16', '.xxx': '1/16 1/16 1/16',
    };
    for (const [muster, soll] of Object.entries(tafel))
      expect(laengen([...muster].flatMap((z, i) => (z === 'x' ? [`${i}/16`] : []))), muster).toBe(soll);
  });
  it('kennt alle Triolen-Muster einer Zählzeit', () => {
    expect(laengen(['0', '1/12', '1/6'])).toBe('1/12 1/12 1/12');
    expect(laengen(['0', '1/6'])).toBe('1/12 1/12');
    expect(laengen(['0', '1/12'])).toBe('1/12 1/12');
    expect(laengen(['1/12', '1/6'])).toBe('1/12 1/12');
    expect(laengen(['1/12'])).toBe('1/6');
    expect(laengen(['1/6'])).toBe('1/12');
  });
  it('schreibt jedes 32tel-Muster lückenlos und ohne Überlappung, in jeder Taktart', () => {
    for (const art of [[4, 4], [6, 8], [7, 8]] as Taktart[]) {
      const zz = art[1] === 8 && art[0] % 3 === 0 ? 72 : 48;
      for (let m = 1; m < 2 ** (zz / 6); m++) {
        const starts = Array.from({ length: zz / 6 }, (_, i) => i * 6).filter((_, i) => m & (1 << i));
        const { schlaege, pausen } = linie(starts, art);
        expect(schlaege.map((e) => e.start)).toEqual(starts);
        let t = 0;
        for (const e of [...schlaege, ...pausen].sort((a, b) => a.start - b.start)) {
          expect(e.start).toBe(t);
          expect(e.dauer).toBeGreaterThan(0);
          t += e.dauer;
        }
        expect(t).toBe((art[0] * 192) / art[1]);
      }
    }
  });
  it('geht nur auf Wunsch über die Zählzeit hinaus', () => {
    expect(laengen(['0', '3/8'])).toBe('1/4 1/8');
    expect(kurz(beat([N('kick', '0', '3/8'), N('kick', '3/8', '1/8')]))).toEqual(['kick 0 3/8', 'kick 3/8 1/8']);
    expect(kurz(beat([N('kick', '0', '1/1'), N('kick', '1/8')]))).toEqual(['kick 0 1/8', 'kick 1/8 1/8']);
    expect(laengen(['0'], [6, 8])).toBe('3/8');
  });
  it('liest alte Dateien mit dauer an jeder Note', () => {
    const roh = JSON.parse(schreibeBeat(beat([N('kick', '0', '1/2'), N('snare', '1/8')])));
    roh.noten[1].dauer = '1/16';
    expect(leseBeat(roh).noten).toEqual([{ instrument: 'kick', takt: 1, start: 0, lang: 96 }, { instrument: 'snare', takt: 1, start: 24 }]);
  });
  it('erkennt die Gruppen', () => {
    const f = (...starts: number[]) => linie(starts).triolen.map((w) => [w.start, w.ende]);
    expect(f(0, 16, 32)).toEqual([[0, 48]]);
    expect(f(0, 32)).toEqual([[0, 48]]); // Shuffle
    expect(f(0, 32, 48, 80)).toEqual([[0, 48], [48, 96]]); // zweimal Shuffle
    expect(f(0, 32, 64)).toEqual([[0, 96]]); // Vierteltriole
    expect(f(24, 32, 40)).toEqual([[24, 48]]); // 16tel-Triole
    expect(f(0, 24, 48)).toEqual([]);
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
  it('hält in einer Zeile gleiche Zeit gleich breit und passt immer in die Zeile', () => {
    const arten: Taktart[][] = [[[4, 4], [3, 4], [4, 4], [7, 8]], [[3, 4], [6, 8], [3, 4], [6, 8]], [[4, 4], [4, 4], [4, 4], [4, 4], [3, 4]]];
    for (const taktarten of arten) {
      const b = beat([], { takte: taktarten.length, taktarten });
      const g = geometrie(b);
      const viertel = taktarten.slice(0, 4).map((_, i) => zeitX(g, i + 1, 48) - zeitX(g, i + 1, 0));
      viertel.forEach((v) => expect(v).toBeCloseTo(viertel[0]));
      notenbild(b).forEach((z) => expect(z.breite).toBeLessThanOrEqual(ZEILENBREITE + 1e-9));
    }
  });
  it('schreibt die Taktart an jeden Wechsel', () => {
    const b = beat([], { takte: 5, taktarten: [[4, 4], [3, 4], [3, 4], [4, 4], [3, 4]] });
    expect(glyphen(b, 'system').filter((g) => g.startsWith('zahl'))).toHaveLength(8);
  });
  it('hängt Wiederholungen hinten an und lässt leere Takte stehen', () => {
    const b = beat([N('kick', '0')], { takte: 2, taktart: [3, 4] }); // Takt 2 ist leer
    const eins = setzeWiederholung(b, 1)!;
    expect([eins.takte, eins.wiederholungen]).toEqual([3, [{ takt: 3, takte: 1 }]]);
    expect(glyphen(eins, 'pause')).toContain('pause192');
    const zwei = setzeWiederholung(b, 2)!;
    expect([zwei.takte, zwei.wiederholungen]).toEqual([4, [{ takt: 3, takte: 2 }]]);
    expect(zwei.noten).toEqual(b.noten);
    expect(hin(zwei)).toEqual(zwei);
    expect(glyphen(zwei, 'wiederholung')).toEqual(['wiederholung2', 'zwei']);
  });
  it('fügt Wiederholungen nach dem gewählten Takt ein und schiebt den Rest weiter', () => {
    const b = beat([N('kick', '0'), N('snare', '0', '1/4', 2), N('hihat', '0', '1/4', 3), N('kick', '0', '1/4', 4)], { takte: 4, taktarten: [[4, 4], [3, 4], [4, 4], [4, 4]], angaben: [{ takt: 2, ende: 3 }, { takt: 3, text: 'Vers' }] });
    const zwei = setzeWiederholung(b, 2, 2)!;
    expect(zwei.wiederholungen).toEqual([{ takt: 3, takte: 2 }]);
    expect(zwei.taktarten).toEqual([[4, 4], [3, 4], [4, 4], [3, 4], [4, 4], [4, 4]]);
    expect(zwei.noten.map((n) => `${n.instrument} ${n.takt}`)).toEqual(['kick 1', 'snare 2', 'hihat 5', 'kick 6']);
    expect(zwei.angaben).toEqual([{ takt: 2, ende: 3 }, { takt: 5, text: 'Vers' }]);
    expect(loescheTakt(zwei, 3)).toEqual(b);
    // Ein Zeichen für zwei Takte bleibt ganz, das neue kommt dahinter. Gespeichert wird in der Reihenfolge der Takte.
    expect(setzeWiederholung(zwei, 1, 3)!.wiederholungen).toEqual([{ takt: 3, takte: 2 }, { takt: 5, takte: 1 }]);
    expect(setzeWiederholung(zwei, 1, 1)!.wiederholungen).toEqual([{ takt: 2, takte: 1 }, { takt: 4, takte: 2 }]);
    expect(setzeWiederholung(b, 2, 1)).toBeNull();
    for (let t = 1; t <= zwei.takte; t++) for (const art of [1, 2] as const) {
      const neu = setzeWiederholung(zwei, art, t);
      if (neu) expect(hin(neu), `${art} nach ${t}`).toEqual(neu);
    }
  });
  it('rückt eine 2-Takt-Wiederholung zusammen, statt sie zu trennen', () => {
    const b = setzeWiederholung(beat([], { takte: 3 }), 2)!;
    expect(hin(b)).toEqual(b);
    expect(anfaenge(b)).toEqual([1]);
    expect(setzeWiederholung(beat([], { takte: 1 }), 2)).toBeNull();
  });
  it('fügt nach dem gewählten Takt einen leeren ein und schiebt den Rest weiter', () => {
    const b = { ...beat([N('kick', '0'), N('snare', '0', '1/4', 2), N('hihat', '0', '1/4', 3)], { takte: 3 }), taktarten: [[4, 4], [3, 4], [4, 4]] as Taktart[] };
    const neu = fuegeTaktEin(b, 2);
    expect(neu.taktarten).toEqual([[4, 4], [3, 4], [3, 4], [4, 4]]);
    expect(neu.noten.map((n) => `${n.instrument} ${n.takt}`)).toEqual(['kick 1', 'snare 2', 'hihat 4']);
    expect(fuegeTaktEin(b, 3).takte).toBe(4);
    expect(fuegeTaktEin(b, 3).noten).toEqual(b.noten);
  });
  it('trennt beim Einfügen keine Wiederholung und bleibt überall gültig', () => {
    let b = beat([N('kick', '0')], { takte: 2 });
    for (const art of [1, 2, 1, 2] as const) b = setzeWiederholung(b, art)!;
    b = setzeTaktart(b, [1], [3, 4]);
    expect(fuegeTaktEin(b, 4).wiederholungen.slice(0, 3)).toEqual([{ takt: 3, takte: 1 }, { takt: 4, takte: 2 }, { takt: 7, takte: 1 }]);
    for (let t = 1; t <= b.takte; t++) expect(hin(fuegeTaktEin(b, t)), `nach ${t}`).toEqual(fuegeTaktEin(b, t));
  });
  it('entfernt den gewählten Takt und rückt den Rest nach', () => {
    const b = beat([N('kick', '0'), N('snare', '0', '1/4', 2), N('hihat', '0', '1/4', 3)], { takte: 3 });
    expect(loescheTakt(b, 2).noten.map((n) => `${n.instrument} ${n.takt}`)).toEqual(['kick 1', 'hihat 2']);
    for (let t = 1; t <= 3; t++) expect(loescheTakt(fuegeTaktEin(b, t), t + 1)).toEqual(b);
  });
  it('entfernt ein Zeichen für zwei Takte als Ganzes und bleibt überall gültig', () => {
    let b = beat([N('kick', '0')], { takte: 2 });
    for (const art of [1, 2, 1, 2] as const) b = setzeWiederholung(b, art)!;
    b = setzeTaktart(b, [1], [3, 4]);
    expect(loescheTakt(b, 5).wiederholungen).toEqual([{ takt: 3, takte: 1 }, { takt: 4, takte: 1 }, { takt: 5, takte: 2 }]);
    for (let t = 1; t <= b.takte; t++) expect(hin(loescheTakt(b, t)), `Takt ${t}`).toEqual(loescheTakt(b, t));
    const wdh = setzeWiederholung(beat([N('kick', '0')]), 1)!;
    expect(loescheTakt(wdh, 1)).toMatchObject({ takte: 1, wiederholungen: [], noten: [] });
  });
  it('Wiederholungen folgen der Taktart ihres Originals und enden mit ihrem Takt', () => {
    const b = setzeWiederholung(beat([N('kick', '0', '1/4')]), 1)!;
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

describe('Pausen', () => {
  const p = (starts: string[], art: Taktart = [4, 4]) => alsText(schreibe(starts.map((x) => ({ start: ausBruch(x) })), art).pausen);
  it('gehen nicht über eine Zählzeit hinaus', () => {
    expect(p(['0'])).toEqual(['1/4:1/4', '1/2:1/4', '3/4:1/4']);
    expect(p(['3/16']).slice(0, 2)).toEqual(['0:1/8', '1/8:1/16']);
    expect(p(['0'], [6, 8])).toEqual(['3/8:3/8']);
  });
  it('füllen Triolen mit Triolenpausen', () => {
    expect(p(['1/12']).slice(0, 2)).toEqual(['0:1/12', '1/4:1/4']);
    expect(p(['1/6']).slice(0, 2)).toEqual(['0:1/6', '1/4:1/4']);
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
    expect(glyphen(beat([N('snare', '1/8')]), 'note')).toContain('fahne1oben');
  });
  it('zeichnet bei punktierter Achtel und 16tel einen kurzen zweiten Balken nach links', () => {
    const [lang, stummel] = balken(beat([N('snare', '0', '3/16'), N('snare', '3/16', '1/16')]));
    expect(stummel.b).toBeLessThan(lang.b / 2);
    expect(stummel.x + stummel.b).toBeCloseTo(lang.x + lang.b);
  });
  it('alle Schläge einer Triole hängen am selben Balken, die Lücke füllt eine Pause', () => {
    const teile = (...starts: string[]) => {
      const el = elemente(beat([...starts.map((s) => N('kick', s, '1/12')), ...['1/4', '1/2', '3/4'].map((s) => N('snare', s))]));
      return [el.filter((e) => e.teil === 'balken').length, el.flatMap((e) => (e.art === 'glyph' && e.teil === 'pause' ? [e.glyph] : [])), el.filter((e) => e.teil === 'triole' && e.art === 'linie').length];
    };
    expect(teile('0', '1/12', '1/6')).toEqual([1, [], 0]);
    expect(teile('0', '1/6')).toEqual([1, ['pause24'], 0]); // Achtel, Pause, Achtel: der Balken reicht über alles
    expect(teile('0', '1/12')).toEqual([1, ['pause24'], 0]); // auch mit Pause am Rand genügt der Balken
    expect(teile('1/12', '1/6')).toEqual([1, ['pause24'], 0]);
    expect(teile('1/12')).toEqual([0, ['pause24'], 4]); // ein einzelner Schlag bleibt eine Viertel und braucht die Klammer
  });
  it('klammert Triolen nur, wenn kein Balken sie zeigt', () => {
    const klammern = (b: Beat) => elemente(b).filter((e) => e.teil === 'triole' && e.art === 'linie').length;
    const achtel = beat([N('snare', '0', '1/12'), N('snare', '1/12', '1/12'), N('snare', '1/6', '1/12')]);
    expect(glyphen(achtel, 'triole')).toHaveLength(1);
    expect(klammern(achtel)).toBe(0);
    expect(klammern(beat([N('snare', '0', '1/12'), N('snare', '1/12', '1/12')]))).toBe(0);
    expect(klammern(beat(['0', '1/6', '1/3'].map((s) => N('snare', s))))).toBe(4); // Vierteltriole
  });
  it('zeigt nur eine Pause, wo Hände und Füsse schweigen', () => {
    // Josuas Beispiel vom 23.12. Die Pause am Ende gehört zur Triole (27.12.).
    const b = beat([N('snare', '1/8', '1/8'), N('tom-hoch', '1/4', '1/12'), N('kick', '3/4', '1/12'), N('snare', '5/6', '1/12')]);
    const x = (t: string) => zeitX(geometrie(b), 1, ausBruch(t));
    const pausenX = elemente(b).flatMap((e) => (e.art === 'glyph' && e.teil === 'pause' ? [[e.glyph, e.x]] : []));
    expect(pausenX).toEqual([['pause24', x('0')], ['pause48', x('1/2')], ['pause24', x('11/12')]]);
    expect(glyphen(b, 'triole')).toHaveLength(1);
  });
  it('schreibt keine Pause, solange die andere Stimme klingt', () => {
    expect(glyphen(beat([N('kick', '0', '1/4'), N('snare', '1/4', '1/4'), N('kick', '1/2', '1/4'), N('snare', '3/4', '1/4')]), 'pause')).toEqual([]);
    // Zwei Schläge einer Triole: genau eine Pause dazwischen.
    expect(glyphen(beat([N('kick', '0', '1/8'), N('snare', '1/6', '1/12'), N('kick', '1/4', '1/4'), N('kick', '1/2', '1/2')]), 'pause')).toEqual(['pause24']);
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
    expect(keyaenderungen(b, neu)).toEqual([{ id: 'snare', name: 'Snare', was: ['linie'], noten: 1, takte: [1], sichtbar: true }]);
    expect(uebernehmeKey(b, neu).key.instrumente.find((i) => i.id === 'snare')!.linie).toBe(2);
  });
  it('nennt auch Änderungen, die in diesem Beat niemand sieht', () => {
    const neu = mit((k) => {
      k.instrumente.find((i) => i.id === 'rimshot')!.kopf = 'raute';
      k.instrumente.find((i) => i.id === 'snare')!.name = 'Kleine Trommel';
      k.instrumente = k.instrumente.filter((i) => i.id !== 'crossstick');
      k.instrumente.push({ id: 'gong', name: 'Gong', linie: 7, kopf: 'kreis', zeichen: null });
    });
    expect(keyaenderungen(b, neu).map((a) => [a.id, a.was, a.sichtbar])).toEqual([
      ['snare', ['name'], false], ['crossstick', ['weg'], false], ['rimshot', ['kopf'], false], ['gong', ['neu'], false]]);
    expect(keyaenderungen(b, key)).toEqual([]);
  });
  it('ersetzt oder löscht ein Instrument, das im Haupt-Key fehlt, ohne dass danach etwas abweicht', () => {
    const fremd = { id: 'pdf-1', name: 'Becken (6)', linie: 6, kopf: 'kreuz', zeichen: null } as const;
    const c: Beat = { ...b, key: { ...key, instrumente: [...key.instrumente, fremd] }, noten: [...b.noten, { ...N('pdf-1', '1/2'), akzent: 'laut' }, N('pdf-1', '0'), N('snare', '1/2')] };
    const snare = key.instrumente.find((i) => i.id === 'snare')!;
    const neu = ersetzeInstrument(c, 'pdf-1', snare);
    expect(neu.noten.map((n) => `${n.instrument} ${alsBruch(n.start)}`).sort()).toEqual(['cowbell 1/4', 'snare 0', 'snare 1/2']);
    expect([verwaist(neu, key), weichtAb(neu, key)]).toEqual([[], false]);
    expect(leseBeat(JSON.parse(schreibeBeat(neu)))).toBeTruthy();
    expect(weichtAb(ersetzeInstrument(c, 'pdf-1', null), key)).toBe(false);
    const gong = { id: 'gong', name: 'Gong', linie: 7, kopf: 'kreis', zeichen: null } as const;
    expect(ersetzeInstrument(c, 'pdf-1', gong).key.instrumente.at(-1)).toEqual(gong);
  });
  it('fasst Takte zu Bereichen zusammen und zählt Wiederholungen mit', () => {
    const c = beat([], { takte: 8, angaben: [{ takt: 1, anfang: true, ende: 7 }] });
    expect(taktbereiche(c, [5, 2, 3, 3, 4, 8]).map((x) => [x.takt, x.text])).toEqual([[2, '8–11'], [8, '14']]);
  });
  it('behält Instrumente, die im Haupt-Key fehlen', () => {
    const neu = mit((k) => (k.instrumente = k.instrumente.filter((i) => i.id !== 'cowbell')));
    const danach = uebernehmeKey(b, neu);
    expect(verwaist(b, neu).map((i) => i.id)).toEqual(['cowbell']);
    expect(danach.noten).toHaveLength(2);
    expect(weichtAb(danach, neu)).toBe(false);
    expect(leseBeat(JSON.parse(schreibeBeat(danach)))).toBeTruthy();
  });
  it('liest alte Keys mit Stimmen und vergisst diese', () => {
    const alt = { ...key, instrumente: key.instrumente.map((i) => ({ ...i, stimme: i.id === 'kick' ? 'unten' : 'oben' })) };
    expect(leseKey(alt)).toEqual(key);
    expect(schreibeBeat(beat([]))).not.toContain('stimme');
  });
});

describe('Angaben zu Takten', () => {
  const lang = (angaben: Beat['angaben'], takte = 8) => beat([N('hihat', '0'), N('kick', '0', '1/4', 2)], { takte, angaben });
  const texte = (b: Beat, optionen = {}) => notenbild(b, optionen).flatMap((z) => z.elemente).filter((e): e is Element & { art: 'text' } => e.art === 'text');

  it('überleben Schreiben und Lesen, samt Song und Zählzahlen', () => {
    const b: Beat = {
      ...schalteZahlen(lang([{ takt: 1, text: 'Vers "1"', anfang: true, ziel: 'segno' }, { takt: 2, ende: 3, klammer: [1, 2], sprung: 'ds-coda' }]), [N('hihat', '0')]),
      song: { interpret: 'X', tempo: 104, drummer: '', transcriber: 'Y' },
    };
    expect(leseBeat(JSON.parse(schreibeBeat(b)))).toEqual(b);
    const roh = JSON.parse(schreibeBeat(b));
    expect(() => leseBeat({ ...roh, song: { ...roh.song, interpret: ' ' } })).toThrow(/Interpret/);
    expect(() => leseBeat({ ...roh, song: { ...roh.song, tempo: 0 } })).toThrow(/tempo/);
    expect(() => leseBeat({ ...roh, angaben: [{ takt: 1 }, { takt: 1 }] })).toThrow(/doppelt/);
    expect(() => leseBeat({ ...roh, angaben: [{ takt: 1, sprung: 'x' }] })).toThrow(/sprung/);
  });
  it('lassen sich setzen und spurlos entfernen', () => {
    const b = setzeAngabe(lang([]), 3, { text: 'Chorus', ende: 2 });
    expect(b.angaben).toEqual([{ takt: 3, text: 'Chorus', ende: 2 }]);
    expect(setzeAngabe(setzeAngabe(b, 3, { text: '' }), 3, { ende: undefined }).angaben).toEqual([]);
  });
  it('wandern mit, wenn Takte dazukommen oder wegfallen', () => {
    const b = lang([{ takt: 2, text: 'A' }, { takt: 5, text: 'B' }]);
    expect(fuegeTaktEin(b, 2).angaben.map((a) => a.takt)).toEqual([2, 6]);
    expect(loescheTakt(b, 2).angaben).toEqual([{ takt: 4, text: 'B' }]);
    expect(setzeTakte(b, 4).angaben).toHaveLength(1);
  });
  it('auch die Coda unterbricht die vier Takte pro Zeile nicht', () => {
    expect(anfaenge(lang([{ takt: 7, ziel: 'coda' }]))).toEqual([1, 5]);
  });
  it('meldet, was für den Ablauf fehlt', () => {
    expect(fehlendeZeichen(lang([{ takt: 5, sprung: 'ds-coda' }]))).toEqual(['Segno davor', 'To Coda davor', 'Coda danach']);
    expect(fehlendeZeichen(lang([{ takt: 1, ziel: 'segno' }, { takt: 3, sprung: 'zu-coda' }, { takt: 5, sprung: 'ds-coda' }, { takt: 6, ziel: 'coda' }]))).toEqual([]);
    expect(fehlendeZeichen(lang([{ takt: 2, anfang: true }]))).toEqual(['Ende der Wiederholung']);
    expect(fehlendeZeichen(lang([{ takt: 2, sprung: 'fine' }, { takt: 8, sprung: 'dc-fine' }]))).toEqual([]);
  });
  it('machen nur ihre eigene Zeile höher, und der Zeilenabstand der anderen bleibt', () => {
    const ohne = notenbild(lang([]));
    const mit = notenbild(lang([{ takt: 1, text: 'Vers', ziel: 'segno' }]));
    expect(mit[1].oben).toBe(ohne[1].oben);
    expect(mit[0].oben).toBeLessThan(ohne[0].oben);
    expect(ohne[0].oben - mit[0].oben).toBeLessThan(4);
  });
  it('Notizen einer Zeile stehen auf gleicher Höhe, auch neben einer Anzahl und über hohen Noten', () => {
    const b = lang([{ takt: 1, text: 'Intro' }, { takt: 2, text: 'Vers', ende: 8 }, { takt: 3, text: 'Pre-Chorus', ziel: 'segno' }]);
    for (const optionen of [{ taktzahlen: true }, { fest: true, proZeile: 3 }]) {
      const alle = texte(b, optionen);
      const y = (text: string) => alle.find((t) => t.text === text)!.y;
      expect(y('Vers')).toBe(y('Intro'));
      expect(y('Pre-Chorus')).toBe(y('Intro'));
      expect(y('8×')).toBeGreaterThanOrEqual(y('Vers'));
    }
  });
  it('lange Notizen über kurzen Takten überdecken sich nicht', () => {
    const b = beat([], { takte: 8, taktart: [2, 4], angaben: [{ takt: 1, text: 'Ein langer Text über dem Takt' }, { takt: 2, text: 'Vers' }] });
    const [a, c] = texte(b);
    expect(c.y).toBeLessThan(a.y - a.groesse * 0.7);
  });
  it('Zählzahlen stehen nur über Schlägen, die Notiz weicht ihnen nach oben aus', () => {
    const noten = [N('hihat', '0'), N('snare', '3/16'), N('kick', '1/2')];
    const b = beat(noten, { angaben: [{ takt: 1, text: 'Vers' }] });
    const mit = schalteZahlen(b, noten.slice(0, 2));
    expect(texte(mit).filter((t) => t.teil === 'zahl').map((t) => t.text)).toEqual(['1', 'a']);
    const y = (c: Beat, text: string) => texte(c).find((t) => t.text === text)!.y;
    expect(y(mit, 'Vers')).toBeLessThan(y(mit, '1'));
    expect(y(mit, 'Vers')).toBeLessThan(y(b, 'Vers'));
    expect(mitZahl(mit, noten.slice(0, 2))).toBe(true);
    expect(mitZahl(mit, noten)).toBe(false);
    expect(schalteZahlen(mit, noten.slice(0, 2))).toEqual(b);
  });
  it('im Editor stehen alle Zählzahlen auf gleicher Höhe über den Noten', () => {
    const b = schalteZahlen(beat([N('hihat', '1/16')]), [N('hihat', '1/16')]);
    const zahlen = texte(b, { fest: true, schritt: 48 });
    expect(zahlen.map((t) => t.text).sort()).toEqual(['1', '2', '3', '4', 'e']);
    expect(new Set(zahlen.map((t) => t.y)).size).toBe(1);
    expect(zahlen.filter((t) => !t.blass).map((t) => t.text)).toEqual(['e']);
  });
  it('gleiche Nachbartakte teilen sich eine Klammer', () => {
    const b = lang([{ takt: 1, klammer: [1] }, { takt: 2, klammer: [1], ende: 2 }, { takt: 3, klammer: [2] }]);
    expect(texte(b).map((t) => t.text)).toEqual(['1.', '2.']);
  });
});

it('die 3 einer Triole steht in der Mitte ihres Balkens', () => {
  for (const instrument of ['hihat', 'kick']) {
    const el = elemente(beat(['0', '1/12', '1/6'].map((s) => N(instrument, s))));
    const b = el.find((e) => e.teil === 'balken') as Element & { art: 'flaeche' };
    const drei = el.find((e) => e.teil === 'triole') as Element & { art: 'glyph' };
    expect(drei.x + 0.63).toBeCloseTo(b.x + b.b / 2, 5);
  }
});

describe('Flam', () => {
  const wechsleFlam = (x: Beat, noten: Note[]) => wechsleZusatz(x, noten, 'flam');
  const b = beat([N('hihat', '0', '1/8'), N('snare', '0', '1/8'), N('snare', '1/16', '1/16'), N('kick', '1/2')]);
  const kleine = (x: Beat) => elemente(x).filter((e) => e.art === 'glyph' && e.skala);
  it('schaltet ein und wieder aus, bei gemischter Auswahl zuerst alle ein', () => {
    const eins = wechsleFlam(b, [b.noten[1]]);
    expect(eins.noten.map((n) => !!n.flam)).toEqual([false, true, false, false]);
    const alle = wechsleFlam(eins, b.noten);
    expect(alle.noten.every((n) => n.flam)).toBe(true);
    expect(wechsleFlam(alle, b.noten)).toEqual(b);
  });
  it('überlebt Schreiben, Lesen, Kopieren und den Wechsel des Instruments', () => {
    const f = wechsleFlam(b, [b.noten[1]]);
    expect(leseBeat(JSON.parse(schreibeBeat(f)))).toEqual(f);
    expect(kopiere(f, [f.noten[1]])[0].flam).toBe(true);
    const neu = fuegeEin(beat([]), kopiere(f, [f.noten[1]]), 1, 48);
    expect(typeof neu !== 'string' && neu.noten[0].flam).toBe(true);
    expect(wechsleNote(f, f.noten[1]).noten.filter((n) => n.start === 0).some((n) => n.flam)).toBe(true);
  });
  it('steht links von der Note, auf ihrer Linie, und verschiebt nichts anderes', () => {
    const f = wechsleFlam(b, [b.noten[1], b.noten[3]]);
    const [vorschlag] = kleine(f);
    const kopf = elemente(f).find((e) => e.art === 'glyph' && !e.skala && e.note?.instrument === 'snare' && e.note.start === 0)!;
    expect('y' in vorschlag && 'y' in kopf && vorschlag.y === kopf.y && vorschlag.x < kopf.x - 0.7).toBe(true);
    expect(kleine(f)).toHaveLength(4); // je ein Kopf und ein Fähnchen
    expect(geometrie(f)).toEqual(geometrie(b));
  });
  it('bekommt nach einem Wiederholungszeichen eigenen Platz', () => {
    const f = { ...wechsleFlam(b, [b.noten[1]]), angaben: [{ takt: 1, anfang: true as const }] };
    const x = Math.min(...kleine(f).map((e) => ('x' in e ? e.x : 0)));
    expect(x).toBeGreaterThan(geometrie(f).takte[0].links + 1.06);
  });
});

describe('Choke', () => {
  const b = beat([N('crash', '0', '1/8'), N('snare', '0', '1/8'), N('crash', '3/8', '1/8'), N('crash', '3/4')]);
  const crashs = (x: Beat) => x.noten.filter((n) => n.instrument === 'crash');
  const an = wechsleZusatz(b, crashs(b), 'choke');
  const striche = (x: Beat) => elemente(x).filter((e): e is Element & { art: 'strich' } => e.art === 'strich');
  it('schaltet ein und aus, überlebt Schreiben, Lesen und Kopieren, und verträgt sich mit dem Flam', () => {
    expect(an.noten.filter((n) => n.choke)).toHaveLength(3);
    expect(wechsleZusatz(an, crashs(an), 'choke')).toEqual(b);
    expect(leseBeat(JSON.parse(schreibeBeat(an)))).toEqual(an);
    expect(schreibeBeat(b)).not.toContain('choke');
    const neu = fuegeEin(beat([]), kopiere(an, [crashs(an)[0]]), 1, 48);
    expect(typeof neu !== 'string' && neu.noten[0].choke).toBe(true);
    expect(crashs(wechsleZusatz(an, crashs(an), 'flam')).every((n) => n.choke && n.flam)).toBe(true);
  });
  it('steht rechts über dem Kopf, auch neben einem Fähnchen, und verschiebt nichts', () => {
    expect(striche(b)).toHaveLength(0);
    expect(striche(an)).toHaveLength(3);
    const geo = geometrie(an);
    const kopf = elemente(an).find((e) => e.art === 'glyph' && e.note?.instrument === 'crash') as Element & { art: 'glyph' };
    for (const e of striche(an)) {
      const s = e.note!.start;
      const fahne = elemente(an).some((f) => f.art === 'glyph' && f.glyph.startsWith('fahne') && f.note?.start === s);
      expect(e.x - halsX(geo, 1, s)).toBeGreaterThan(fahne ? 1 : 0.2);
      expect(e.y).toBeLessThan(kopf.y - 0.5);
    }
    expect(elemente(an).filter((e) => e.art !== 'strich').map((e) => ({ ...e, note: undefined }))).toEqual(elemente(b).map((e) => ({ ...e, note: undefined })));
  });
  it('die Taste ist C, ⌘C kopiert weiterhin', () => {
    const druck = (metaKey: boolean) => aktionVon({ key: 'c', metaKey, ctrlKey: false, shiftKey: false, altKey: false }, STANDARDTASTEN);
    expect([druck(false), druck(true)]).toEqual(['choke', 'kopieren']);
  });
});

describe('Tastenkürzel', () => {
  const druck = (key: string, m: Partial<Record<'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey', boolean>> = {}) => ({ key, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, ...m });
  it('erkennt die Standardkürzel, ⌘ und Ctrl gleich', () => {
    expect(aktionVon(druck('f'), STANDARDTASTEN)).toBe('flam');
    expect(aktionVon(druck('f', { metaKey: true }), STANDARDTASTEN)).toBeUndefined();
    expect(aktionVon(druck('z', { ctrlKey: true }), STANDARDTASTEN)).toBe('rueckgaengig');
    expect(aktionVon(druck('Z', { metaKey: true, shiftKey: true }), STANDARDTASTEN)).toBe('wiederherstellen');
    expect(aktionVon(druck('Delete'), STANDARDTASTEN)).toBe('loeschen');
    expect(kuerzelVon(druck('Meta', { metaKey: true }))).toBeNull();
    expect(kuerzelVon(druck('?', { shiftKey: true }))).toBe('?');
    expect(anzeige('befehl+shift+z')).toBe('⇧⌘Z');
  });
  it('lehnt doppelte und vom Browser belegte ab', () => {
    expect(einwand('befehl+c', 'flam', STANDARDTASTEN)).toMatch(/Auswahl kopieren/);
    expect(einwand('befehl+w', 'flam', STANDARDTASTEN)).toMatch(/Browser/);
    expect(einwand('enter', 'flam', STANDARDTASTEN)).toMatch(/Browser/);
    expect(einwand('g', 'flam', STANDARDTASTEN)).toBe('');
    expect(Object.entries(STANDARDTASTEN).filter(([a, k]) => einwand(k, a as 'flam', STANDARDTASTEN))).toEqual([]);
  });
  it('liest Gemerktes und verwirft Kaputtes', () => {
    expect(leseTasten({ flam: 'g' })).toEqual({ ...STANDARDTASTEN, flam: 'g' });
    expect(leseTasten({ flam: 'befehl+c' })).toEqual(STANDARDTASTEN);
    expect(leseTasten(null)).toEqual(STANDARDTASTEN);
  });
});

describe('Zeichen für zwei Takte', () => {
  // 1 und 2 das Original, 3+4 und 5+6 wiederholen es.
  const b = beat([N('kick', '0', '1/4', 1), N('snare', '1/4', '1/4', 2)], { takte: 12, wiederholungen: [{ takt: 3, takte: 2 }, { takt: 5, takte: 2 }] });
  const breit = (t: number) => { const { links, rechts } = geometrie(b).takte[t - 1]; return rechts - links; };
  it('ist überall so breit wie ein Takt', () => {
    expect(anfaenge(b)).toEqual([1, 7, 11]);
    expect([...zeilen(b).eng]).toEqual([3, 4, 5, 6]);
    for (const t of [3, 5]) expect(breit(t) + breit(t + 1)).toBeCloseTo(breit(1), 9);
    for (const t of [2, 7, 8, 9, 10, 11, 12]) expect(breit(t)).toBeCloseTo(breit(1), 9);
  });
  it('steht auf dem Strich zwischen den beiden Takten', () => {
    const [zeichen] = notenbild(b)[0].elemente.filter((e): e is Element & { art: 'glyph' } => e.art === 'glyph' && e.glyph === 'wiederholung2');
    const mitte = geometrie(b).takte[2].rechts;
    expect(zeichen.x).toBeLessThan(mitte);
    expect(2 * mitte - zeichen.x).toBeGreaterThan(mitte);
    expect(glyphen(b, 'wiederholung').filter((g) => g === 'wiederholung2')).toHaveLength(2);
  });
});

describe('Takte pro Zeile', () => {
  const lang = (...taktarten: Taktart[]) => beat([], { takte: taktarten.length, taktarten });
  const mal = (n: number, art: Taktart) => Array<Taktart>(n).fill(art);
  const breiten = (b: Beat, proZeile = 4) => { const g = geometrie(b, proZeile); return anfaenge(b, proZeile).map((_, i, a) => g.takte[(a[i + 1] ?? b.takte + 1) - 2].rechts); };
  it('richten sich nach der Länge der Takte', () => {
    const erste = (art: Taktart, proZeile = 4) => anfaenge(lang(...mal(17, art)), proZeile)[1] - 1;
    expect(([[2, 4], [3, 8], [3, 4], [4, 4], [5, 4], [6, 8], [7, 8], [9, 8], [6, 4], [7, 4], [12, 8], [16, 8]] as Taktart[]).map((a) => erste(a)))
      .toEqual([8, 8, 4, 4, 4, 4, 4, 4, 2, 2, 2, 2]);
    expect(([[2, 4], [4, 4], [12, 8], [16, 8]] as Taktart[]).map((a) => erste(a, 3))).toEqual([6, 3, 2, 1]);
  });
  it('bleiben bei einzelnen 2/4-Takten vier', () => {
    expect(anfaenge(lang([4, 4], [4, 4], [4, 4], [2, 4], [4, 4], [2, 4], [4, 4], [4, 4], [4, 4]))).toEqual([1, 5, 9]);
  });
  it('füllen immer die ganze Breite, nur die letzte Zeile darf kürzer sein', () => {
    const voll = MASS.kopf + 4 * MASS.takt;
    const gemischt = breiten(lang([4, 4], [4, 4], [4, 4], [2, 4], [4, 4], [2, 4], [4, 4], [4, 4], [16, 8], [4, 4], [16, 8], [4, 4]));
    for (const x of gemischt.slice(0, -1)) expect(x).toBeCloseTo(voll, 9);
    expect(gemischt.at(-1)).toBeLessThan(voll);
    expect(breiten(lang([4, 4], [2, 4], [2, 4], [4, 4]))[0]).toBeCloseTo(voll, 9);
  });
  it('stehen in einer angefangenen letzten Zeile unter den Takten darüber', () => {
    for (const [art, n] of [[[4, 4], 5], [[12, 8], 3], [[2, 4], 11], [[3, 4], 6]] as [Taktart, number][]) {
      const b = lang(...mal(n, art)), g = geometrie(b), zweite = anfaenge(b)[1];
      for (let t = zweite; t <= n; t++) expect(g.takte[t - 1].rechts).toBeCloseTo(g.takte[t - zweite].rechts, 9);
    }
    const ende = geometrie(lang(...mal(4, [4, 4]), [2, 4])).takte;
    expect(ende[4].rechts - ende[4].links).toBeLessThan((ende[0].rechts - ende[0].links) * 0.6);
  });
});

describe('Ausrichtung an den Hälsen', () => {
  const haelse = (b: Beat) => elemente(b).filter((e): e is Element & { art: 'linie' } => e.art === 'linie' && e.teil === 'note' && e.x1 === e.x2);
  const zahlen = (b: Beat, optionen = {}) => notenbild(b, optionen).flatMap((z) => z.elemente).filter((e): e is Element & { art: 'text' } => e.art === 'text' && e.teil === 'zahl');
  it('jede Zählzahl steht genau über dem Hals ihrer Note', () => {
    const noten = [N('hihat', '0'), N('kick', '0'), N('kick', '1/4'), N('snare', '1/2'), N('kick', '7/8', '1/8')];
    const b = schalteZahlen(beat(noten), noten);
    for (const z of zahlen(b)) {
      const hier = haelse(b).filter((h) => h.note!.start === z.ort!.start).map((h) => h.x1);
      expect(hier.some((x) => Math.abs(x - z.x) < 1e-9), z.text).toBe(true);
    }
    expect(zahlen(b)[0].x).toBeCloseTo(halsX(geometrie(b), 1, 0), 9);
  });
  it('bei 32steln stossen die Zahlen nie zusammen', () => {
    const noten = Array.from({ length: 32 }, (_, i) => N(i % 2 ? 'kick' : 'hihat', `${i}/32`, '1/32'));
    const x = zahlen(schalteZahlen(beat(noten), noten)).map((z) => z.x);
    expect(x).toHaveLength(32);
    for (let i = 1; i < x.length; i++) expect(x[i] - x[i - 1]).toBeGreaterThan(1.1);
  });
  it('die 3 mit Klammer steht über dem mittleren Hals', () => {
    const b = beat(['0', '1/6', '1/3'].map((s) => N('kick', s, '1/6')));
    const drei = elemente(b).find((e) => e.teil === 'triole' && e.art === 'glyph') as Element & { art: 'glyph' };
    expect(elemente(b).filter((e) => e.teil === 'triole')).toHaveLength(5);
    expect(drei.x + 0.63).toBeCloseTo(haelse(b)[1].x1, 9);
  });
});

it('alle Hälse zeigen nach oben, was zusammen klingt, teilt sich einen', () => {
  const b = beat([...Array.from({ length: 8 }, (_, i) => N('hihat', `${i}/8`)), N('kick', '0'), N('kick', '3/8'), N('snare', '1/4'), N('hihat-pedal', '3/4'), { ...N('kick', '1/2'), flam: true }], { takte: 2 });
  const haelse = elemente(b).filter((e): e is Element & { art: 'linie' } => e.art === 'linie' && e.teil === 'note' && e.x1 === e.x2);
  expect(haelse).toHaveLength(9); // acht Schläge und der Vorschlag
  for (const h of haelse) expect(h.y2).toBeLessThan(h.y1);
  expect(balken(b)).toHaveLength(4);
  for (const f of balken(b)) expect(f.y).toBeLessThan(-2.5);
  expect(elemente(b).some((e) => e.art === 'glyph' && /^fahne\dunten$/.test(e.glyph))).toBe(false);
});

describe('Taktnummern', () => {
  const nr = (takte: number, angaben: Beat['angaben']) => taktnummern(beat([], { takte, angaben })).join(' ');
  it('zählen Wiederholungen mit (Josuas Beispiel vom 27.12.)', () => {
    expect(nr(4, [])).toBe('1 2 3 4');
    expect(nr(4, [{ takt: 1, anfang: true, ende: 2 }, { takt: 2, anfang: true, ende: 8 }])).toBe('1 3 11 12');
    expect(nr(5, [{ takt: 2, anfang: true }, { takt: 3, ende: 3 }])).toBe('1 2 3 8 9');
    expect(nr(3, [{ takt: 2, ende: 2 }])).toBe('1 2 5'); // ohne Anfangszeichen ab Beginn
  });
  it('zählen Klammern nur in ihrem Durchgang', () => {
    // 1 2 | 1 3 | 4
    expect(nr(4, [{ takt: 1, anfang: true }, { takt: 2, klammer: [1], ende: 2 }, { takt: 3, klammer: [2] }])).toBe('1 2 4 5');
    // 1 2 | 1 2 | 1 3 | 4
    expect(nr(4, [{ takt: 1, anfang: true }, { takt: 2, klammer: [1, 2], ende: 3 }, { takt: 3, klammer: [3] }])).toBe('1 2 6 7');
    // drei Schlüsse, überall steht nur 2×: 1 2 | 1 3 | 1 4 | 5
    expect(nr(5, [{ takt: 1, anfang: true }, { takt: 2, klammer: [1], ende: 2 }, { takt: 3, klammer: [2], ende: 2 }, { takt: 4, klammer: [3] }])).toBe('1 2 4 6 7');
    // zwei solche Abschnitte hintereinander
    expect(nr(6, [{ takt: 1, anfang: true }, { takt: 2, klammer: [1], ende: 2 }, { takt: 3, klammer: [2] }, { takt: 4, anfang: true }, { takt: 5, klammer: [1], ende: 2 }, { takt: 6, klammer: [2] }])).toBe('1 2 4 5 6 8');
  });
  it('zählen den Weg vom Segno zur Coda', () => {
    // 1 2 3 4 5 | 2 3 | Coda
    expect(nr(7, [{ takt: 2, ziel: 'segno' }, { takt: 3, sprung: 'zu-coda' }, { takt: 5, sprung: 'ds-coda' }, { takt: 6, ziel: 'coda' }])).toBe('1 2 3 4 5 8 9');
    expect(nr(3, [{ takt: 2, sprung: 'dc-fine' }])).toBe('1 2 3');
  });
  it('enden bei jeder Mischung von Zeichen, auch bei unsinniger', () => {
    let z = 7;
    const zufall = (n: number) => (z = (z * 48271) % 2147483647) % n;
    for (let i = 0; i < 400; i++) {
      const angaben = Array.from({ length: 8 }, (_, t) => ({
        takt: t + 1, ...(zufall(3) ? {} : { anfang: true as const }), ...(zufall(3) ? {} : { ende: 2 + zufall(4) }), ...(zufall(3) ? {} : { klammer: [1 + zufall(3)] }),
        ...(zufall(5) ? {} : { ziel: 'segno' as const }), ...(zufall(5) ? {} : { sprung: (['ds', 'dc', 'ds-coda', 'zu-coda'] as const)[zufall(4)] }),
      }));
      // Ohne Vergleich mit dem Takt davor: Steht Klammer 2 vor Klammer 1, kommt der spätere Takt wirklich früher dran.
      for (const x of taktnummern(beat([], { takte: 8, angaben }))) expect(x, JSON.stringify(angaben)).toBeGreaterThan(0);
    }
  });
  it('stehen auch im Export', () => {
    const b = beat([], { takte: 6, angaben: [{ takt: 1, anfang: true, ende: 2 }] });
    const texte = notenbild(b, { taktzahlen: true }).flatMap((x) => x.elemente).flatMap((e) => (e.art === 'text' && e.x === 0 ? [e.text] : []));
    expect(texte).toEqual(['1', '6']);
  });
});

describe('alle Notenkombinationen', () => {
  const teilmengen = (orte: number[]) => Array.from({ length: 2 ** orte.length }, (_, i) => orte.filter((_, k) => i & (1 << k)));
  const mal = (a: number[][], b: number[][], ab: number) => a.flatMap((x) => b.map((y) => [...x, ...y.map((t) => t + ab)]));
  // Eine Achtel ist gerade (bis 32tel) oder eine 16tel-Triole.
  const achtel = [...teilmengen([0, 6, 12, 18]), ...teilmengen([0, 8, 16])];
  const sechzehntel = teilmengen([0, 12, 24, 36]);
  const achteltriole = teilmengen([0, 16, 32]);
  const viertel = [...sechzehntel, ...achteltriole];
  const arten: [string, Taktart, number[][]][] = [
    ['eine Viertel mit 32teln, Triolen und Mischungen', [4, 4], [...mal(achtel, achtel, 24), ...achteltriole]],
    ['zwei Viertel mit 16teln und Triolen', [4, 4], mal(viertel, viertel, 48)],
    ['Viertel- und Halbetriolen', [4, 4], [...teilmengen([0, 32, 64]), ...teilmengen([0, 64, 128])]],
    ['ein ganzer Takt in Achteln', [4, 4], teilmengen([0, 24, 48, 72, 96, 120, 144, 168])],
    ['eine Zählzeit im 6/8 mit 16teln', [6, 8], teilmengen([0, 12, 24, 36, 48, 60])],
    ['eine Zählzeit im 6/8 mit 16tel-Triolen', [6, 8], mal(mal(teilmengen([0, 8, 16]), [[], [0], [0, 12]], 24), teilmengen([0, 8, 16]), 48)],
  ];
  const instrumente = ['snare', 'kick', 'hihat'];
  const faelle = arten.flatMap(([art, taktart, muster]) => [...new Map(muster.filter((m) => m.length).map((m) => [m.join(' '), m])).values()].map((starts) => {
    const b = beat(starts.map((start, i): Note => ({ instrument: instrumente[i % 3], takt: 1, start })), { taktart });
    return { name: `${art}: ${starts.join(' ')}`, starts, b, taktart, schrift: schreibe(starts.map((start) => ({ start })), taktart), el: elemente(b), geo: geometrie(b) };
  }));
  const flaechen = (el: Element[]) => el.filter((e): e is Element & { art: 'flaeche' } => e.teil === 'balken');
  const voll = ([z, n]: Taktart) => (z * 192) / n;

  it('sind fast 1500', () => expect(faelle.length).toBe(1486));

  it('Fähnchen und Balken passen zur Länge, Balken bleiben in der Zählzeit', () => {
    for (const { name, taktart, schrift, el, geo } of faelle) {
      const zz = taktart[1] === 8 ? 72 : 48;
      for (const { start, dauer } of schrift.schlaege) {
        const x = halsX(geo, 1, start);
        const wert = dauer % 3 ? dauer * 1.5 : [9, 18, 36, 72, 144].includes(dauer) ? (dauer * 2) / 3 : dauer;
        const soll = ({ 24: 1, 12: 2, 6: 3 } as Record<number, number>)[wert] ?? 0;
        const amBalken = flaechen(el).filter((e) => x > e.x - 0.01 && x < e.x + e.b + 0.01).length;
        const fahne = el.flatMap((e) => (e.art === 'glyph' && !e.skala && e.note?.start === start && e.glyph.startsWith('fahne') ? [Number(e.glyph[5])] : []));
        expect(amBalken || fahne[0] || 0, `${name}: Wert bei ${start}`).toBe(soll);
        expect(amBalken && fahne.length, `${name}: Balken und Fähnchen bei ${start}`).toBeFalsy();
      }
      for (const e of flaechen(el)) {
        const drin = schrift.schlaege.filter((s) => { const x = halsX(geo, 1, s.start); return x > e.x - 0.01 && x < e.x + e.b + 0.01; });
        expect(new Set(drin.map((s) => Math.floor(s.start / zz))).size, `${name}: Balken über die Zählzeit`).toBe(1);
      }
    }
  });

  it('Pausen stehen, wo die Regeln sie wollen', () => {
    for (const { name, schrift, el, geo } of faelle) {
      const gezeichnet = el.flatMap((e) => (e.art === 'glyph' && e.teil === 'pause' && e.glyph !== 'punkt' ? [e.x] : []));
      expect(gezeichnet.length, name).toBe(schrift.pausen.length);
      schrift.pausen.forEach((p, i) => expect(gezeichnet[i], `${name}: Pause ${p.start}`).toBeCloseTo(zeitX(geo, 1, p.start), 9));
    }
  });

  it('zeichnen jeden Schlag einmal, mit Kopf und Hals', () => {
    for (const { name, starts, el } of faelle) for (const s of starts) {
      const hier = el.filter((e) => e.note?.start === s);
      expect(hier.filter((e) => e.art === 'glyph' && /^(normal|kreuz)/.test(e.glyph)), `${name}: Kopf ${s}`).toHaveLength(1);
      expect(hier.filter((e) => e.art === 'linie' && e.x1 === e.x2), `${name}: Hals ${s}`).toHaveLength(1);
    }
  });

  it('überlappen nie, und nichts klingt oder schweigt doppelt', () => {
    for (const { name, schrift, taktart } of faelle) {
      const alle = [...schrift.schlaege, ...schrift.pausen].sort((a, b) => a.start - b.start);
      alle.forEach((e, i) => {
        expect(e.dauer, `${name}: Dauer bei ${e.start}`).toBeGreaterThan(0);
        expect(e.start + e.dauer, `${name}: Ende von ${e.start}`).toBeLessThanOrEqual(alle[i + 1]?.start ?? voll(taktart));
      });
      expect(alle.reduce((s, e) => s + e.dauer, 0), `${name}: füllt den Takt`).toBe(voll(taktart));
    }
  });

  it('jede Triole hat genau eine 3 über der Mitte, eine Klammer nur ohne gemeinsamen Balken', () => {
    for (const { name, starts, schrift, el, geo } of faelle) {
      const dreien = el.filter((e): e is Element & { art: 'glyph' } => e.teil === 'triole' && e.art === 'glyph');
      expect(dreien, name).toHaveLength(schrift.triolen.length);
      let klammern = 0;
      schrift.triolen.forEach((f, i) => {
        const drin = starts.filter((s) => s >= f.start && s < f.ende);
        if (drin.length === 1 || f.einheit > 16) { klammern++; return; }
        const mitte = (halsX(geo, 1, drin[0]) + halsX(geo, 1, drin.at(-1)!)) / 2;
        expect(dreien[i].x + 0.63, `${name}: Mitte`).toBeCloseTo(mitte, 9);
      });
      const striche = el.filter((e): e is Element & { art: 'linie' } => e.teil === 'triole' && e.art === 'linie');
      expect(striche, `${name}: Klammern`).toHaveLength(klammern * 4);
      for (const l of striche.filter((e) => e.y1 === e.y2)) expect(l.x2 - l.x1, `${name}: Klammerstück`).toBeGreaterThan(0.5);
      dreien.slice(1).forEach((d, i) => expect(d.x - dreien[i].x, `${name}: Ziffern`).toBeGreaterThan(1.3));
    }
  });

  it('zweite Balken laufen nie über den Rand einer Triole', () => {
    for (const { name, schrift, el, geo } of faelle) {
      const oben = Math.min(...flaechen(el).map((e) => e.y));
      for (const e of flaechen(el).filter((x) => x.y > oben + 0.01)) for (const f of schrift.triolen) {
        const drin = schrift.schlaege.filter((s) => s.start >= f.start && s.start < f.ende).map((s) => halsX(geo, 1, s.start));
        const draussen = schrift.schlaege.filter((s) => s.start < f.start || s.start >= f.ende).map((s) => halsX(geo, 1, s.start));
        const deckt = (xs: number[]) => xs.some((x) => x > e.x - 0.01 && x < e.x + e.b + 0.01);
        expect(deckt(drin) && deckt(draussen), name).toBe(false);
      }
    }
  });
});

describe('Lauter und leiser', () => {
  const achtel = (takte: number) => Array.from({ length: takte * 8 }, (_, i) => N('snare', `${i % 8}/8`, '1/8', 1 + Math.floor(i / 8)));
  const b = beat(achtel(6), { takte: 6 });
  const bei = (x: Beat, takt: number, start: number) => x.noten.find((n) => n.takt === takt && n.start === start)!;
  const mit = (x: Beat, art: 'lauter' | 'leiser', t1: number, s1: number, t2: number, s2: number) => schalteGabel(x, [bei(x, t2, s2), bei(x, t1, s1)], art)!;
  const kurz = (x: Beat) => x.gabeln.map((g) => `${g.art} ${g.von.takt}:${g.von.start}-${g.bis.takt}:${g.bis.start}`);
  const linien = (x: Beat) => notenbild(x).map((z) => z.elemente.filter((e): e is Element & { art: 'linie' } => e.teil === 'gabel' && e.art === 'linie'));

  it('ein- und ausschalten, wechseln, Überschneidungen ersetzen', () => {
    const eins = mit(b, 'lauter', 1, 0, 1, 96);
    expect(kurz(eins)).toEqual(['lauter 1:0-1:96']);
    expect(kurz(mit(eins, 'lauter', 1, 0, 1, 96))).toEqual([]);
    expect(kurz(mit(eins, 'leiser', 1, 0, 1, 96))).toEqual(['leiser 1:0-1:96']);
    expect(kurz(mit(eins, 'leiser', 1, 96, 1, 168))).toEqual(['lauter 1:0-1:96', 'leiser 1:96-1:168']);
    expect(kurz(mit(eins, 'leiser', 1, 72, 1, 168))).toEqual(['leiser 1:72-1:168']);
    expect(schalteGabel(b, [bei(b, 1, 0)], 'lauter')).toBeNull();
    expect(kurz(loescheGabel(eins, eins.gabeln[0]))).toEqual([]);
  });
  it('überlebt Schreiben und Lesen, Falsches wird gemeldet', () => {
    const g = mit(b, 'leiser', 1, 24, 2, 72);
    expect(leseBeat(JSON.parse(schreibeBeat(g)))).toEqual(g);
    expect(schreibeBeat(b)).not.toContain('gabeln');
    const roh = JSON.parse(schreibeBeat(g));
    expect(() => leseBeat({ ...roh, gabeln: [{ ...roh.gabeln[0], bis: { takt: 1, start: '0' } }] })).toThrow(/Gabel 1/);
  });
  it('folgt den Noten beim Löschen und bei Takten', () => {
    const g = mit(b, 'lauter', 2, 0, 3, 168);
    expect(kurz(loescheNoten(g, [bei(g, 2, 0), bei(g, 3, 168)]))).toEqual(['lauter 2:24-3:144']);
    expect(kurz(loescheNoten(g, g.noten.filter((n) => n.takt === 3 || n.start)))).toEqual([]);
    expect(kurz(fuegeTaktEin(g, 1))).toEqual(['lauter 3:0-4:168']);
    expect(kurz(fuegeTaktEin(g, 2))).toEqual(['lauter 2:0-4:168']);
    expect(kurz(loescheTakt(g, 1))).toEqual(['lauter 1:0-2:168']);
    expect(kurz(loescheTakt(g, 2))).toEqual(['lauter 2:0-2:168']);
    expect(kurz(loescheTakt(g, 3))).toEqual(['lauter 2:0-2:168']);
    expect(kurz(loescheTakt(mit(b, 'lauter', 2, 0, 2, 168), 2))).toEqual([]);
    expect(kurz(setzeTakte(g, 2))).toEqual(['lauter 2:0-2:168']);
    expect(kurz(setzeTaktart(g, [3], [2, 4]))).toEqual(['lauter 2:0-3:72']);
    expect(kurz(wechsleNote(g, bei(g, 2, 0)))).toHaveLength(1);
  });
  it('kommt beim Kopieren mit', () => {
    const g = mit(b, 'lauter', 1, 48, 2, 24);
    const teil = g.noten.filter((n) => (n.takt === 1 && n.start >= 48) || (n.takt === 2 && n.start <= 24));
    const neu = fuegeEin(g, kopiere(g, teil), 4, 0);
    expect(typeof neu === 'string' ? neu : kurz(neu.beat)).toEqual(['lauter 1:48-2:24', 'lauter 4:0-4:168']);
    expect(kopiere(g, teil.slice(1)).some((k) => k.gabel)).toBe(false);
  });
  it('beginnt spitz am ersten Kopf und endet offen am letzten', () => {
    const [l] = linien(mit(b, 'lauter', 1, 24, 1, 120));
    const geo = geometrie(b);
    expect(l).toHaveLength(2);
    expect(l[0].x1).toBeCloseTo(zeitX(geo, 1, 24), 9);
    expect(l[0].x2).toBeCloseTo(zeitX(geo, 1, 120) + MASS.kopfbreite, 9);
    expect(l[0].y1).toBeCloseTo(l[1].y1, 9);
    expect(l[1].y2 - l[0].y2).toBeCloseTo(1.5, 9);
    const [m] = linien(mit(b, 'leiser', 1, 24, 1, 120));
    expect(m[1].y1 - m[0].y1).toBeCloseTo(1.5, 9);
    expect(m[0].y2).toBeCloseTo(m[1].y2, 9);
  });
  it('geht nach dem Zeilenumbruch gleich weit offen weiter', () => {
    const [eins, zwei] = linien(mit(b, 'lauter', 4, 0, 5, 168));
    const offen = (l: typeof eins, seite: 'y1' | 'y2') => l[1][seite] - l[0][seite];
    expect(offen(eins, 'y1')).toBeCloseTo(0, 9);
    expect(offen(eins, 'y2')).toBeGreaterThan(0.3);
    expect(offen(zwei, 'y1')).toBeCloseTo(offen(eins, 'y2'), 9);
    expect(offen(zwei, 'y2')).toBeCloseTo(1.5, 9);
  });
  it('zwei am selben Schlag berühren sich nicht', () => {
    const [l] = linien(mit(mit(b, 'lauter', 1, 0, 1, 96), 'leiser', 1, 96, 1, 168));
    expect(l).toHaveLength(4);
    expect(l[2].x1 - l[0].x2).toBeGreaterThan(0.4);
    expect(l[2].y1).toBeCloseTo(l[0].y2, 9);
  });
  it('steht frei über Akzenten, Triolen und unter der Notiz', () => {
    let x = beat([...['0', '1/12', '1/6'].map((s) => N('snare', s)), { ...N('snare', '1/4'), akzent: 'laut' }, { ...N('snare', '1/2'), zahl: true }], { angaben: [{ takt: 1, text: 'Chorus' }] });
    x = schalteGabel(x, x.noten, 'lauter')!;
    const el = elemente(x);
    const g = el.filter((e): e is Element & { art: 'linie' } => e.teil === 'gabel' && e.art === 'linie');
    const unten = Math.max(...g.flatMap((e) => [e.y1, e.y2])), oben = Math.min(...g.flatMap((e) => [e.y1, e.y2]));
    const hoechste = (passt: (e: Element) => boolean) => Math.min(...el.filter(passt).map((e) => ('y' in e ? e.y : Math.min(e.y1, e.y2))));
    expect(unten).toBeLessThan(hoechste((e) => e.teil === 'triole' || e.teil === 'note' || e.teil === 'balken') - 1);
    expect(unten).toBeLessThan(hoechste((e) => e.teil === 'zahl') - 1);
    expect(oben).toBeGreaterThan(hoechste((e) => e.teil === 'angabe'));
  });
  it('trägt eine kleine Notiz, die beim Ändern, Kopieren und Speichern bleibt', () => {
    const g = mit(b, 'lauter', 1, 0, 1, 96);
    const h = setzeGabeltext(g, g.gabeln[0], 'HiHat');
    const texte = (x: Beat) => x.gabeln.map((y) => y.text);
    expect(leseBeat(JSON.parse(schreibeBeat(h)))).toEqual(h);
    expect(texte(mit(h, 'leiser', 1, 0, 1, 96))).toEqual(['HiHat']);
    expect(texte(mit(h, 'lauter', 1, 0, 1, 168))).toEqual(['HiHat']);
    expect(texte(loescheNoten(h, [bei(h, 1, 0)]))).toEqual(['HiHat']);
    const neu = fuegeEin(h, kopiere(h, h.noten.filter((n) => n.takt === 1)), 3, 0);
    expect(typeof neu === 'string' ? neu : texte(neu.beat)).toEqual(['HiHat', 'HiHat']);
    expect(setzeGabeltext(h, h.gabeln[0], '')).toEqual(g);
    // Über zwei Zeilen steht sie nur am Anfang.
    const lang = mit(b, 'lauter', 4, 0, 5, 168);
    expect(elemente(setzeGabeltext(lang, lang.gabeln[0], 'HiHat')).filter((e) => e.art === 'text' && e.teil === 'gabel')).toHaveLength(1);
  });
  it('kommt nichts anderem in die Quere, egal was sonst noch oben steht', () => {
    const angaben: Partial<Taktangabe>[] = [{ text: 'Chorus' }, { ziel: 'segno' }, { klammer: [1] }, { ende: 4 }, { sprung: 'ds-coda' }, { sprung: 'zu-coda' }];
    const spannen = [[1, 0, 1, 48], [1, 96, 2, 16], [1, 0, 2, 168], [2, 120, 2, 168], [1, 144, 2, 48]];
    let geprueft = 0;
    for (let i = 0; i < 2 ** angaben.length; i++) for (const art of ['lauter', 'leiser'] as const) for (const [t1, s1, t2, s2] of spannen) {
      const angabe = Object.assign({}, ...angaben.filter((_, k) => i & (1 << k)));
      const noten = [1, 2].flatMap((t) => [0, 16, 32, 48, 72, 96, 108, 120, 132, 144, 168].map((start): Note => ({
        instrument: start % 48 ? 'hihat' : 'snare', takt: t, start, ...(start % 96 === 48 ? { akzent: 'laut' } : {}), ...(start >= 96 && t === 2 ? { zahl: true } : {}), ...(start === 72 ? { flam: true } : {}),
      })));
      const roh = beat(noten, { takte: 2, angaben: [1, 2].map((takt) => ({ takt, ...angabe })) });
      const g = mit(roh, art, t1, s1, t2, s2);
      const x = setzeGabeltext(g, g.gabeln[0], 'HiHat auf');
      for (const optionen of [{ taktzahlen: true }, { proZeile: 1 }, { fest: true, proZeile: 3, schritt: 12 }]) for (const z of notenbild(x, optionen)) {
        const eigene = z.elemente.filter((e) => e.teil === 'gabel');
        const andere = z.elemente.filter((e) => e.teil !== 'gabel' && e.teil !== 'system');
        const name = `${JSON.stringify(angabe)} ${art} ${t1}:${s1}-${t2}:${s2} ${JSON.stringify(optionen)}`;
        for (const e of eigene) {
          const k = kasten(e);
          expect(k.y1, `${name}: ragt oben hinaus`).toBeGreaterThan(z.oben);
          expect(k.x2, `${name}: ragt rechts hinaus`).toBeLessThanOrEqual(Math.max(...notenbild(x, optionen).map((y) => y.breite)) + 0.01);
          for (const a of andere) {
            const l = kasten(a);
            const stoesst = k.x1 < l.x2 && k.x2 > l.x1 && k.y1 < l.y2 && k.y2 > l.y1;
            if (stoesst) expect.fail(`${name}: ${e.art} auf ${a.teil} ${'text' in a ? a.text : a.art}`);
            geprueft++;
          }
        }
        // Die Notiz liegt nicht auf ihrer eigenen Gabel.
        const text = eigene.find((e) => e.art === 'text');
        const oben = eigene.find((e): e is Element & { art: 'linie' } => e.art === 'linie');
        if (text && oben) {
          const k = kasten(text);
          const y = (px: number) => oben.y1 + ((oben.y2 - oben.y1) * Math.max(0, Math.min(1, (px - oben.x1) / (oben.x2 - oben.x1))));
          expect(k.y2, `${name}: Notiz auf der Gabel`).toBeLessThan(Math.min(y(k.x1), y(k.x2)));
        }
      }
    }
    expect(geprueft).toBeGreaterThan(10000);
  });
  it('die Tasten sind < und >', () => {
    const druck = (key: string, shiftKey = false) => aktionVon({ key, shiftKey, metaKey: false, ctrlKey: false, altKey: false }, STANDARDTASTEN);
    expect([druck('<'), druck('>', true)]).toEqual(['lauter', 'leiser']);
  });
});

it('halbe und ganze Noten sehen aus wie Viertel, mit demselben Kopf und Hals', () => {
  for (const { id, linie } of key.instrumente) {
    if (linie === null) continue;
    const bild = (raster: string) => {
      const b = beat([N(id, '0', raster)]);
      expect(kurz(b)).toEqual([`${id} 0 ${raster}`]);
      return elemente(b).filter((e) => e.teil === 'note').map((e) => ({ ...e, note: undefined }));
    };
    const viertel = bild('1/4');
    expect(viertel.some((e) => e.art === 'linie' && e.x1 === e.x2), id).toBe(true);
    expect(bild('1/2'), id).toEqual(viertel);
    expect(bild('1/1'), id).toEqual(viertel);
  }
});
