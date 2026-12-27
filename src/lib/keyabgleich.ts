import { ordne } from './bearbeiten.ts';
import type { Beat, Instrument, Key } from './modell.ts';

const FELDER = ['name', 'linie', 'kopf', 'zeichen'] as const;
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

export interface Keyaenderung {
  id: string;
  name: string;
  was: ((typeof FELDER)[number] | 'neu' | 'weg')[];
  noten: number;
  takte: number[];
  /** Sehen Noten in diesem Beat danach anders aus? */
  sichtbar: boolean;
}

/** Alles, was sich mit «Haupt-Key übernehmen» ändert, auch bei Instrumenten, die dieser Beat nicht benutzt. */
export function keyaenderungen(beat: Beat, haupt: Key): Keyaenderung[] {
  const alt = new Map(beat.key.instrumente.map((i) => [i.id, i]));
  const neu = new Map(uebernehmeKey(beat, haupt).key.instrumente.map((i) => [i.id, i]));
  return [...new Set([...alt.keys(), ...neu.keys()])].flatMap((id) => {
    const [a, n] = [alt.get(id), neu.get(id)];
    const was: Keyaenderung['was'] = !a ? ['neu'] : !n ? ['weg'] : FELDER.filter((f) => a[f] !== n[f]);
    if (!was.length) return [];
    const noten = beat.noten.filter((x) => x.instrument === id);
    return [{ id, name: (n ?? a)!.name, was, noten: noten.length, takte: noten.map((x) => x.takt), sichtbar: noten.length > 0 && was.some((w) => w !== 'name') }];
  });
}

/**
 * Gibt alle Noten eines Instruments, das im Haupt-Key fehlt, einem anderen, oder löscht sie (null). Das Instrument
 * verschwindet damit auch aus dem Key des Beats.
 */
export function ersetzeInstrument(beat: Beat, id: string, durch: Instrument | null): Beat {
  const uebrig = beat.key.instrumente.filter((i) => i.id !== id);
  const da = uebrig.find((i) => i.id === durch?.id);
  // Kennt der Beat das neue Instrument schon, behält es hier sein Aussehen, sonst änderten sich andere Noten mit.
  const instrumente = !durch || (da && da.linie !== null) ? uebrig : [...uebrig.filter((i) => i !== da), { ...durch }];
  const noten = durch ? beat.noten.map((n) => (n.instrument === id ? { ...n, instrument: durch.id } : n)) : beat.noten.filter((n) => n.instrument !== id);
  return ordne({ ...beat, key: { ...beat.key, instrumente }, noten });
}
