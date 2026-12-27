import type { Beat } from '../lib/modell.ts';
import { saubererName } from '../lib/pfade.ts';
import { melde } from './zustand.svelte.ts';

/** Setzt den Song auf A4 und lädt ihn als PDF herunter. Die PDF-Teile werden erst hier geladen, sie sind gross. */
export async function exportiere(beat: Beat) {
  try {
    const [{ songPdf }, ...dateien] = await Promise.all([
      import('../lib/pdfexport.ts'),
      ...[
        import('@fontsource/overpass/files/overpass-latin-400-normal.woff2?url'),
        import('@fontsource/overpass/files/overpass-latin-ext-400-normal.woff2?url'),
        import('@fontsource/overpass/files/overpass-latin-700-normal.woff2?url'),
        import('@fontsource/overpass/files/overpass-latin-ext-700-normal.woff2?url'),
        import('@fontsource/syne/files/syne-latin-700-normal.woff2?url'),
        import('@fontsource/syne/files/syne-latin-ext-700-normal.woff2?url'),
        import('@fontsource/syne/files/syne-latin-500-normal.woff2?url'),
        import('@fontsource/syne/files/syne-latin-ext-500-normal.woff2?url'),
      ],
    ]);
    const s = await Promise.all(dateien.map(async (m) => {
      const antwort = await fetch(m.default);
      if (!antwort.ok) throw new Error(`Schrift nicht gefunden (${antwort.status})`);
      return new Uint8Array(await antwort.arrayBuffer());
    }));
    const pdf = await songPdf(beat, { normal: s.slice(0, 2), fett: s.slice(2, 4), titel: s.slice(4, 6), interpret: s.slice(6, 8) });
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
