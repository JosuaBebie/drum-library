import { SCHRIFTEN, type Einstellungen } from '../lib/schriften.ts';
import type { Schriften } from '../lib/pdfexport.ts';

// Die Schriftdateien für den PDF-Export. Vite macht daraus Adressen, geladen wird erst beim Export.
const DATEIEN = import.meta.glob<string>([
  '/node_modules/@fontsource/archivo/files/archivo-latin{,-ext}-{500,800}-normal.woff2',
  '/node_modules/@fontsource/overpass/files/overpass-latin{,-ext}-{400,700,800}-normal.woff2',
  '/node_modules/@fontsource/oswald/files/oswald-latin{,-ext}-{400,600}-normal.woff2',
  '/node_modules/@fontsource/bebas-neue/files/bebas-neue-latin{,-ext}-400-normal.woff2',
  '/node_modules/@fontsource/playfair-display/files/playfair-display-latin{,-ext}-{400,700}-normal.woff2',
  '/node_modules/@fontsource/special-elite/files/special-elite-latin-400-normal.woff2',
  '/node_modules/@fontsource/kalam/files/kalam-latin{,-ext}-{400,700}-normal.woff2',
  '/node_modules/@fontsource/syne/files/syne-latin{,-ext}-{500,700}-normal.woff2',
], { query: '?url', import: 'default', eager: true, exhaustive: true });

async function lade(paket: string, dicke: number): Promise<Uint8Array[]> {
  const adressen = ['latin', 'latin-ext'].map((teil) => DATEIEN[`/node_modules/@fontsource/${paket}/files/${paket}-${teil}-${dicke}-normal.woff2`]).filter(Boolean);
  if (!adressen.length) throw new Error(`Schrift ${paket} fehlt`);
  return Promise.all(adressen.map(async (a) => {
    const antwort = await fetch(a);
    if (!antwort.ok) throw new Error(`Schrift nicht gefunden (${antwort.status})`);
    return new Uint8Array(await antwort.arrayBuffer());
  }));
}

export async function ladeSchriften(wahl: Einstellungen): Promise<Schriften> {
  const [normal, fett, titel, interpret] = await Promise.all([
    lade('overpass', 400), lade('overpass', 700),
    lade(wahl.titel, SCHRIFTEN[wahl.titel].titel), lade(wahl.interpret, SCHRIFTEN[wahl.interpret].interpret),
  ]);
  // Fehlt einer Schrift ein Zeichen, springt Overpass ein.
  return { normal, fett, titel: [...titel, ...fett], interpret: [...interpret, ...normal] };
}
