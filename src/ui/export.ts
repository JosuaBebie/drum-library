import type { Beat } from '../lib/modell.ts';
import { saubererName } from '../lib/pfade.ts';
import { melde, zustand } from './zustand.svelte.ts';

/** Setzt den Song auf A4 und lädt ihn als PDF herunter. Die PDF-Teile werden erst hier geladen, sie sind gross. */
export async function exportiere(beat: Beat) {
  try {
    const wahl = { ...zustand.schriften };
    const [{ songPdf }, schriften] = await Promise.all([import('../lib/pdfexport.ts'), import('./schriftdateien.ts').then((m) => m.ladeSchriften(wahl))]);
    const pdf = await songPdf(beat, schriften, wahl);
    const adresse = URL.createObjectURL(new Blob([pdf as BlobPart], { type: 'application/pdf' }));
    const a4 = Object.assign(document.createElement('a'), { href: adresse, download: `${saubererName(`${beat.titel} - ${beat.song!.interpret}`)}.pdf` });
    a4.click();
    setTimeout(() => URL.revokeObjectURL(adresse), 60_000);
    melde('PDF exportiert');
  } catch (e) {
    console.error(e);
    melde(`Der Export ging nicht: ${(e as Error).message}`, true);
  }
}
