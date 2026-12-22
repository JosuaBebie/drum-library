import { alsBruch, ausBruch, DAUERN, taktLaenge, type Taktart } from './zeit.ts';

export const KOEPFE = ['normal', 'schraeg', 'kreuz', 'kreis', 'kreuz-kreis', 'dreieck', 'dreieck-leer', 'raute', 'raute-leer'] as const;
export const ZEICHEN = ['offen', 'halboffen'] as const;
export const NENNER = [2, 4, 8, 16];
export const LINIE_MAX = 7;

export type Kopf = (typeof KOEPFE)[number];
export type Zeichen = (typeof ZEICHEN)[number];
export type Stimme = 'oben' | 'unten';

export interface Instrument {
  id: string;
  name: string;
  /** Halbe Zeilenabstände, 0 = mittlere Linie. null = im Key vorhanden, aber nicht benutzt. */
  linie: number | null;
  kopf: Kopf;
  zeichen: Zeichen | null;
  stimme: Stimme;
}
export interface Key { format: 1; instrumente: Instrument[] }
/** start und dauer in Ticks (siehe zeit.ts), takt ab 1. */
export interface Note { instrument: string; takt: number; start: number; dauer: number }
export interface Beat {
  format: 1;
  titel: string;
  taktart: Taktart;
  takte: number;
  key: Key;
  noten: Note[];
  notiz: string;
}

type Roh = Record<string, unknown>;
const objekt = (w: unknown, wo: string): Roh => {
  if (typeof w !== 'object' || w === null || Array.isArray(w)) throw new Error(`${wo}: Objekt erwartet`);
  return w as Roh;
};
const liste = (w: unknown, wo: string): unknown[] => {
  if (!Array.isArray(w)) throw new Error(`${wo}: Liste erwartet`);
  return w;
};
const text = (w: unknown, wo: string): string => {
  if (typeof w !== 'string') throw new Error(`${wo}: Text erwartet`);
  return w;
};
const ganzzahl = (w: unknown, wo: string, min: number, max: number): number => {
  if (typeof w !== 'number' || !Number.isInteger(w) || w < min || w > max) throw new Error(`${wo}: ganze Zahl von ${min} bis ${max} erwartet`);
  return w;
};
const eines = <T>(w: unknown, wo: string, erlaubt: readonly T[]): T => {
  if (!erlaubt.includes(w as T)) throw new Error(`${wo}: «${String(w)}» ist nicht erlaubt (${erlaubt.join(', ')})`);
  return w as T;
};

export function leseKey(daten: unknown, wo = 'Key'): Key {
  const roh = objekt(daten, wo);
  eines(roh.format, `${wo}, format`, [1]);
  const ids = new Set<string>();
  const instrumente = liste(roh.instrumente, `${wo}, instrumente`).map((w, i): Instrument => {
    const r = objekt(w, `${wo}, Instrument ${i + 1}`);
    const id = text(r.id, `${wo}, Instrument ${i + 1}, id`);
    const hier = `${wo}, Instrument «${id}»`;
    if (!id || ids.has(id)) throw new Error(`${hier}: id fehlt oder ist doppelt`);
    ids.add(id);
    return {
      id,
      name: text(r.name, `${hier}, name`),
      linie: r.linie === null ? null : ganzzahl(r.linie, `${hier}, linie`, -LINIE_MAX, LINIE_MAX),
      kopf: eines(r.kopf, `${hier}, kopf`, KOEPFE),
      zeichen: eines(r.zeichen, `${hier}, zeichen`, [null, ...ZEICHEN]),
      stimme: eines(r.stimme, `${hier}, stimme`, ['oben', 'unten'] as const),
    };
  });
  return { format: 1, instrumente };
}

export function leseBeat(daten: unknown): Beat {
  const roh = objekt(daten, 'Beat');
  eines(roh.format, 'format', [1]);
  const art = liste(roh.taktart, 'taktart');
  const taktart: Taktart = [ganzzahl(art[0], 'taktart, Zähler', 1, 16), eines(art[1] as number, 'taktart, Nenner', NENNER)];
  const takte = ganzzahl(roh.takte, 'takte', 1, 999);
  const key = leseKey(roh.key, 'key');
  const ids = new Set(key.instrumente.filter((i) => i.linie !== null).map((i) => i.id));
  const noten = liste(roh.noten, 'noten').map((w, i): Note => {
    const hier = `Note ${i + 1}`;
    const r = objekt(w, hier);
    const note = {
      instrument: text(r.instrument, `${hier}, instrument`),
      takt: ganzzahl(r.takt, `${hier}, takt`, 1, takte),
      start: ausBruch(text(r.start, `${hier}, start`)),
      dauer: ausBruch(text(r.dauer, `${hier}, dauer`)),
    };
    if (!ids.has(note.instrument)) throw new Error(`${hier}: Instrument «${note.instrument}» hat im Key keine Linie`);
    if (note.start >= taktLaenge(taktart)) throw new Error(`${hier}: start liegt ausserhalb des Takts`);
    if (!DAUERN.has(note.dauer)) throw new Error(`${hier}: dauer «${String(r.dauer)}» lässt sich nicht als einzelne Note schreiben`);
    return note;
  });
  return { format: 1, titel: text(roh.titel, 'titel'), taktart, takte, key, noten, notiz: roh.notiz === undefined ? '' : text(roh.notiz, 'notiz') };
}

const zeilen = (werte: unknown[], einzug: string) =>
  werte.length ? `[\n${werte.map((w) => `${einzug}  ${JSON.stringify(w)}`).join(',\n')}\n${einzug}]` : '[]';

/** Eine Zeile pro Instrument und Note, damit Änderungen in Git lesbar bleiben. */
export function schreibeKey(key: Key, einzug = ''): string {
  return `{\n${einzug}  "format": 1,\n${einzug}  "instrumente": ${zeilen(key.instrumente, `${einzug}  `)}\n${einzug}}`;
}

export function schreibeBeat(b: Beat): string {
  const noten = [...b.noten]
    .sort((x, y) => x.takt - y.takt || x.start - y.start)
    .map((n) => ({ instrument: n.instrument, takt: n.takt, start: alsBruch(n.start), dauer: alsBruch(n.dauer) }));
  return `{
  "format": 1,
  "titel": ${JSON.stringify(b.titel)},
  "taktart": [${b.taktart.join(', ')}],
  "takte": ${b.takte},
  "notiz": ${JSON.stringify(b.notiz)},
  "noten": ${zeilen(noten, '  ')},
  "key": ${schreibeKey(b.key, '  ')}
}
`;
}

export const neuerBeat = (titel: string, key: Key): Beat => ({ format: 1, titel, taktart: [4, 4], takte: 2, key, noten: [], notiz: '' });
