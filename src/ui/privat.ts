import { alsSchluessel, leiteAb, oeffne, type Inhalt, type Tresor } from '../lib/tresor.ts';
import { speicher } from './speicher.ts';

/** Gemerkt wird nur der abgeleitete Schlüssel, nie das Passwort. */
interface Gemerkt { salz: string; schluessel: CryptoKey }
export class PasswortFalsch extends Error {}

const fach = speicher('drum-notebook', 'schluessel');

async function holeTresor(): Promise<Tresor> {
  const r = await fetch('./privat.json', { cache: 'no-cache' });
  if (r.status === 404) throw new Error('Auf dieser Seite sind noch keine verschlüsselten Noten hinterlegt.');
  if (!r.ok) throw new Error(`Die Noten lassen sich nicht laden (Fehler ${r.status}).`);
  return r.json();
}

/** Beim Start: öffnet die Noten, wenn dieses Gerät schon entsperrt wurde. */
export async function oeffneGemerkt(): Promise<Inhalt | null> {
  const gemerkt = await fach<Gemerkt | undefined>('readonly', (s) => s.get('noten'));
  if (!gemerkt) return null;
  const tresor = await holeTresor();
  if (tresor.salz !== gemerkt.salz) throw new PasswortFalsch('Das Passwort wurde geändert. Entsperr die Noten neu.');
  return oeffne(tresor, gemerkt.schluessel);
}

export async function entsperre(passwort: string): Promise<Inhalt> {
  const tresor = await holeTresor();
  const schluessel = await alsSchluessel(await leiteAb(passwort, tresor.salz, tresor.runden));
  const inhalt = await oeffne(tresor, schluessel).catch(() => { throw new PasswortFalsch('Das Passwort stimmt nicht.'); });
  await fach('readwrite', (s) => s.put({ salz: tresor.salz, schluessel } satisfies Gemerkt, 'noten'));
  // Bittet den Browser, die Daten nicht von sich aus wegzuräumen.
  void navigator.storage?.persist?.();
  return inhalt;
}
export const vergiss = () => fach('readwrite', (s) => s.delete('noten'));
