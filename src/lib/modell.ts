import { alsBruch, ausBruch, gleicheTaktart, taktLaenge, wunschLaenge, type Taktart } from './zeit.ts';

export const KOEPFE = ['normal', 'schraeg', 'kreuz', 'kreis', 'kreuz-kreis', 'dreieck', 'dreieck-leer', 'raute', 'raute-leer'] as const;
export const ZEICHEN = ['offen', 'halboffen'] as const;
export const AKZENTE = ['laut', 'leise'] as const;
export const NENNER = [2, 4, 8, 16];
export const LINIE_MAX = 7;
export const TAKTE_PRO_ZEILE = 4;

export type Kopf = (typeof KOEPFE)[number];
export type Zeichen = (typeof ZEICHEN)[number];
export type Akzent = (typeof AKZENTE)[number];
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
/** Ein Schlag: was und wo. Wie er aussieht, bestimmen die Regeln in schreibregeln.ts. start in Ticks, takt ab 1. */
export interface Note {
  instrument: string;
  takt: number;
  start: number;
  /** Nur für Noten, die ausdrücklich länger als eine Zählzeit klingen sollen (Halbe, Ganze). In der Datei «dauer». */
  lang?: number;
  /** laut = ^ ausserhalb des Balkens, leise = Klammern um den Kopf (Ghost Note). */
  akzent?: Akzent;
}
/** Wiederholungszeichen: Die `takte` Takte ab `takt` spielen dasselbe wie die `takte` Takte davor. */
export interface Wiederholung { takt: number; takte: 1 | 2 }
export interface Beat {
  format: 1;
  titel: string;
  /** Eine Taktart pro Takt. In der Datei steht nur eine, wenn alle gleich sind. */
  taktarten: Taktart[];
  takte: number;
  wiederholungen: Wiederholung[];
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

const leseTaktart = (w: unknown, wo: string): Taktart => {
  const art = liste(w, wo);
  return [ganzzahl(art[0], `${wo}, Zähler`, 1, 16), eines(art[1] as number, `${wo}, Nenner`, NENNER)];
};

/** Das Zeichen für zwei Takte steht auf dem Taktstrich in der Mitte, darum müssen beide in derselben Zeile stehen. */
export const passtWiederholung = ({ takt, takte }: Wiederholung) => takt > takte && (takte === 1 || takt % TAKTE_PRO_ZEILE !== 0);

export const wiederholungBei = (beat: Beat, takt: number) =>
  beat.wiederholungen.find((w) => takt >= w.takt && takt < w.takt + w.takte);

export function leseBeat(daten: unknown): Beat {
  const roh = objekt(daten, 'Beat');
  eines(roh.format, 'format', [1]);
  const takte = ganzzahl(roh.takte, 'takte', 1, 999);
  const taktarten = roh.taktarten === undefined
    ? Array<Taktart>(takte).fill(leseTaktart(roh.taktart, 'taktart'))
    : liste(roh.taktarten, 'taktarten').map((w, i) => leseTaktart(w, `taktarten, Takt ${i + 1}`));
  if (taktarten.length !== takte) throw new Error(`taktarten: ${takte} Einträge erwartet`);
  const belegt = new Set<number>();
  const wiederholungen = liste(roh.wiederholungen ?? [], 'wiederholungen').map((w, i): Wiederholung => {
    const hier = `Wiederholung ${i + 1}`;
    const r = objekt(w, hier);
    const wdh: Wiederholung = { takt: ganzzahl(r.takt, `${hier}, takt`, 2, takte), takte: eines(r.takte, `${hier}, takte`, [1, 2] as const) };
    if (!passtWiederholung(wdh) || wdh.takt + wdh.takte - 1 > takte) throw new Error(`${hier}: passt nicht an diese Stelle`);
    for (let t = wdh.takt; t < wdh.takt + wdh.takte; t++) {
      if (belegt.has(t)) throw new Error(`${hier}: Takt ${t} ist schon eine Wiederholung`);
      if (!gleicheTaktart(taktarten[t - 1], taktarten[t - 1 - wdh.takte])) throw new Error(`${hier}: andere Taktart als das Original`);
      belegt.add(t);
    }
    return wdh;
  });
  const key = leseKey(roh.key, 'key');
  const ids = new Set(key.instrumente.filter((i) => i.linie !== null).map((i) => i.id));
  const noten = liste(roh.noten, 'noten').map((w, i): Note => {
    const hier = `Note ${i + 1}`;
    const r = objekt(w, hier);
    const note: Note = {
      instrument: text(r.instrument, `${hier}, instrument`),
      takt: ganzzahl(r.takt, `${hier}, takt`, 1, takte),
      start: ausBruch(text(r.start, `${hier}, start`)),
    };
    if (!ids.has(note.instrument)) throw new Error(`${hier}: Instrument «${note.instrument}» hat im Key keine Linie`);
    if (belegt.has(note.takt)) throw new Error(`${hier}: Takt ${note.takt} ist eine Wiederholung`);
    if (note.start >= taktLaenge(taktarten[note.takt - 1])) throw new Error(`${hier}: start liegt ausserhalb des Takts`);
    // Ältere Dateien haben bei jeder Note eine dauer. Was in eine Zählzeit passt, ergibt sich heute aus den Regeln.
    const lang = r.dauer === undefined ? undefined : wunschLaenge(ausBruch(text(r.dauer, `${hier}, dauer`)), taktarten[note.takt - 1]);
    const akzent = r.akzent === undefined ? undefined : eines(r.akzent, `${hier}, akzent`, AKZENTE);
    return { ...note, ...(lang ? { lang } : {}), ...(akzent ? { akzent } : {}) };
  });
  return { format: 1, titel: text(roh.titel, 'titel'), taktarten, takte, wiederholungen, key, noten, notiz: roh.notiz === undefined ? '' : text(roh.notiz, 'notiz') };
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
    .map((n) => ({ instrument: n.instrument, takt: n.takt, start: alsBruch(n.start), ...(n.lang ? { dauer: alsBruch(n.lang) } : {}), ...(n.akzent ? { akzent: n.akzent } : {}) }));
  const gleich = b.taktarten.every((t) => gleicheTaktart(t, b.taktarten[0]));
  return `{
  "format": 1,
  "titel": ${JSON.stringify(b.titel)},
  ${gleich ? `"taktart": [${b.taktarten[0].join(', ')}]` : `"taktarten": ${JSON.stringify(b.taktarten)}`},
  "takte": ${b.takte},
${b.wiederholungen.length ? `  "wiederholungen": ${JSON.stringify(b.wiederholungen)},\n` : ''}  "notiz": ${JSON.stringify(b.notiz)},
  "noten": ${zeilen(noten, '  ')},
  "key": ${schreibeKey(b.key, '  ')}
}
`;
}

export const neuerBeat = (titel: string, key: Key): Beat => ({ format: 1, titel, taktarten: [[4, 4], [4, 4]], takte: 2, wiederholungen: [], key, noten: [], notiz: '' });
