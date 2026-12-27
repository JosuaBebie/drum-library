// Die Schriften für Titel und Interpret. Alle liegen der App bei, darum sehen Vorschau, Webseite und PDF auf jedem
// Gerät gleich aus. Schriften vom Gerät könnten das nicht: Dem Browser und dem PDF fehlt dort die Schriftdatei.

export interface SongSchrift {
  name: string;
  familie: string;
  /** Strichstärke für Titel und Interpret. */
  titel: number;
  interpret: number;
  /** Schmale Schriften dürfen grösser sein, damit sie gleich kräftig wirken. */
  mass: number;
  /** Geschätzte Breite pro Zeichen im Titel, 1 = Schriftgrösse. */
  breite: number;
}

/** Schlüssel = Name des Pakets bei @fontsource. */
export const SCHRIFTEN = {
  archivo: { name: 'Archivo', familie: 'Archivo', titel: 800, interpret: 500, mass: 1, breite: 0.6 },
  overpass: { name: 'Overpass', familie: 'Overpass', titel: 800, interpret: 400, mass: 1, breite: 0.58 },
  oswald: { name: 'Oswald', familie: 'Oswald', titel: 600, interpret: 400, mass: 1.05, breite: 0.49 },
  'bebas-neue': { name: 'Bebas Neue', familie: 'Bebas Neue', titel: 400, interpret: 400, mass: 1.3, breite: 0.41 },
  'playfair-display': { name: 'Playfair Display', familie: 'Playfair Display', titel: 700, interpret: 400, mass: 1.05, breite: 0.56 },
  'special-elite': { name: 'Special Elite', familie: 'Special Elite', titel: 400, interpret: 400, mass: 1, breite: 0.6 },
  kalam: { name: 'Kalam', familie: 'Kalam', titel: 700, interpret: 400, mass: 1.1, breite: 0.55 },
  syne: { name: 'Syne', familie: 'Syne', titel: 700, interpret: 500, mass: 1, breite: 0.66 },
} satisfies Record<string, SongSchrift>;
export type SchriftId = keyof typeof SCHRIFTEN;
export const SCHRIFT_IDS = Object.keys(SCHRIFTEN) as SchriftId[];

export interface Einstellungen { titel: SchriftId; interpret: SchriftId }
export const STANDARD: Einstellungen = { titel: 'archivo', interpret: 'archivo' };
/** Liegt in library/, damit die Webseite dieselben Schriften zeigt. */
export const EINSTELLUNGEN = 'einstellungen.json';

export function leseEinstellungen(daten: unknown): Einstellungen {
  const d = daten as Partial<Einstellungen> | null;
  for (const teil of ['titel', 'interpret'] as const) {
    if (!d || !Object.hasOwn(SCHRIFTEN, d[teil] ?? '')) throw new Error(`Unbekannte Schrift für ${teil}`);
  }
  return { titel: d!.titel!, interpret: d!.interpret! };
}
