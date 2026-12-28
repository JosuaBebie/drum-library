import type { Eintrag } from './pfade.ts';

/**
 * Die eigene Library, verschlüsselt für die öffentliche Seite. Aus dem Passwort entsteht mit PBKDF2 ein Schlüssel, damit
 * verschlüsselt AES-GCM. GCM merkt auch, wenn das Passwort falsch ist oder die Datei verändert wurde.
 */
export interface Tresor { v: 1; salz: string; runden: number; iv: string; daten: string }
export interface Inhalt { baum: Eintrag[]; beats: Record<string, unknown> }

export const RUNDEN = 1_000_000;
/** Die Datei ist öffentlich, Passwörter lassen sich also in Ruhe durchprobieren. Darum muss es lang sein. */
export const MINDESTLAENGE = 16;

export const alsBase64 = (b: Uint8Array) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(''));
export const ausBase64 = (t: string) => Uint8Array.from(atob(t), (z) => z.charCodeAt(0));
export const zufall = (laenge: number) => crypto.getRandomValues(new Uint8Array(laenge));
/** Überzählige Leerschläge und verschieden kodierte Umlaute sollen niemanden aussperren. */
export const normal = (passwort: string) => passwort.normalize('NFKC').trim().replace(/\s+/g, ' ');

export async function leiteAb(passwort: string, salz: string, runden: number): Promise<Uint8Array<ArrayBuffer>> {
  const roh = await crypto.subtle.importKey('raw', new TextEncoder().encode(normal(passwort)), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: ausBase64(salz), iterations: runden }, roh, 256));
}
/** Nicht auslesbar: Auch wer an den Speicher des Browsers kommt, erhält nur ein Handle. */
export const alsSchluessel = (roh: Uint8Array<ArrayBuffer>) => crypto.subtle.importKey('raw', roh, 'AES-GCM', false, ['encrypt', 'decrypt']);

const durch = async (daten: Uint8Array<ArrayBuffer>, strom: CompressionStream | DecompressionStream) =>
  new Uint8Array(await new Response(new Blob([daten]).stream().pipeThrough(strom)).arrayBuffer());

export async function verschliesse(inhalt: Inhalt, schluessel: CryptoKey, salz: string, runden = RUNDEN): Promise<Tresor> {
  const iv = zufall(12);
  const gepackt = await durch(new TextEncoder().encode(JSON.stringify(inhalt)), new CompressionStream('gzip'));
  const daten = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, schluessel, gepackt));
  return { v: 1, salz, runden, iv: alsBase64(iv), daten: alsBase64(daten) };
}

/** Wirft, wenn der Schlüssel nicht passt. */
export async function oeffne(tresor: Tresor, schluessel: CryptoKey): Promise<Inhalt> {
  const gepackt = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: ausBase64(tresor.iv) }, schluessel, ausBase64(tresor.daten)));
  return JSON.parse(new TextDecoder().decode(await durch(gepackt, new DecompressionStream('gzip'))));
}
