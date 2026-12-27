import { liesBild, type Bild } from './bildlesen.ts';
import type { Key } from './modell.ts';
import { erkenneSong, hatSystem, type Ergebnis } from './notenerkennung.ts';
import type { Seite } from './pdflesen.ts';

// Entscheidet Seite für Seite, wie gelesen wird: direkt aus den Zeichnungen im PDF (genau) oder aus dem Bild der Seite
// (Scans, Fotos und PDFs, deren Zeichnungen nicht zu deuten sind).

export interface Gelesen extends Ergebnis { ausBild: boolean }

/** Je mehr Noten und je weniger offene Takte, desto besser. */
const guete = (e: Ergebnis) => e.beat.noten.length - 6 * e.unsicher.length;

/**
 * `seiten` sind die Zeichnungen im PDF, oder null bei einem reinen Bild. `bild` liefert eine Seite als Bild.
 * Gibt null zurück, wenn nirgends Noten stehen.
 */
export async function liesNoten(seiten: (Seite | null)[], bild: (nr: number) => Promise<Bild>, key: Key, stand: (nr: number) => void | Promise<void> = () => {}): Promise<Gelesen | null> {
  const bilder: (Seite | undefined)[] = [];
  const alsBild = async (nr: number) => { await stand(nr); return (bilder[nr] ??= liesBild(await bild(nr))); };
  const direkt = seiten.map((s) => !!s && hatSystem(s));
  const gemischt: Seite[] = [];
  for (const [nr, s] of seiten.entries()) gemischt.push(direkt[nr] ? s! : await alsBild(nr));
  let bestes = { ...erkenneSong(gemischt, key), ausBild: direkt.includes(false) && gemischt.some((s, i) => !direkt[i] && hatSystem(s)) };

  // Linien gefunden, aber kaum Noten: Die Köpfe stecken wohl in einer unbekannten Form. Dann hilft das fertige Bild.
  const schwach = !bestes.beat.noten.length || bestes.unsicher.length > 0.35 * bestes.beat.takte;
  if (schwach && direkt.includes(true)) {
    const nurBild: Seite[] = [];
    for (const nr of seiten.keys()) nurBild.push(await alsBild(nr));
    const zweites = erkenneSong(nurBild, key);
    if (guete(zweites) > guete(bestes)) {
      const { titel, interpret, drummer, tempo } = bestes;
      bestes = { ...zweites, titel, interpret, drummer, tempo, beat: { ...zweites.beat, titel: bestes.beat.titel }, ausBild: true };
    }
  }
  return bestes.beat.noten.length ? bestes : null;
}
