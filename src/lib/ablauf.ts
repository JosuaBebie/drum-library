import { angabeBei, type Beat } from './modell.ts';

/**
 * Die Nummer jedes Takts, so gezählt, wie gespielt wird: Wiederholt sich Takt 1 zweimal und Takt 2 achtmal, ist der
 * nächste der elfte. Ein Takt, der mehrmals drankommt, trägt die Nummer des ersten Mals. Klammern zählen nur in ihren
 * Durchgängen, nach D.S. und D.C. al Coda zählt auch der Weg zur Coda (wie üblich ohne Wiederholungen).
 */
export function taktnummern(beat: Beat): number[] {
  const bei = (t: number) => angabeBei(beat, t);
  /** So oft wird der Abschnitt gespielt, der bei diesem Takt endet. */
  const durchgaenge = (t: number) => {
    let max = bei(t)?.ende ?? 1;
    if (!bei(t)?.klammer) return max;
    for (const schritt of [-1, 1]) for (let i = t; bei(i)?.klammer; i += schritt) max = Math.max(max, bei(i)!.ende ?? 1, ...bei(i)!.klammer!);
    return max;
  };

  const nummern: number[] = Array(beat.takte).fill(0);
  let gespielt = 0, start = 1, durchgang = 1;
  for (let t = 1; t <= beat.takte; t++) {
    const { anfang, ende, klammer, sprung } = bei(t) ?? {};
    // Ein neuer Abschnitt beginnt beim Zeichen dafür oder nach der letzten Klammer.
    if (t !== start && (anfang || (!klammer && bei(t - 1)?.klammer))) [start, durchgang] = [t, 1];
    if (klammer && !klammer.includes(durchgang)) continue;
    nummern[t - 1] ||= gespielt + 1;
    gespielt++;
    if (ende && durchgang < durchgaenge(t)) {
      durchgang++;
      t = start - 1;
      continue;
    }
    if (ende && !klammer) [start, durchgang] = [t + 1, 1];

    if (sprung !== 'dc-coda' && sprung !== 'ds-coda' && sprung !== 'dc' && sprung !== 'ds') continue;
    const davor = beat.angaben.filter((a) => a.ziel === 'segno' && a.takt <= t).map((a) => a.takt);
    const von = sprung.startsWith('dc') ? 1 : davor.length ? Math.max(...davor) : Infinity;
    const bis = sprung.endsWith('coda') ? (beat.angaben.find((a) => a.sprung === 'zu-coda' && a.takt >= von && a.takt <= t)?.takt ?? 0) : t;
    for (let i = von; i <= bis; i++) if (bei(i)?.klammer?.includes(durchgaenge(i)) ?? true) gespielt++;
  }
  // Eine Klammer, die in keinem Durchgang drankommt, zählt einfach weiter.
  nummern.forEach((n, i) => { if (!n) nummern[i] = (nummern[i - 1] ?? 0) + 1; });
  return nummern;
}

/** Fasst Takte zu Bereichen zusammen, beschriftet mit ihren Nummern: 1, 2, 3 und 7 werden zu «1–3» und «7». */
export function taktbereiche(beat: Beat, takte: number[]): { takt: number; text: string }[] {
  const nummern = taktnummern(beat);
  const bereiche: [number, number][] = [];
  for (const t of [...new Set(takte)].sort((a, b) => a - b)) {
    if (bereiche.at(-1)?.[1] === t - 1) bereiche.at(-1)![1] = t;
    else bereiche.push([t, t]);
  }
  return bereiche.map(([von, bis]) => ({ takt: von, text: von === bis ? `${nummern[von - 1]}` : `${nummern[von - 1]}–${nummern[bis - 1]}` }));
}
