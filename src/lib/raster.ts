import { aufLinie, instrumentVon, setzeNote } from './bearbeiten.ts';
import { wiederholungBei, type Beat, type Note, type Stimme } from './modell.ts';
import { geometrie, linieY } from './notenbild.ts';
import { schreibe } from './schreibregeln.ts';
import { taktLaenge, wunschLaenge } from './zeit.ts';

export interface Raster { wert: number; art: 'gerade' | 'punkt' | 'triole' }

export const rasterDauer = ({ wert, art }: Raster) => (art === 'punkt' ? wert * 1.5 : art === 'triole' ? (wert * 2) / 3 : wert);
/** Punktierte Noten rasten auf dem halben Grundwert ein, sonst wäre die Note nach dem Punkt nicht erreichbar. */
export const rasterSchritt = ({ wert, art }: Raster) => (art === 'punkt' ? Math.max(6, wert / 2) : art === 'triole' ? (wert * 2) / 3 : wert);

/** Der Rasterplatz, der dem Ort am nächsten liegt. */
export function einrasten(beat: Beat, ort: { takt: number; ticks: number }, raster: Raster): number {
  const schritt = rasterSchritt(raster);
  const letzter = Math.ceil(taktLaenge(beat.taktarten[ort.takt - 1]) / schritt) - 1;
  return Math.min(letzter, Math.max(0, Math.round(ort.ticks / schritt))) * schritt;
}

/** Findet, worauf die Maus zeigt: eine bestehende Note oder der nächste freie Platz im Raster. */
export function ziel(beat: Beat, ort: { takt: number; ticks: number; linie: number }, raster: Raster, proZeile?: number): { treffer: Note } | { neu: Note; dauer: number } | null {
  if (wiederholungBei(beat, ort.takt)) return null;
  const linien = [...new Set(beat.key.instrumente.flatMap((i) => (i.linie === null ? [] : [i.linie])))];
  const linie = linien.sort((a, b) => Math.abs(a - ort.linie) - Math.abs(b - ort.linie))[0];
  if (linie === undefined || Math.abs(linieY(linie) - linieY(ort.linie)) > 1.25) return null;

  const aufDerLinie = beat.noten.filter((n) => n.takt === ort.takt && instrumentVon(beat.key, n.instrument)?.linie === linie);
  const naechste = aufDerLinie.sort((a, b) => Math.abs(a.start - ort.ticks) - Math.abs(b.start - ort.ticks))[0];
  if (naechste && Math.abs(naechste.start - ort.ticks) * geometrie(beat, proZeile).proTick <= 0.65) return { treffer: naechste };

  const start = einrasten(beat, ort, raster);
  const schonDa = aufDerLinie.find((n) => n.start === start);
  if (schonDa) return { treffer: schonDa };

  const art = beat.taktarten[ort.takt - 1];
  const lang = wunschLaenge(rasterDauer(raster), art);
  const instrument = aufLinie(beat.key, linie)[0];
  const neu: Note = { instrument: instrument.id, takt: ort.takt, start, ...(lang ? { lang } : {}) };
  const danach = setzeNote(beat, neu);
  if (!danach) return null;
  // Die Vorschau zeigt die Note so, wie sie nach dem Klick dasteht.
  const stimme = (s: Stimme) => danach.noten.filter((n) => n.takt === neu.takt && instrumentVon(beat.key, n.instrument)?.stimme === s);
  return { neu, dauer: schreibe(stimme('oben'), stimme('unten'), art)[instrument.stimme].find((e) => e.start === start)!.dauer };
}
