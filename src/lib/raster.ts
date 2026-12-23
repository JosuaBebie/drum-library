import { aufLinie, instrumentVon, setzeNote } from './bearbeiten.ts';
import { wiederholungBei, type Beat, type Note } from './modell.ts';
import { geometrie, linieY } from './notenbild.ts';
import { taktLaenge } from './zeit.ts';

export interface Raster { wert: number; art: 'gerade' | 'punkt' | 'triole' }

export const rasterDauer = ({ wert, art }: Raster) => (art === 'punkt' ? wert * 1.5 : art === 'triole' ? (wert * 2) / 3 : wert);
/** Punktierte Noten rasten auf dem halben Grundwert ein, sonst wäre die Note nach dem Punkt nicht erreichbar. */
export const rasterSchritt = ({ wert, art }: Raster) => (art === 'punkt' ? Math.max(6, wert / 2) : art === 'triole' ? (wert * 2) / 3 : wert);

/** Findet, worauf die Maus zeigt: eine bestehende Note oder der nächste freie Platz im Raster. */
export function ziel(beat: Beat, ort: { takt: number; ticks: number; linie: number }, raster: Raster): { treffer: Note } | { neu: Note } | null {
  if (wiederholungBei(beat, ort.takt)) return null;
  const linien = [...new Set(beat.key.instrumente.flatMap((i) => (i.linie === null ? [] : [i.linie])))];
  const linie = linien.sort((a, b) => Math.abs(a - ort.linie) - Math.abs(b - ort.linie))[0];
  if (linie === undefined || Math.abs(linieY(linie) - linieY(ort.linie)) > 1.25) return null;

  const laenge = taktLaenge(beat.taktarten[ort.takt - 1]);
  const aufDerLinie = beat.noten.filter((n) => n.takt === ort.takt && instrumentVon(beat.key, n.instrument)?.linie === linie);
  const naechste = aufDerLinie.sort((a, b) => Math.abs(a.start - ort.ticks) - Math.abs(b.start - ort.ticks))[0];
  if (naechste && Math.abs(naechste.start - ort.ticks) * geometrie(beat).proTick <= 0.65) return { treffer: naechste };

  const schritt = rasterSchritt(raster);
  const letzter = Math.ceil(laenge / schritt) - 1;
  const start = Math.min(letzter, Math.max(0, Math.round(ort.ticks / schritt))) * schritt;
  const schonDa = aufDerLinie.find((n) => n.start === start);
  if (schonDa) return { treffer: schonDa };

  const neu = { instrument: aufLinie(beat.key, linie)[0].id, takt: ort.takt, start, dauer: rasterDauer(raster) };
  // Die Vorschau zeigt die Dauer, die nach dem Kürzen wirklich entsteht.
  const danach = setzeNote(beat, neu)?.noten.find((n) => n.instrument === neu.instrument && n.takt === neu.takt && n.start === start);
  return danach ? { neu: danach } : null;
}
