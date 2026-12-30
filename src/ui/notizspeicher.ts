import { aehnlichkeit, fuegeZusammen, gleicheAb, leseSicherung, schreibeSicherung, type Notizen } from '../lib/notizen.ts';
import { speicher } from './speicher.ts';
import { finde } from './zustand.svelte.ts';

/** Notizen liegen nur auf diesem Gerät, pro Song unter seinem Pfad. */
const fach = speicher('drum-notebook-notizen', 'songs');

export async function alleNotizen(): Promise<Map<string, Notizen>> {
  const [pfade, werte] = await Promise.all([fach('readonly', (s) => s.getAllKeys()), fach<Notizen[]>('readonly', (s) => s.getAll())]);
  return new Map(pfade.map((p, i) => [String(p), werte[i]]));
}
export async function merkeNotizen(pfad: string, n: Notizen) {
  if (n.striche.length) await fach('readwrite', (s) => s.put(n, pfad)); else await fach('readwrite', (s) => s.delete(pfad));
}
/** Bittet den Browser, die Notizen nicht von sich aus wegzuräumen. */
export const behalte = () => void navigator.storage?.persist?.();

/** Die Notizen dieser Songs, angepasst an ihren heutigen Stand. */
export async function ladeNotizen(songs: { pfad: string; spuren: string[] }[]): Promise<Notizen[]> {
  const alle = await alleNotizen();
  const raus: Notizen[] = [];
  for (const { pfad, spuren } of songs) {
    let von = pfad, da = alle.get(pfad);
    if (!da) {
      // Umbenannt oder verschoben: Den alten Pfad gibt es nicht mehr, die Takte sind aber noch dieselben.
      for (const [p, n] of alle) if (!finde(p) && aehnlichkeit(n.takte, spuren) >= 0.9) [von, da] = [p, n];
    }
    const neu = da ? gleicheAb(da, spuren) : { takte: spuren, striche: [] };
    raus.push(neu);
    if (da && (von !== pfad || neu.takte !== da.takte)) {
      await merkeNotizen(pfad, neu);
      if (von !== pfad) { await fach('readwrite', (s) => s.delete(von)); alle.delete(von); }
    }
  }
  return raus;
}

export const sicherung = async () => schreibeSicherung(Object.fromEntries(await alleNotizen()));
/** Gibt zurück, zu wie vielen Songs Notizen in der Datei waren. */
export async function spieleEin(text: string): Promise<number> {
  const songs = Object.entries(leseSicherung(text)), alle = await alleNotizen();
  for (const [pfad, n] of songs) await merkeNotizen(pfad, fuegeZusammen(alle.get(pfad), n));
  behalte();
  return songs.length;
}
