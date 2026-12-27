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

export const gleicheTaktart = (a: Taktart, b: Taktart) => a[0] === b[0] && a[1] === b[1];

/** Länge einer Zählzeit: Viertel, bei 3/8, 6/8, 9/8, 12/8 die punktierte Viertel. */
export const zaehlzeit = ([z, n]: Taktart) => (n === 8 && z % 3 === 0 ? 72 : 48);

export const istTriolisch = (dauer: number) => dauer % 3 !== 0;

/** Nur was länger als eine Zählzeit ist, wird als Wunsch gespeichert. Alles andere ergibt sich aus den Schlägen. */
export const wunschLaenge = (dauer: number, taktart: Taktart) =>
  (dauer > zaehlzeit(taktart) && DAUERN.has(dauer) && !istTriolisch(dauer) ? dauer : undefined);

/** Wie eine Dauer geschrieben wird: Notenwert, Punkt, Triole. */
export function schreibweise(dauer: number) {
  if (istTriolisch(dauer)) return { wert: dauer * 1.5, punkt: false, triole: true };
  const punkt = !(GRUNDWERTE as readonly number[]).includes(dauer);
  return { wert: punkt ? (dauer * 2) / 3 : dauer, punkt, triole: false };
}

/** Zählzahl an einer Stelle: 1 e + a, bei Achteltriolen 1 + a. Ohne eigene Silbe (32tel, Vierteltriolen) ein Punkt. */
export function zaehlsilbe(taktart: Taktart, start: number, triolen = true): string {
  const schlag = GANZE / taktart[1];
  const rest = start % schlag;
  if (rest === 0) return String(start / schlag + 1);
  const triolisch: Record<number, string> = triolen ? { 4: '+', 8: 'a' } : {};
  return ({ 3: 'e', 6: '+', 9: 'a', ...triolisch } as Record<number, string>)[(rest * 12) / schlag] ?? '·';
}

/**
 * Zählzahlen für einen Takt im Abstand `schritt`: 1 + 2 + in Achteln, 1 e + a in 16teln, 1 + a in Achteltriolen.
 * Was dazwischen liegt (32tel, Vierteltriolen), hat keine eigene Silbe und bekommt einen Punkt.
 */
export function zaehlung(taktart: Taktart, schritt: number): { start: number; text: string }[] {
  const ergebnis = [];
  for (let start = 0; start < taktLaenge(taktart); start += schritt) ergebnis.push({ start, text: zaehlsilbe(taktart, start, schritt * 3 === GANZE / taktart[1]) });
  return ergebnis;
}

/** Die längste schreibbare Dauer, die in `platz` passt (0, wenn nichts passt). */
export function kuerze(dauer: number, platz: number): number {
  if (dauer <= platz) return dauer;
  if (DAUERN.has(platz)) return platz;
  // Gerade bleibt gerade und Triole bleibt Triole, solange es geht.
  const passend = [...DAUERN].filter((d) => d <= platz).sort((a, b) => b - a);
  return passend.find((d) => istTriolisch(d) === istTriolisch(dauer)) ?? passend[0] ?? 0;
}
