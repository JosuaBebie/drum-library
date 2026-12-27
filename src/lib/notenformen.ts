import { GLYPHEN, type Glyph } from './glyphen.ts';
import type { Kopf } from './modell.ts';
import { kastenUm, type Form, type Punkt } from './pdflesen.ts';

// Erkennt einzelne Notenzeichen an ihrer Form: Jede Form wird auf ein Raster von 12 × 12 Feldern gebracht und mit
// Vorlagen verglichen. So ist es egal, aus welchem Programm und welcher Schrift sie kommt.

export type Zeichen =
  | { art: 'kopf'; kopf: Kopf; wert: 'voll' | 'halb' | 'ganz' }
  | { art: 'pause'; dauer: number }
  | { art: 'fahne'; anzahl: number }
  | { art: 'ziffer'; zahl: number }
  | { art: 'faulenzer'; takte: 1 | 2 }
  | { art: 'punkt' | 'akzent' | 'offen' | 'halboffen' | 'klammer' | 'schluessel' | 'segno' | 'coda' | 'buchstabe' };

const N = 12;
export interface Vorlage { zeichen: Zeichen; b: number; h: number; maske: Float32Array }

/** Anteil Tinte in jedem Feld, 0 bis 1. */
export function maske(form: Form): Float32Array {
  if (form.maske) return form.maske;
  const raus = new Float32Array(N * N);
  const [b, h] = [form.x2 - form.x1 || 1e-6, form.y2 - form.y1 || 1e-6];
  if (!form.gefuellt) {
    // Gezeichnete Linie: den Strich entlanggehen.
    for (const ring of form.ringe) for (let i = 1; i < ring.length; i++) for (let s = 0; s <= 1; s += 0.05) {
      const x = ring[i - 1][0] + (ring[i][0] - ring[i - 1][0]) * s, y = ring[i - 1][1] + (ring[i][1] - ring[i - 1][1]) * s;
      raus[Math.min(N - 1, Math.floor(((y - form.y1) / h) * N)) * N + Math.min(N - 1, Math.floor(((x - form.x1) / b) * N))] = 1;
    }
    return raus;
  }
  const FEIN = 2;
  for (let z = 0; z < N * FEIN; z++) {
    const y = form.y1 + ((z + 0.5) / (N * FEIN)) * h;
    const schnitte: [number, number][] = [];
    for (const ring of form.ringe) for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [a, c] = [ring[j], ring[i]];
      if ((a[1] > y) !== (c[1] > y)) schnitte.push([a[0] + ((y - a[1]) / (c[1] - a[1])) * (c[0] - a[0]), c[1] > a[1] ? 1 : -1]);
    }
    schnitte.sort((a, c) => a[0] - c[0]);
    let k = 0, drin = 0;
    for (let s = 0; s < N * FEIN; s++) {
      const x = form.x1 + ((s + 0.5) / (N * FEIN)) * b;
      while (k < schnitte.length && schnitte[k][0] <= x) drin += schnitte[k++][1];
      if (drin) raus[(z >> 1) * N + (s >> 1)] += 1 / (FEIN * FEIN);
    }
  }
  return raus;
}

/** Nur was in den eigenen Pfaden vorkommt: M L H V C Q Z, immer mit absoluten Werten. */
export function umrisse(pfad: string): Punkt[][] {
  const ringe: Punkt[][] = [];
  let x = 0, y = 0;
  for (const [, befehl, werte] of pfad.matchAll(/([MLHVCQZ])([^MLHVCQZ]*)/g)) {
    const w = (werte.match(/-?\d*\.?\d+/g) ?? []).map(Number);
    const geh = (a: number, b: number) => { [x, y] = [a, b]; ringe.at(-1)?.push([a, b]); };
    if (befehl === 'M') { ringe.push([]); geh(w[0], w[1]); for (let i = 2; i < w.length; i += 2) geh(w[i], w[i + 1]); }
    if (befehl === 'L') for (let i = 0; i < w.length; i += 2) geh(w[i], w[i + 1]);
    if (befehl === 'H') for (const a of w) geh(a, y);
    if (befehl === 'V') for (const b of w) geh(x, b);
    if (befehl === 'C') for (let i = 0; i < w.length; i += 6) {
      const [x0, y0] = [x, y];
      for (let s = 1; s <= 6; s++) { const t = s / 6, u = 1 - t; geh(u ** 3 * x0 + 3 * u * u * t * w[i] + 3 * u * t * t * w[i + 2] + t ** 3 * w[i + 4], u ** 3 * y0 + 3 * u * u * t * w[i + 1] + 3 * u * t * t * w[i + 3] + t ** 3 * w[i + 5]); }
    }
    if (befehl === 'Q') for (let i = 0; i < w.length; i += 4) {
      const [x0, y0] = [x, y];
      for (let s = 1; s <= 5; s++) { const t = s / 5, u = 1 - t; geh(u * u * x0 + 2 * u * t * w[i] + t * t * w[i + 2], u * u * y0 + 2 * u * t * w[i + 1] + t * t * w[i + 3]); }
    }
  }
  return ringe;
}

const kopf = (k: Kopf, wert: 'voll' | 'halb' | 'ganz' = 'voll'): Zeichen => ({ art: 'kopf', kopf: k, wert });
const AUS_GLYPHEN: Partial<Record<Glyph, Zeichen>> = {
  schluessel: { art: 'schluessel' }, punkt: { art: 'punkt' }, triole: { art: 'ziffer', zahl: 3 }, zwei: { art: 'ziffer', zahl: 2 },
  wiederholung1: { art: 'faulenzer', takte: 1 }, wiederholung2: { art: 'faulenzer', takte: 2 },
  normal: kopf('normal'), normalHalb: kopf('normal', 'halb'), normalGanz: kopf('normal', 'ganz'),
  kreuz: kopf('kreuz'), kreuzHalb: kopf('kreuz', 'halb'), kreuzGanz: kopf('kreuz', 'ganz'),
  kreuzKreis: kopf('kreuz-kreis'), kreuzKreisHalb: kopf('kreuz-kreis', 'halb'), kreuzKreisGanz: kopf('kreuz-kreis', 'ganz'),
  dreieck: kopf('dreieck'), dreieckLeer: kopf('dreieck-leer'), raute: kopf('raute'), rauteLeer: kopf('raute-leer'), schraeg: kopf('schraeg'),
  pause48: { art: 'pause', dauer: 48 }, pause24: { art: 'pause', dauer: 24 }, pause12: { art: 'pause', dauer: 12 }, pause6: { art: 'pause', dauer: 6 },
  fahne1oben: { art: 'fahne', anzahl: 1 }, fahne1unten: { art: 'fahne', anzahl: 1 }, fahne2oben: { art: 'fahne', anzahl: 2 }, fahne2unten: { art: 'fahne', anzahl: 2 },
  fahne3oben: { art: 'fahne', anzahl: 3 }, fahne3unten: { art: 'fahne', anzahl: 3 },
};
for (let n = 0; n <= 9; n++) AUS_GLYPHEN[`zahl${n}` as Glyph] = { art: 'ziffer', zahl: n };

/** Einfache Zeichen als Striche: Masse in Zehnteln eines Zwischenraums, dazu die Strichdicke. */
const GEZEICHNET: [Zeichen, string, 'strich'?][] = [
  // Der schräge Kopf, wie ihn andere Programme zeichnen. Unserer hat einen längeren Strich.
  [kopf('schraeg'), 'M-3.08 6.36C-3 6.52 -2.8 6.6 -2.64 6.6C-2.52 6.6 -2.4 6.56 -2.32 6.52L1.08 4.12C1.76 4.72 2.76 5 3.88 5C7.44 5 11.8 1.72 11.8 -1.64C11.8 -2.24 11.68 -2.8 11.4 -3.24L14.72 -5.64C14.88 -5.76 15 -5.92 15 -6.08C15 -6.36 14.68 -6.68 14.4 -6.68C14.28 -6.68 14.16 -6.64 14.08 -6.56L10.68 -4.12C9.96 -4.68 9 -5 7.88 -5C3.52 -5 0 -1.76 0 1.72C0 2.28 0.12 2.76 0.36 3.2L-2.96 5.6C-3.08 5.68 -3.2 5.88 -3.2 6.04C-3.2 6.16 -3.16 6.24 -3.08 6.36Z'],
  // Ein Kreuz, das durch Unschärfe dicker geworden ist.
  [kopf('kreuz'), 'M0 1.8L1.8 0L5.5 3.7L9.2 0L11 1.8L7.3 5.5L11 9.2L9.2 11L5.5 7.3L1.8 11L0 9.2L3.7 5.5Z'],
  [{ art: 'akzent' }, 'M0 10L4 0L8 10', 'strich'],
  [{ art: 'akzent' }, 'M0 0L12 4L0 8', 'strich'],
  [{ art: 'klammer' }, 'M1.7 0Q-1.7 6.5 1.7 13', 'strich'],
  [{ art: 'klammer' }, 'M0 0Q3.4 6.5 0 13', 'strich'],
  [{ art: 'klammer' }, 'M2 0Q-1.6 7 2 14L3.2 14Q0 7 3.2 0Z'],
  [{ art: 'klammer' }, 'M0 0Q3.4 7 0 14L1.2 14Q4.8 7 1.2 0Z'],
  [{ art: 'offen' }, 'M0 4C0 -1.3 8 -1.3 8 4C8 9.3 0 9.3 0 4', 'strich'],
  [{ art: 'akzent' }, 'M0 0L12 4L12 6L0 10L0 8.4L9 5L0 1.6Z'],
  [{ art: 'akzent' }, 'M0 12L4 0L6 0L10 12L8 12L4.6 3L1.6 12Z'],
  [{ art: 'klammer' }, 'M4 0Q-3 7 4 14L5 14Q-1 7 5 0Z'],
  [{ art: 'klammer' }, 'M1 0Q8 7 1 14L0 14Q6 7 0 0Z'],
  [{ art: 'offen' }, 'M0 4C0 -1.3 8 -1.3 8 4C8 9.3 0 9.3 0 4ZM1.6 4C1.6 7 6.4 7 6.4 4C6.4 1 1.6 1 1.6 4Z'],
  [{ art: 'halboffen' }, 'M0 4C0 -1.3 8 -1.3 8 4C8 9.3 0 9.3 0 4ZM1.6 4C1.6 7 6.4 7 6.4 4C6.4 1 1.6 1 1.6 4ZM1 9L8 -1L7 -1L0 9Z'],
];

/** Formen aus Schriften, die wie von Hand geschrieben aussehen: Breite, Höhe und 12 Zeilen zu 12 Feldern. */
const VON_HAND: [Zeichen, number, number, string][] = [
  // Ein «e» sieht fast aus wie der Kreis für die offene Hi-Hat.
  [{ art: 'buchstabe' }, 1.0, 1.2, '1f8 3fc 78e e07 c03 fff fff c00 e00 703 7fe 1f8'],
  [{ art: 'kopf', kopf: 'normal', wert: 'voll' }, 1.34, 1.09, '07c 0fe 3ff 3ff 7ff fff fff fff fff ffe ffc 7f0'],
  [{ art: 'kopf', kopf: 'kreuz', wert: 'voll' }, 1.54, 1.33, 'c00 e06 70e 3be 1fc 0f8 1f0 7f8 f9e f0e c07 803'],
  [{ art: 'pause', dauer: 24 }, 1.43, 2.04, '383 786 f1c ffc ff8 7b0 020 060 060 0e0 0f0 060'],
  [{ art: 'pause', dauer: 48 }, 1.23, 3.23, '006 006 38c 3f8 1f0 0f8 3ff fff e00 e00 780 1fe'],
  [{ art: 'fahne', anzahl: 1 }, 1.26, 3.18, 'c00 e00 f00 7e0 1f8 03e 00f 007 007 00e 038 060'],
  [{ art: 'schluessel' }, 1.23, 2.15, '70f f1f f1e f1e f1e f1e f9f f9f f9f 79f 78f 60e'],
  [{ art: 'ziffer', zahl: 4 }, 2.11, 3.43, '030 038 078 0f8 1f8 338 638 fff 7fe 018 078 07e'],
  [{ art: 'ziffer', zahl: 3 }, 1.05, 1.78, '7f8 ffc 00e 00e 0fc 3fe 08f 007 c07 e07 7fe 1f8'],
  [{ art: 'akzent' }, 1.24, 1.47, '380 7c0 3e0 0f0 078 03c 01e 01f 07f 3f8 fc0 f00'],
  [{ art: 'faulenzer', takte: 2 }, 3.28, 2.80, '210 630 c63 0e6 0cc 19c 318 730 663 ce3 1c2 180'],
  [{ art: 'offen' }, 0.69, 0.87, '0f8 3fc 7fe 7ff f07 e07 e07 e0e f1e 7fc 3f8 3f0'],
  [{ art: 'klammer' }, 0.56, 1.41, '000 030 1c0 780 f80 f00 f80 780 380 1c0 030 000'],
  [{ art: 'klammer' }, 0.59, 1.44, '005 018 1a0 200 080 880 880 080 400 120 078 005'],
  [{ art: 'klammer' }, 0.51, 1.47, '00e 070 180 600 c00 c00 c00 400 600 180 070 00e'],
  [{ art: 'klammer' }, 0.56, 1.41, '000 0c0 038 01e 01f 00f 01f 01e 01c 038 0c0 000'],
];

/** Weichgezeichnet: Dünne Striche dürfen ein Feld daneben liegen. */
function weich(m: Float32Array): Float32Array {
  const raus = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0, n = 0;
    for (let v = Math.max(0, y - 1); v <= Math.min(N - 1, y + 1); v++) for (let u = Math.max(0, x - 1); u <= Math.min(N - 1, x + 1); u++) { s += m[v * N + u]; n++; }
    raus[y * N + x] = s / n;
  }
  return raus;
}

let vorlagen: Vorlage[] | null = null;
function alleVorlagen(): Vorlage[] {
  if (vorlagen) return vorlagen;
  const aus = (zeichen: Zeichen, pfad: string, gefuellt = true): Vorlage => {
    const ringe = umrisse(pfad), k = kastenUm(ringe.flat());
    return { zeichen, b: (k.x2 - k.x1) / 10, h: (k.y2 - k.y1) / 10, maske: maske({ ...k, ringe, gefuellt, dicke: 0 }) };
  };
  vorlagen = [
    ...Object.entries(AUS_GLYPHEN).map(([g, z]) => aus(z, GLYPHEN[g as Glyph].pfad)),
    ...GEZEICHNET.map(([z, pfad, strich]) => aus(z, pfad, !strich)),
    ...VON_HAND.map(([zeichen, b, h, hex]) => ({
      zeichen, b, h, maske: Float32Array.from(hex.split(' ').flatMap((z) => [...parseInt(z, 16).toString(2).padStart(N, '0')].map(Number))),
    })),
  ];
  for (const v of vorlagen) v.maske = weich(v.maske);
  return vorlagen;
}

/** Die Form eines Kopfs, wie er ohne Überdeckung aussähe. */
export function kopfMaske(k: 'normal' | 'kreuz'): Float32Array {
  const ringe = umrisse(GLYPHEN[k].pfad);
  return maske({ ...kastenUm(ringe.flat()), ringe, gefuellt: true, dicke: 0 });
}

/** Der grösste Abstand, bei dem zwei Formen noch als dasselbe Zeichen gelten. */
const GRENZE = 0.36;
/** Welches Zeichen ist das? `g` ist der Abstand zweier Notenlinien. */
export function erkenne(form: Form, g: number, grenze = GRENZE, nur?: Zeichen['art']): { zeichen: Zeichen; abstand: number } | null {
  const [b, h] = [(form.x2 - form.x1) / g, (form.y2 - form.y1) / g];
  if (b > 5 || h > 6 || b < 0.15 || h < 0.15) return null;
  let bestes: { zeichen: Zeichen; abstand: number } | null = null;
  let m: Float32Array | null = null;
  for (const v of alleVorlagen()) {
    if (nur && v.zeichen.art !== nur) continue;
    const groesse = 0.5 * (Math.abs(Math.log(b / v.b)) + Math.abs(Math.log(h / v.h)));
    if (groesse >= (bestes?.abstand ?? grenze)) continue;
    m ??= weich(maske(form));
    let summe = 0;
    for (let i = 0; i < m.length; i++) summe += Math.abs(m[i] - v.maske[i]);
    const abstand = groesse + (1.25 * summe) / m.length;
    if (abstand < (bestes?.abstand ?? grenze)) bestes = { zeichen: v.zeichen, abstand };
  }
  return bestes;
}

const pause = (dauer: number): Zeichen => ({ art: 'pause', dauer });
/** Belegung der verbreiteten älteren Notenschriften (Sonata, Opus, Maestro, Reprise …). */
const ALT: Record<string, Zeichen> = {
  'œ': kopf('normal'), '˙': kopf('normal', 'halb'), 'w': kopf('normal', 'ganz'), '¿': kopf('kreuz'), 'À': kopf('kreuz'),
  'Œ': pause(48), '‰': pause(24), '≈': pause(12), '®': pause(6),
  'j': { art: 'fahne', anzahl: 1 }, 'J': { art: 'fahne', anzahl: 1 }, 'k': { art: 'fahne', anzahl: 2 }, 'K': { art: 'fahne', anzahl: 2 },
  '/': { art: 'schluessel' }, '>': { art: 'akzent' }, '^': { art: 'akzent' }, '%': { art: 'segno' },
};
const ALTE_SCHRIFT = /^(Reprise|Opus|Sonata|Petrucci|Maestro|Inkpen2|Helsinki|Engraver|Jazz|Broadway|Chaconne|Ash)(?!.*(Text|Chord|Script|Metronome|Special|Percussion))/i;
/** SMuFL: neuere Notenschriften (Bravura, Leland, Petaluma, Finale Maestro …) haben feste Nummern. */
const SMUFL: Record<number, Zeichen> = {
  0xe047: { art: 'segno' }, 0xe048: { art: 'coda' }, 0xe069: { art: 'schluessel' }, 0xe06a: { art: 'schluessel' },
  0xe0a2: kopf('normal', 'ganz'), 0xe0a3: kopf('normal', 'halb'), 0xe0a4: kopf('normal'),
  0xe0a7: kopf('kreuz', 'ganz'), 0xe0a8: kopf('kreuz', 'halb'), 0xe0a9: kopf('kreuz'),
  0xe0b1: kopf('kreuz-kreis', 'ganz'), 0xe0b2: kopf('kreuz-kreis', 'halb'), 0xe0b3: kopf('kreuz-kreis'),
  0xe0be: kopf('dreieck'), 0xe0bd: kopf('dreieck-leer'), 0xe0db: kopf('raute'), 0xe0dd: kopf('raute-leer'), 0xe0cf: kopf('schraeg'),
  0xe1e7: { art: 'punkt' }, 0xe240: { art: 'fahne', anzahl: 1 }, 0xe241: { art: 'fahne', anzahl: 1 }, 0xe242: { art: 'fahne', anzahl: 2 },
  0xe243: { art: 'fahne', anzahl: 2 }, 0xe244: { art: 'fahne', anzahl: 3 }, 0xe245: { art: 'fahne', anzahl: 3 },
  0xe4a0: { art: 'akzent' }, 0xe4a1: { art: 'akzent' }, 0xe4ac: { art: 'akzent' }, 0xe4ad: { art: 'akzent' },
  0xe4e3: pause(192), 0xe4e4: pause(96), 0xe4e5: pause(48), 0xe4e6: pause(24), 0xe4e7: pause(12), 0xe4e8: pause(6),
  0xe500: { art: 'faulenzer', takte: 1 }, 0xe501: { art: 'faulenzer', takte: 2 }, 0xe0f5: { art: 'klammer' }, 0xe0f6: { art: 'klammer' },
  0xe614: { art: 'offen' }, 0xe883: { art: 'ziffer', zahl: 3 }, 0xe5e7: { art: 'offen' },
};
for (let n = 0; n <= 9; n++) SMUFL[0xe080 + n] = { art: 'ziffer', zahl: n };

export const istNotenschrift = (schrift: string) => ALTE_SCHRIFT.test(schrift);

/** Ein Schriftzeichen, dessen Bedeutung feststeht, weil es aus einer Notenschrift kommt. */
export function ausSchrift(text: string, schrift: string): Zeichen | null {
  const smufl = SMUFL[text.codePointAt(0) ?? 0];
  if (smufl) return smufl;
  if (!ALTE_SCHRIFT.test(schrift)) return null;
  return ALT[text] ?? (/^\d$/.test(text) ? { art: 'ziffer', zahl: Number(text) } : null);
}
