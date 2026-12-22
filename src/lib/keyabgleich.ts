import { ordne } from './bearbeiten.ts';
import type { Beat, Instrument, Key } from './modell.ts';

const FELDER = ['name', 'linie', 'kopf', 'zeichen', 'stimme'] as const;
const gleich = (a: Instrument, b: Instrument) => FELDER.every((f) => a[f] === b[f]);

/** Instrumente, die der Beat benutzt, die es im Haupt-Key aber nicht (mehr) gibt oder die dort keine Linie haben. */
export function verwaist(beat: Beat, haupt: Key): Instrument[] {
  const benutzt = new Set(beat.noten.map((n) => n.instrument));
  const vorhanden = new Set(haupt.instrumente.filter((i) => i.linie !== null).map((i) => i.id));
  return beat.key.instrumente.filter((i) => benutzt.has(i.id) && !vorhanden.has(i.id));
}

/** Ersetzt die Key-Kopie durch den Haupt-Key. Verwaiste Instrumente bleiben erhalten, es geht keine Note verloren. */
export function uebernehmeKey(beat: Beat, haupt: Key): Beat {
  const rest = verwaist(beat, haupt);
  const restIds = new Set(rest.map((i) => i.id));
  const instrumente = [...haupt.instrumente.filter((i) => !restIds.has(i.id)), ...rest].map((i) => ({ ...i }));
  return ordne({ ...beat, key: { format: 1, instrumente } });
}

/** Würde «Haupt-Key übernehmen» etwas ändern? Verglichen wird nach id, die Reihenfolge zählt nicht. */
export function weichtAb(beat: Beat, haupt: Key): boolean {
  const neu = new Map(uebernehmeKey(beat, haupt).key.instrumente.map((i) => [i.id, i]));
  return neu.size !== beat.key.instrumente.length
    || beat.key.instrumente.some((i) => !neu.has(i.id) || !gleich(i, neu.get(i.id)!));
}

/** Benutzte Instrumente, deren Noten nach der Übernahme anders aussehen. */
export function sichtbarGeaendert(beat: Beat, haupt: Key): Set<string> {
  const neu = new Map(haupt.instrumente.map((i) => [i.id, i]));
  const fehlt = new Set(verwaist(beat, haupt).map((i) => i.id));
  const benutzt = new Set(beat.noten.map((n) => n.instrument));
  return new Set(beat.key.instrumente
    .filter((i) => benutzt.has(i.id) && !fehlt.has(i.id) && !gleich({ ...i, name: '' }, { ...neu.get(i.id)!, name: '' }))
    .map((i) => i.id));
}
