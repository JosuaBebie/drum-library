import { chmod, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { alsBase64, alsSchluessel, ausBase64, leiteAb, oeffne, RUNDEN, verschliesse, zufall, type Tresor } from '../src/lib/tresor.ts';
import type { Library } from './dateien.ts';

/** Aus dem Passwort abgeleitet, nie das Passwort selbst. `.env*` ist nicht in Git, und Vite gibt es nicht heraus. */
const DATEI = '.env.noten';
export const TRESOR = '_privat.json';
interface Gemerkt { salz: string; runden: number; schluessel: string }

const lese = async <T>(datei: string): Promise<T | null> => {
  try { return JSON.parse(await readFile(datei, 'utf8')); }
  catch (e) {
    if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
    throw e;
  }
};

export const hatPasswort = async (projekt: string) => (await lese<Gemerkt>(path.join(projekt, DATEI))) !== null;

export async function setzePasswort(projekt: string, passwort: string, runden = RUNDEN) {
  const salz = alsBase64(zufall(16));
  const schluessel = alsBase64(await leiteAb(passwort, salz, runden));
  const datei = path.join(projekt, DATEI);
  await writeFile(datei, `${JSON.stringify({ salz, runden, schluessel } satisfies Gemerkt)}\n`, { mode: 0o600 });
  await chmod(datei, 0o600);
}

/** Schreibt die verschlüsselte Library neu, aber nur, wenn sich etwas geändert hat. */
export async function schreibeTresor(projekt: string, lib: Library): Promise<'fehlt' | 'gleich' | 'neu'> {
  const gemerkt = await lese<Gemerkt>(path.join(projekt, DATEI));
  if (!gemerkt) return 'fehlt';
  const ziel = path.join(projekt, 'library', TRESOR);
  const schluessel = await alsSchluessel(ausBase64(gemerkt.schluessel));
  const inhalt = await lib.inhalt();
  const alt = await lese<Tresor>(ziel);
  if (alt?.salz === gemerkt.salz && JSON.stringify(await oeffne(alt, schluessel).catch(() => null)) === JSON.stringify(inhalt)) return 'gleich';
  await writeFile(ziel, `${JSON.stringify(await verschliesse(inhalt, schluessel, gemerkt.salz, gemerkt.runden))}\n`);
  return 'neu';
}
