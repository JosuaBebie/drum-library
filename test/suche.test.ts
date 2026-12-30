import { expect, it } from 'vitest';
import type { Eintrag } from '../src/lib/pfade.ts';
import { suche } from '../src/lib/suche.ts';

const e = (pfad: string, mehr: Partial<Eintrag> = {}): Eintrag => ({ art: 'beat', name: pfad.split('/').at(-1)!, datei: '', pfad, ...mehr });
const baum = [
  e('Songs', { art: 'ordner', kinder: [e('Songs/Camp', { art: 'ordner', kinder: [e("Songs/Camp/Ain't Nobody"), e('Songs/Camp/Voilà')] }), e('Songs/Pyro', { gesperrt: { interpret: 'Kings of Leon', takte: 4 } })] }),
  e('Beats', { art: 'ordner', kinder: [e('Beats/Hi-Hat offen'), e('Beats/Camp Beat')] }),
];
const namen = (t: string, a = {}) => suche(baum, t, a).map((f) => f.eintrag.pfad);

it('findet ohne Rücksicht auf Gross- und Kleinschreibung, Akzente, Apostroph und Bindestrich', () => {
  expect(namen('aint')).toEqual(["Songs/Camp/Ain't Nobody"]);
  expect(namen('AIN’T nob')).toEqual(["Songs/Camp/Ain't Nobody"]);
  expect(namen('voila')).toEqual(['Songs/Camp/Voilà']);
  expect(namen('hihat')).toEqual(['Beats/Hi-Hat offen']);
});
it('sucht auch in Interpret und Kapitel, Treffer im Namen zuerst', () => {
  expect(namen('leon')).toEqual(['Songs/Pyro']);
  expect(namen('chaka', { "Songs/Camp/Ain't Nobody": ['Chaka Khan'] })).toEqual(["Songs/Camp/Ain't Nobody"]);
  expect(namen('camp')).toEqual(['Songs/Camp', 'Beats/Camp Beat', "Songs/Camp/Ain't Nobody", 'Songs/Camp/Voilà']);
  expect(namen('camp nobody')).toEqual(["Songs/Camp/Ain't Nobody"]);
});
it('findet nichts ohne Eingabe', () => {
  expect(namen('  -')).toEqual([]);
  expect(namen('xyz')).toEqual([]);
});
