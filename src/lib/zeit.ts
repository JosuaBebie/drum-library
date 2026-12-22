// Zeit in Ticks: 192 Ticks = eine ganze Note. So sind 32tel (6), punktierte 32tel (9) und
// 32tel-Triolen (4) alle ganzzahlig. In den Dateien stehen Brüche ("3/16").
export const GANZE = 192;

export const GRUNDWERTE = [192, 96, 48, 24, 12, 6] as const;
const PUNKTIERT = GRUNDWERTE.map((w) => w * 1.5);
const TRIOLISCH = GRUNDWERTE.map((w) => (w * 2) / 3);
/** Alle Dauern, die sich mit einer einzigen Note schreiben lassen. */
export const DAUERN = new Set([...GRUNDWERTE, ...PUNKTIERT, ...TRIOLISCH]);
export const KUERZESTE = 4;

export type Taktart = [zaehler: number, nenner: number];

export function ausBruch(text: string): number {
  const m = /^(\d+)(?:\/(\d+))?$/.exec(text);
  const ticks = m ? (Number(m[1]) * GANZE) / Number(m[2] ?? 1) : NaN;
  if (!Number.isInteger(ticks)) throw new Error(`«${text}» ist kein gültiger Bruch einer ganzen Note`);
  return ticks;
}

export function alsBruch(ticks: number): string {
  if (ticks === 0) return '0';
  let a = ticks, b = GANZE;
  while (b) [a, b] = [b, a % b];
  return `${ticks / a}/${GANZE / a}`;
}

export const taktLaenge = ([z, n]: Taktart) => (z * GANZE) / n;

/** Länge einer Zählzeit: Viertel, bei 3/8, 6/8, 9/8, 12/8 die punktierte Viertel. */
export const zaehlzeit = ([z, n]: Taktart) => (n === 8 && z % 3 === 0 ? 72 : 48);

export const istTriolisch = (dauer: number) => dauer % 3 !== 0;

/** Wie eine Dauer geschrieben wird: Notenwert, Punkt, Triole. */
export function schreibweise(dauer: number) {
  if (istTriolisch(dauer)) return { wert: dauer * 1.5, punkt: false, triole: true };
  const punkt = !(GRUNDWERTE as readonly number[]).includes(dauer);
  return { wert: punkt ? (dauer * 2) / 3 : dauer, punkt, triole: false };
}

/** Die längste schreibbare Dauer, die in `platz` passt (0, wenn nichts passt). */
export function kuerze(dauer: number, platz: number): number {
  if (dauer <= platz) return dauer;
  if (DAUERN.has(platz)) return platz;
  // Gerade bleibt gerade und Triole bleibt Triole, solange es geht.
  const passend = [...DAUERN].filter((d) => d <= platz).sort((a, b) => b - a);
  return passend.find((d) => istTriolisch(d) === istTriolisch(dauer)) ?? passend[0] ?? 0;
}
