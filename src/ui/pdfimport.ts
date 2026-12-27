import type { Beat, Key } from '../lib/modell.ts';
import type { Bild } from '../lib/bildlesen.ts';
import type { Seite } from '../lib/pdflesen.ts';

export interface Import {
  beat: Beat;
  unsicher: number[];
  neu: string[];
  ausBild: boolean;
  /** Das PDF kommt aus dem Drum Notebook und bringt die Noten fertig mit. */
  eigenes: boolean;
  titel: string; interpret: string; drummer: string; transcriber: string; tempo: number | null;
}

const atme = () => new Promise((r) => setTimeout(r));

export async function pdfjsLaden() {
  const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  return pdfjs;
}

function ausLeinwand(c: HTMLCanvasElement): Bild {
  const { data } = c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, c.width, c.height);
  const grau = new Uint8Array(c.width * c.height);
  for (let i = 0; i < grau.length; i++) grau[i] = 0.3 * data[4 * i] + 0.59 * data[4 * i + 1] + 0.11 * data[4 * i + 2];
  return { breite: c.width, hoehe: c.height, grau };
}
const leinwand = (breite: number, hoehe: number) => {
  const c = Object.assign(document.createElement('canvas'), { width: Math.round(breite), height: Math.round(hoehe) });
  const x = c.getContext('2d', { willReadFrequently: true })!;
  x.fillStyle = '#fff';
  x.fillRect(0, 0, c.width, c.height);
  return c;
};
const BREITE = 2400;

/** Liest eine PDF- oder Bilddatei ein. Gibt null zurück, wenn keine Noten darin stehen. */
export async function liesDatei(datei: Blob, key: Key, stand: (text: string) => void): Promise<Import | null> {
  const { liesNoten } = await import('../lib/einlesen.ts');
  let seiten: (Seite | null)[], bild: (nr: number) => Promise<Bild>, fertig = async () => {};

  if (datei.type.startsWith('image/')) {
    const foto = await createImageBitmap(datei);
    seiten = [null];
    bild = async () => {
      const mal = Math.min(1, 3000 / Math.max(foto.width, foto.height));
      const c = leinwand(foto.width * mal, foto.height * mal);
      c.getContext('2d')!.drawImage(foto, 0, 0, c.width, c.height);
      return ausLeinwand(c);
    };
  } else {
    const [pdfjs, { liesAnhang, liesPdf }] = await Promise.all([pdfjsLaden(), import('../lib/pdflesen.ts')]);
    const oeffne = async (o: object) => pdfjs.getDocument({ data: new Uint8Array(await datei.arrayBuffer()), ...o });
    // So liefert pdf.js die Umrisse aller Schriftzeichen mit.
    const auftrag = await oeffne({ disableFontFace: true, fontExtraProperties: true });
    const pdf = await auftrag.promise;
    fertig = () => auftrag.destroy();
    const eigenes = await liesAnhang(pdf).catch((e) => { console.warn('Anhang nicht lesbar, lese die Noten vom Blatt', e); return null; });
    if (eigenes) {
      await fertig();
      const { song } = eigenes;
      return { beat: eigenes, unsicher: [], neu: [], ausBild: false, eigenes: true, titel: eigenes.titel, interpret: song?.interpret ?? '', drummer: song?.drummer ?? '', transcriber: song?.transcriber ?? '', tempo: song?.tempo ?? null };
    }
    seiten = await liesPdf(pdf, pdfjs);
    bild = async (nr) => {
      const seite = await pdf.getPage(nr + 1);
      const viewport = seite.getViewport({ scale: BREITE / seite.getViewport({ scale: 1 }).width });
      const c = leinwand(viewport.width, viewport.height);
      await seite.render({ canvas: c, viewport }).promise;
      return ausLeinwand(c);
    };
  }
  try {
    const e = await liesNoten(seiten, bild, key, async (nr) => { stand(`Lese Seite ${nr + 1} von ${seiten.length} als Bild …`); await atme(); });
    return e && { beat: e.beat, unsicher: e.unsicher, neu: e.neu.map((i) => i.name), ausBild: e.ausBild, eigenes: false, titel: e.titel, interpret: e.interpret, drummer: e.drummer, transcriber: '', tempo: e.tempo ?? null };
  } finally { await fertig(); }
}
