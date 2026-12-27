// Findet heraus, wann jede Note eines Takts gespielt wird. Die geschriebenen Längen müssen zusammen den Takt füllen;
// wo das nicht aufgeht, entscheidet die Lösung mit den kleinsten Widersprüchen, und der Takt gilt als unsicher.

export interface Ereignis {
  x: number;
  /** 0 = Hals nach oben, 1 = nach unten, null = unklar (Pause). */
  stimme: 0 | 1 | null;
  dauer: number;
}
export interface Loesung { zeiten: number[]; kosten: number }
/** Eine Zählzahl über den Noten: An dieser Stelle ist die Zeit bekannt. */
export interface Anker { x: number; zeit: number }

interface Stand { zeit: number; ende: [number, number]; kosten: number; form: number; zeiten: number[] }

/** `spalten` sind Ereignisse, die gleichzeitig klingen, von links nach rechts. */
export function loese(spalten: Ereignis[][], laenge: number, anker: Anker[], nah: number, xEnde: number): Loesung {
  if (!spalten.length) return { zeiten: [], kosten: 0 };
  const xs = spalten.map((s) => Math.min(...s.map((e) => e.x)));
  const breite = Math.max(1, xEnde - xs[0]);
  const fest = xs.map((x) => anker.find((a) => Math.abs(a.x - x) < nah)?.zeit);
  const benutzt = [0, 1].map((v) => spalten.some((s) => s.some((e) => e.stimme === v)));
  let staende: Stand[] = [{ zeit: -1, ende: [0, 0], kosten: 0, form: 0, zeiten: [] }];
  for (const [i, spalte] of spalten.entries()) {
    const neu = new Map<string, Stand>();
    for (const s of staende) {
      const kandidaten = new Set<number>([s.ende[0], s.ende[1]]);
      if (fest[i] !== undefined) kandidaten.add(fest[i]);
      const etwa = ((xs[i] - xs[0]) / breite) * laenge;
      for (const raster of [6, 16]) for (let t = Math.ceil((etwa - 40) / raster) * raster; t < etwa + 40; t += raster) kandidaten.add(t);
      for (const zeit of kandidaten) {
        if (zeit <= s.zeit || zeit < 0 || zeit >= laenge) continue;
        const ende: [number, number] = [...s.ende];
        // Der Ort auf dem Papier entscheidet nur zwischen sonst gleich guten Lösungen.
        const form = s.form + (0.25 * Math.abs(zeit - etwa)) / laenge;
        let kosten = s.kosten;
        if (zeit !== s.ende[0] && zeit !== s.ende[1]) kosten += 1.5;
        if (fest[i] !== undefined && fest[i] !== zeit) kosten += 2;
        for (const e of spalte) {
          const v = e.stimme ?? (s.ende[1] === zeit && s.ende[0] !== zeit && benutzt[1] ? 1 : 0);
          const luecke = zeit - s.ende[v];
          // Schweigt nur eine der beiden Stimmen, werden ihre Pausen oft weggelassen. Überlappen dürfen Noten nie.
          kosten += luecke === 0 ? 0 : luecke < 0 ? 4 : benutzt[1 - v] && s.ende[1 - v] >= zeit ? 0.05 : 1;
          ende[v] = Math.max(ende[v], zeit + e.dauer);
        }
        const id = `${zeit}|${ende}`;
        const alt = neu.get(id);
        if (!alt || alt.kosten + alt.form > kosten + form) neu.set(id, { zeit, ende, kosten, form, zeiten: [...s.zeiten, zeit] });
      }
    }
    staende = [...neu.values()].sort((a, b) => a.kosten + a.form - b.kosten - b.form).slice(0, 120);
    if (!staende.length) return { zeiten: xs.map((x) => Math.min(laenge - 6, Math.round((((x - xs[0]) / breite) * laenge) / 12) * 12)), kosten: 99 };
  }
  const einzeln = !benutzt[0] || !benutzt[1];
  const schluss = (s: Stand) => s.kosten + [0, 1].reduce((k, v) => {
    const rest = laenge - s.ende[v];
    if (rest < 0) return k + 4;
    return k + (rest > 0 && (benutzt[v] || (v === 0 && !benutzt[1])) ? (einzeln ? 2 : s.ende[1 - v] === laenge ? 0.05 : 0.6) : 0);
  }, 0);
  const beste = staende.map((s) => ({ s, k: schluss(s) })).sort((a, b) => a.k + a.s.form - b.k - b.s.form)[0];
  return { zeiten: beste.s.zeiten, kosten: beste.k };
}
