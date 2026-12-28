import { alsSchluessel, leiteAb, oeffne, type Inhalt, type Tresor } from '../lib/tresor.ts';

/** Gemerkt wird nur der abgeleitete Schlüssel, nie das Passwort. */
interface Gemerkt { salz: string; schluessel: CryptoKey }
export class PasswortFalsch extends Error {}

function speicher<T>(modus: IDBTransactionMode, tue: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return new Promise((ja, nein) => {
    const auf = indexedDB.open('drum-notebook', 1);
    auf.onupgradeneeded = () => auf.result.createObjectStore('schluessel');
    auf.onerror = () => nein(auf.error);
    auf.onsuccess = () => {
      const db = auf.result, vorgang = db.transaction('schluessel', modus), frage = tue(vorgang.objectStore('schluessel'));
      vorgang.oncomplete = () => { db.close(); ja(frage.result); };
      vorgang.onerror = vorgang.onabort = () => { db.close(); nein(vorgang.error); };
    };
  });
}

async function holeTresor(): Promise<Tresor> {
  const r = await fetch('./privat.json', { cache: 'no-cache' });
  if (r.status === 404) throw new Error('Auf dieser Seite sind noch keine verschlüsselten Noten hinterlegt.');
  if (!r.ok) throw new Error(`Die Noten lassen sich nicht laden (Fehler ${r.status}).`);
  return r.json();
}

/** Beim Start: öffnet die Noten, wenn dieses Gerät schon entsperrt wurde. */
export async function oeffneGemerkt(): Promise<Inhalt | null> {
  const gemerkt = await speicher<Gemerkt | undefined>('readonly', (s) => s.get('noten'));
  if (!gemerkt) return null;
  const tresor = await holeTresor();
  if (tresor.salz !== gemerkt.salz) throw new PasswortFalsch('Das Passwort wurde geändert. Entsperr die Noten neu.');
  return oeffne(tresor, gemerkt.schluessel);
}

export async function entsperre(passwort: string): Promise<Inhalt> {
  const tresor = await holeTresor();
  const schluessel = await alsSchluessel(await leiteAb(passwort, tresor.salz, tresor.runden));
  const inhalt = await oeffne(tresor, schluessel).catch(() => { throw new PasswortFalsch('Das Passwort stimmt nicht.'); });
  await speicher('readwrite', (s) => s.put({ salz: tresor.salz, schluessel } satisfies Gemerkt, 'noten'));
  // Bittet den Browser, die Daten nicht von sich aus wegzuräumen.
  void navigator.storage?.persist?.();
  return inhalt;
}
export const vergiss = () => speicher('readwrite', (s) => s.delete('noten'));
