import { ANHANG, leseBeat, type Beat } from './modell.ts';
import type { Zeichen } from './notenformen.ts';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';

// Holt aus einer PDF-Seite alles, was für Noten zählt: Flächen, Linien, Formen und Schriftzeichen.
// Masse in Punkt, y wächst nach unten.

export type Punkt = [x: number, y: number];
export interface Kasten { x1: number; y1: number; x2: number; y2: number }
/** Ein gefülltes oder gezeichnetes Stück. ringe sind geschlossene Umrisse, Kurven sind in Strecken zerlegt. */
export interface Form extends Kasten { ringe: Punkt[][]; gefuellt: boolean; dicke: number; zeichen?: string; schrift?: string;
  /** Fertiges Raster, wenn die Form aus einem Bild stammt. */
  maske?: Float32Array; /** Schon beim Zerlegen des Bildes erkannt. */ erkannt?: Zeichen }
/** Ein Schriftzeichen an seinem Ort, y ist die Grundlinie. */
export interface Buchstabe { text: string; x: number; y: number; breite: number; groesse: number; schrift: string }
export interface Seite { breite: number; hoehe: number; formen: Form[]; buchstaben: Buchstabe[]; bilder: number }

type Matrix = number[];
const mal = (m: Matrix, n: Matrix): Matrix => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const punkt = (m: Matrix, x: number, y: number): Punkt => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

export function kastenUm(punkte: Punkt[]): Kasten {
  const k = { x1: Infinity, y1: Infinity, x2: -Infinity, y2: -Infinity };
  for (const [x, y] of punkte) { k.x1 = Math.min(k.x1, x); k.y1 = Math.min(k.y1, y); k.x2 = Math.max(k.x2, x); k.y2 = Math.max(k.y2, y); }
  return k;
}

/** Pfad von pdf.js: 0 = Anfang, 1 = Strecke, 2 = Kurve, 3 = quadratische Kurve, 4 = schliessen. */
function ringe(daten: ArrayLike<number>, m: Matrix): Punkt[][] {
  const raus: Punkt[][] = [];
  let [x, y] = [0, 0];
  const dazu = (a: number, b: number) => { raus.at(-1)?.push(punkt(m, a, b)); [x, y] = [a, b]; };
  for (let i = 0; i < daten.length;) {
    const d = (k: number) => daten[i + k];
    switch (daten[i]) {
      case 0: raus.push([]); dazu(d(1), d(2)); i += 3; break;
      case 1: dazu(d(1), d(2)); i += 3; break;
      case 2: {
        const [x0, y0] = [x, y], p = [1, 2, 3, 4, 5, 6].map(d);
        for (let s = 1; s <= 6; s++) {
          const t = s / 6, u = 1 - t;
          dazu(u ** 3 * x0 + 3 * u * u * t * p[0] + 3 * u * t * t * p[2] + t ** 3 * p[4], u ** 3 * y0 + 3 * u * u * t * p[1] + 3 * u * t * t * p[3] + t ** 3 * p[5]);
        }
        i += 7; break;
      }
      case 3: {
        const [x0, y0] = [x, y], p = [1, 2, 3, 4].map(d);
        for (let s = 1; s <= 5; s++) {
          const t = s / 5, u = 1 - t;
          dazu(u * u * x0 + 2 * u * t * p[0] + t * t * p[2], u * u * y0 + 2 * u * t * p[1] + t * t * p[3]);
        }
        i += 5; break;
      }
      case 4: i += 1; break;
      default: return raus;
    }
  }
  return raus.filter((r) => r.length > 1);
}

type Pdfjs = Pick<typeof import('pdfjs-dist'), 'OPS'>;

export async function liesSeite(seite: PDFPageProxy, { OPS }: Pdfjs): Promise<Seite> {
  const { fnArray, argsArray } = await seite.getOperatorList();
  const sicht = seite.getViewport({ scale: 1 });
  const formen: Form[] = [], buchstaben: Buchstabe[] = [];
  let bilder = 0;
  let z = { m: sicht.transform as Matrix, dicke: 1, schrift: '', groesse: 1, richtung: 1, abstand: 0, wort: 0, streckung: 1, hoch: 0, leise: false };
  const stapel: (typeof z)[] = [];
  let tm: Matrix = [1, 0, 0, 1, 0, 0], zeile = tm, durchschuss = 0;
  const lege = (r: Punkt[][], gefuellt: boolean, dicke: number, mehr: Partial<Form> = {}) => {
    if (r.length) formen.push({ ...kastenUm(r.flat()), ringe: r, gefuellt, dicke, ...mehr });
  };
  const neueZeile = (x: number, y: number) => { zeile = mal(zeile, [1, 0, 0, 1, x, y]); tm = zeile; };

  const schreibe = (zeichen: unknown[]) => {
    const font = seite.commonObjs.get(z.schrift) as { name: string; fontMatrix?: number[]; vertical?: boolean };
    const name = String(font.name ?? '').replace(/^[A-Z]{6}\+/, '');
    const einheit = font.fontMatrix?.[0] ?? 0.001;
    for (const g of zeichen) {
      if (typeof g === 'number') { tm = mal(tm, [1, 0, 0, 1, (-g / 1000) * z.groesse * z.streckung, 0]); continue; }
      const { unicode, width, fontChar, isSpace } = g as { unicode: string; width: number; fontChar: string; isSpace: boolean };
      const m = mal(z.m, mal(tm, [z.groesse * z.richtung * z.streckung, 0, 0, z.groesse, 0, z.hoch]));
      const [x, y] = [m[4], m[5]];
      const groesse = Math.hypot(m[2], m[3]);
      const vor = width * einheit * z.groesse * z.streckung;
      const ende = punkt(mal(z.m, tm), vor, z.hoch);
      buchstaben.push({ text: unicode, x, y, breite: ende[0] - x, groesse, schrift: name });
      const id = `${z.schrift}_path_${fontChar}`;
      if (!isSpace && seite.commonObjs.has(id)) {
        const umriss = seite.commonObjs.get(id) as { path?: ArrayLike<number> } | ArrayLike<number> | null;
        const daten = umriss && 'path' in (umriss as object) ? (umriss as { path: ArrayLike<number> }).path : (umriss as ArrayLike<number> | null);
        if (daten?.length) lege(ringe(daten, m), true, 0, { zeichen: unicode, schrift: name });
      }
      tm = mal(tm, [1, 0, 0, 1, vor + (z.abstand + (isSpace ? z.wort : 0)) * z.streckung, 0]);
    }
  };

  fnArray.forEach((fn: number, i: number) => {
    const a = argsArray[i] as never[] & Record<number, never>;
    switch (fn) {
      case OPS.save: stapel.push({ ...z }); break;
      case OPS.restore: z = stapel.pop() ?? z; break;
      case OPS.transform: z.m = mal(z.m, a as unknown as Matrix); break;
      case OPS.paintFormXObjectBegin: stapel.push({ ...z }); if (a[0]) z.m = mal(z.m, a[0]); break;
      case OPS.paintFormXObjectEnd: z = stapel.pop() ?? z; break;
      case OPS.setLineWidth: z.dicke = a[0]; break;
      case OPS.setFont: z.schrift = a[0]; z.groesse = Math.abs(a[1]); z.richtung = a[1] < 0 ? -1 : 1; break;
      case OPS.setCharSpacing: z.abstand = a[0]; break;
      case OPS.setWordSpacing: z.wort = a[0]; break;
      case OPS.setHScale: z.streckung = a[0] / 100; break;
      case OPS.setTextRise: z.hoch = a[0]; break;
      case OPS.setLeading: durchschuss = -a[0]; break;
      case OPS.beginText: tm = zeile = [1, 0, 0, 1, 0, 0]; break;
      case OPS.setTextMatrix: tm = zeile = Array.from((a[0] as { length?: number }).length ? (a[0] as number[]) : (a as unknown as number[])); break;
      case OPS.moveText: neueZeile(a[0], a[1]); break;
      case OPS.setLeadingMoveText: durchschuss = a[1]; neueZeile(a[0], a[1]); break;
      case OPS.nextLine: neueZeile(0, durchschuss); break;
      case OPS.showText: schreibe(a[0]); break;
      case OPS.paintImageXObject: case OPS.paintInlineImageXObject: case OPS.paintImageMaskXObject: bilder++; break;
      case OPS.constructPath: {
        const [op, daten] = a as unknown as [number, (ArrayLike<number> | null)[]];
        if (!daten?.[0] || op === OPS.endPath) break;
        const gefuellt = op !== OPS.stroke && op !== OPS.closeStroke;
        lege(ringe(daten[0], z.m), gefuellt, gefuellt ? 0 : z.dicke * Math.sqrt(Math.abs(z.m[0] * z.m[3] - z.m[1] * z.m[2])));
      }
    }
  });
  return { breite: sicht.width, hoehe: sicht.height, formen, buchstaben, bilder };
}

export async function liesPdf(pdf: PDFDocumentProxy, pdfjs: Pdfjs): Promise<Seite[]> {
  const seiten = [];
  for (let i = 1; i <= pdf.numPages; i++) seiten.push(await liesSeite(await pdf.getPage(i), pdfjs));
  return seiten;
}

/** Die Noten, die das Drum Notebook seinen eigenen PDFs beilegt. */
export async function liesAnhang(pdf: PDFDocumentProxy): Promise<Beat | null> {
  const daten = (await pdf.getAttachments())?.has(ANHANG) ? await pdf.getAttachmentContent(ANHANG) : null;
  return daten ? leseBeat(JSON.parse(new TextDecoder().decode(daten))) : null;
}
