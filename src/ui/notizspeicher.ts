import type { Blatt } from '../lib/blatt.ts';
import { schreibeBeat, type Beat } from '../lib/modell.ts';
import { aehnlichkeit, aktualisiere, felder, fuegeZusammen, istAlt, leer, leseSicherung, schreibeSicherung, taktspuren, uebernimm, type Alt, type Notizen } from '../lib/notizen.ts';
import { speicher } from './speicher.ts';
import { finde } from './zustand.svelte.ts';

/** Notizen liegen nur auf diesem Gerät, pro Song unter seinem Pfad. */
const fach = speicher('drum-notebook-notizen', 'songs');

export async function alleNotizen(): Promise<Map<string, Notizen | Alt>> {
  const [pfade, werte] = await Promise.all([fach('readonly', (s) => s.getAllKeys()), fach<(Notizen | Alt)[]>('readonly', (s) => s.getAll())]);
  return new Map(pfade.map((p, i) => [String(p), werte[i]]));
}
export async function merkeNotizen(pfad: string, n: Notizen | Alt) {
  if ((istAlt(n) ? n.striche : n.notizen).length) await fach('readwrite', (s) => s.put(n, pfad)); else await fach('readwrite', (s) => s.delete(pfad));
}
/** Bittet den Browser, die Notizen nicht von sich aus wegzuräumen. */
export const behalte = () => void navigator.storage?.persist?.();

/** Die Notizen dieser Songs, angepasst an ihren heutigen Stand. */
export async function ladeNotizen(songs: { pfad: string; seiten: Blatt[]; beat: Beat }[]): Promise<Notizen[]> {
  const alle = await alleNotizen();
  const raus: Notizen[] = [];
  for (const { pfad, seiten, beat } of songs) {
    const spuren = taktspuren(beat), roh = schreibeBeat(beat);
    let von = pfad, da = alle.get(pfad);
    if (!da) {
      // Umbenannt oder verschoben: Den alten Pfad gibt es nicht mehr, die Takte sind aber noch dieselben.
      for (const [p, n] of alle) if (!finde(p) && aehnlichkeit(istAlt(n) ? n.takte : n.spuren, spuren) >= 0.9) [von, da] = [p, n];
    }
    if (!da) { raus.push(leer(roh, spuren)); continue; }
    const f = felder(seiten);
    const neu = istAlt(da) ? uebernimm(da, roh, spuren, f) : aktualisiere(da, roh, spuren, f);
    raus.push(neu);
    if (von !== pfad || JSON.stringify(neu) !== JSON.stringify(da)) {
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
  // Erst alles zusammenfügen, dann schreiben: Geht etwas nicht, bleibt alles, wie es war.
  const neu = songs.map(([pfad, n]) => [pfad, fuegeZusammen(alle.get(pfad), n)] as const);
  for (const [pfad, n] of neu) await merkeNotizen(pfad, n);
  behalte();
  return songs.length;
}
