import { erkenne, kopfMaske } from './notenformen.ts';
import type { Form, Punkt, Seite } from './pdflesen.ts';

// Zerlegt ein Bild (Scan, Foto) in dieselben Teile, die sonst direkt aus dem PDF kommen: Linien, Hälse, Balken und
// Zeichen. Die Masse sind danach so gewählt, dass ein Zwischenraum 5 Punkt gross ist.

/** Graustufen, 0 = schwarz, 255 = weiss. */
export interface Bild { breite: number; hoehe: number; grau: Uint8Array | Uint8ClampedArray }
const ZIEL = 20;
/** Schwarz-weiss, 1 = Tinte. */
interface Tinte { b: number; h: number; p: Uint8Array }

/** Dunkler als die Umgebung ist Tinte. So stören Schatten auf Fotos nicht. `scharf` holt unscharfe Kanten zurück. */
function schwarzweiss({ breite: b, hoehe: h, grau }: Bild, scharf = 0): Tinte {
  const summe = new Float64Array((b + 1) * (h + 1));
  for (let y = 0; y < h; y++) {
    let zeile = 0;
    for (let x = 0; x < b; x++) { zeile += grau[y * b + x]; summe[(y + 1) * (b + 1) + x + 1] = summe[y * (b + 1) + x + 1] + zeile; }
  }
  const mittel = (x: number, y: number, r: number) => {
    const x1 = Math.max(0, x - r), x2 = Math.min(b, x + r + 1), y1 = Math.max(0, y - r), y2 = Math.min(h, y + r + 1);
    return (summe[y2 * (b + 1) + x2] - summe[y1 * (b + 1) + x2] - summe[y2 * (b + 1) + x1] + summe[y1 * (b + 1) + x1]) / ((x2 - x1) * (y2 - y1));
  };
  const r = Math.round(b / 40), nah = Math.round(ZIEL / 4), p = new Uint8Array(b * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < b; x++) {
    const roh = grau[y * b + x], hell = mittel(x, y, r);
    if (roh > 0.97 * hell) continue;
    if (roh + (scharf ? scharf * (roh - mittel(x, y, nah)) : 0) < hell * 0.7 - 4) p[y * b + x] = 1;
  }
  return { b, h, p };
}

/** Wie schief liegt die Seite? Gerade liegen die Notenlinien, wenn möglichst viel Tinte auf wenige Zeilen fällt. */
function neigung({ b, h, p }: Tinte): number {
  const punkte: Punkt[] = [];
  for (let y = 0; y < h; y += 1) for (let x = (y * 7) % 5; x < b; x += 5) if (p[y * b + x]) punkte.push([x, y]);
  const guete = (t: number) => {
    const zeilen = new Float64Array(h + 2 * b);
    for (const [x, y] of punkte) zeilen[Math.round(y - x * t) + b]++;
    return zeilen.reduce((s, n) => s + n * n, 0);
  };
  let bestes = 0, wert = guete(0) * 1.01;
  for (const schritt of [0.005, 0.001]) {
    const um = bestes;
    for (let i = -14; i <= 14; i++) { const t = um + i * schritt, w = guete(t); if (w > wert) { wert = w; bestes = t; } }
  }
  return bestes;
}

/** Dreht und vergrössert das Graubild, mit weichen Übergängen. */
function richte(q: Bild, t: number, mal: number): Bild {
  const [breite, hoehe] = [Math.round(q.breite * mal), Math.round(q.hoehe * mal)];
  const grau = new Uint8Array(breite * hoehe).fill(255), c = 1 / Math.hypot(1, t) / mal, s = t * c;
  const [mx, my] = [q.breite / 2, q.hoehe / 2];
  for (let y = 0; y < hoehe; y++) for (let x = 0; x < breite; x++) {
    const [dx, dy] = [x - breite / 2, y - hoehe / 2];
    const u = mx + dx * c - dy * s, v = my + dx * s + dy * c, i = Math.floor(u), j = Math.floor(v);
    if (i < 0 || j < 0 || i >= q.breite - 1 || j >= q.hoehe - 1) continue;
    const [a, b, k] = [u - i, v - j, j * q.breite + i];
    grau[y * breite + x] = (1 - b) * ((1 - a) * q.grau[k] + a * q.grau[k + 1]) + b * ((1 - a) * q.grau[k + q.breite] + a * q.grau[k + q.breite + 1]);
  }
  return { breite, hoehe, grau };
}

/** Häufigste Dicke der Linien und Abstand von Linie zu Linie. */
function linienmass({ b, h, p }: Tinte): { dicke: number; abstand: number } | null {
  const schwarz = new Float64Array(80), paar = new Float64Array(160);
  for (let x = 0; x < b; x += 2) {
    let lauf = 0, davor = 0, farbe = 0;
    for (let y = 0; y < h; y++) {
      const f = p[y * b + x];
      if (f === farbe) { lauf++; continue; }
      if (farbe && lauf < 80) schwarz[lauf]++;
      if (!farbe && davor && davor + lauf < 160 && davor < lauf) paar[davor + lauf]++;
      if (farbe) davor = lauf;
      farbe = f; lauf = 1;
    }
  }
  const spitze = (l: Float64Array, von: number) => { let m = von; for (let i = von; i < l.length - 1; i++) if (l[i] + 0.7 * (l[i - 1] + l[i + 1]) > l[m] + 0.7 * (l[m - 1] + l[m + 1])) m = i; return l[m] > 50 ? m : 0; };
  const dicke = spitze(schwarz, 1), abstand = spitze(paar, 6);
  return dicke && abstand > 2 * dicke ? { dicke, abstand } : null;
}

interface Kamm { x: number; y: number; g: number }
/** Sucht in schmalen Streifen nach fünf Linien und hängt die Streifen zu Systemen zusammen, auch wenn sie sich biegen. */
function systeme({ b, h, p }: Tinte, dicke: number, abstand: number): Kamm[][] {
  const breit = Math.round(3 * abstand);
  const ketten: Kamm[][] = [];
  for (let x0 = 0; x0 + breit <= b; x0 += breit) {
    const zeilen = new Float32Array(h);
    for (let x = x0; x < x0 + breit; x++) for (let y = 0; y < h; y++) {
      if (!p[y * b + x]) continue;
      let ende = y; while (ende < h && p[ende * b + x]) ende++;
      if (ende - y <= 2 * dicke + 1) for (let k = y; k < ende; k++) zeilen[k]++;
      y = ende;
    }
    const wert = (y: number) => { const i = Math.round(y); return i < 1 || i >= h - 1 ? 0 : Math.max(zeilen[i - 1], zeilen[i], zeilen[i + 1]) / breit; };
    const treffer: (Kamm & { w: number })[] = [];
    for (let y = 1; y < h - 4 * abstand - 1; y++) {
      if (wert(y) < 0.5) continue;
      for (const g of [-1, -0.5, 0, 0.5, 1].map((d) => abstand + d)) {
        const werte = [0, 1, 2, 3, 4].map((i) => wert(y + i * g));
        const summe = werte.reduce((s, w) => s + w, 0);
        // Eine sechste Linie gibt es nicht.
        if (Math.min(...werte) > 0.35 && summe > 3.2) treffer.push({ x: x0 + breit / 2, y, g, w: summe - wert(y - g) - wert(y + 5 * g) + 0.2 * zeilen[y] / breit });
      }
    }
    treffer.sort((a, c) => c.w - a.w);
    const gut: typeof treffer = [];
    for (const t of treffer) if (!gut.some((q) => Math.abs(q.y - t.y) < 5 * abstand)) gut.push(t);
    for (const t of gut) {
      const k = ketten.find((q) => { const l = q.at(-1)!; return t.x - l.x < 6 * breit && t.x > l.x && Math.abs(l.y - t.y) < 0.5 * abstand + 0.02 * (t.x - l.x); });
      if (k) k.push(t); else ketten.push([t]);
    }
  }
  // Balken und Hälse dicht nebeneinander können wie fünf Linien aussehen. Wo sich zwei Funde überdecken, gilt der längere.
  const hoehe = (k: Kamm[]) => k.reduce((s, q) => s + q.y, 0) / k.length;
  const gut: Kamm[][] = [];
  for (const k of ketten.sort((a, c) => c.length - a.length)) {
    const da = gut.find((q) => Math.abs(hoehe(q) - hoehe(k)) < 6 * abstand);
    if (!da) { if (k.length >= 4) gut.push(k); continue; }
    if (Math.abs(hoehe(da) - hoehe(k)) < abstand && (k.at(-1)!.x < da[0].x || k[0].x > da.at(-1)!.x)) { da.push(...k); da.sort((a, c) => a.x - c.x); }
  }
  return gut.sort((a, c) => hoehe(a) - hoehe(c));
}

/** Zusammenhängende Flecken. Wo eine Notenlinie entfernt wurde, dürfen sie eine kleine Lücke haben. */
function flecken({ b, h, p }: Tinte, luecke: (y: number) => number): { x1: number; y1: number; x2: number; y2: number; punkte: number[] }[] {
  const weg = new Uint8Array(b * h), raus = [];
  for (let start = 0; start < p.length; start++) {
    if (!p[start] || weg[start]) continue;
    const punkte = [start]; weg[start] = 1;
    const k = { x1: b, y1: h, x2: 0, y2: 0, punkte };
    for (let i = 0; i < punkte.length; i++) {
      const x = punkte[i] % b, y = (punkte[i] - x) / b;
      k.x1 = Math.min(k.x1, x); k.x2 = Math.max(k.x2, x + 1); k.y1 = Math.min(k.y1, y); k.y2 = Math.max(k.y2, y + 1);
      const nimm = (u: number, v: number) => { const j = v * b + u; if (u >= 0 && v >= 0 && u < b && v < h && p[j] && !weg[j]) { weg[j] = 1; punkte.push(j); } };
      for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) nimm(x + u, y + v);
      for (let v = 2; v <= luecke(y); v++) { nimm(x, y + v); nimm(x, y - v); }
    }
    if (punkte.length > 6) raus.push(k);
  }
  return raus;
}

const viereck = (x1: number, y1: number, x2: number, y2: number, dicke: number): Punkt[] =>
  [[x1, y1 - dicke / 2], [x2, y2 - dicke / 2], [x2, y2 + dicke / 2], [x1, y1 + dicke / 2]];

export function liesBild(bild: Bild): Seite {
  let tinte = schwarzweiss(bild);
  // Einmal messen, dann das Bild gerade und in einer Grösse lesen, in der ein Zwischenraum rund 20 Punkte hat.
  const schief = neigung(tinte), grob = linienmass(tinte);
  const mal = grob ? Math.min(4, Math.max(0.4, ZIEL / grob.abstand)) : 1;
  if (Math.abs(schief) > 0.0005 || Math.abs(mal - 1) > 0.12) tinte = schwarzweiss(richte(bild, schief, mal), 2);
  const leer: Seite = { breite: 595, hoehe: 842, formen: [], buchstaben: [], bilder: 0 };
  const mass = linienmass(tinte);
  if (!mass || mass.abstand < 6) return leer;
  const { dicke } = mass;
  const alle = systeme(tinte, dicke, mass.abstand);
  let versatz = 0;
  for (const [i, kette] of alle.entries()) {
    const g = kette.reduce((s, k) => s + k.g, 0) / kette.length;
    const mitte = (k: Kamm) => k.y + 2 * k.g;
    const yM = kette.reduce((s, k) => s + mitte(k), 0) / kette.length;
    const grenze = (n: number) => { const a = alle[n]; return a ? a.reduce((s, k) => s + mitte(k), 0) / a.length : NaN; };
    const hoch = Math.min(12 * g, (yM - (Number.isNaN(grenze(i - 1)) ? -Infinity : grenze(i - 1))) * 0.55), tief = Math.min(12 * g, ((Number.isNaN(grenze(i + 1)) ? Infinity : grenze(i + 1)) - yM) * 0.55);
    // Das System gerade ziehen: Jede Spalte wird so verschoben, dass die mittlere Linie immer gleich hoch liegt.
    const [xa, xe] = [Math.max(0, Math.round(kette[0].x - 3 * g)), Math.min(tinte.b, Math.round(kette.at(-1)!.x + 4 * g))];
    const t: Tinte = { b: xe - xa, h: Math.round(hoch + tief), p: new Uint8Array((xe - xa) * Math.round(hoch + tief)) };
    for (let x = xa; x < xe; x++) {
      let r = kette.findIndex((k) => k.x > x); if (r < 0) r = kette.length - 1; const l = Math.max(0, r - 1);
      const anteil = l === r ? 0 : Math.min(1, Math.max(0, (x - kette[l].x) / (kette[r].x - kette[l].x)));
      const m = Math.round(mitte(kette[l]) + (mitte(kette[r]) - mitte(kette[l])) * anteil - hoch);
      for (let y = 0; y < t.h; y++) if (m + y >= 0 && m + y < tinte.h) t.p[y * t.b + x - xa] = tinte.p[(m + y) * tinte.b + x];
    }
    liesStreifen(t, g, dicke, hoch, leer.formen, versatz);
    versatz += (t.h * 5) / g + 5;
  }
  leer.hoehe = Math.max(842, versatz);
  return leer;
}

function liesStreifen(t: Tinte, g: number, dicke: number, mitte: number, formen: Form[], versatz: number) {
  const { b, h, p } = t;
  const E = 5 / g;
  const lege = (ring: Punkt[]) => {
    const r = ring.map(([x, y]): Punkt => [x * E, y * E + versatz]);
    formen.push({ x1: Math.min(...r.map((q) => q[0])), x2: Math.max(...r.map((q) => q[0])), y1: Math.min(...r.map((q) => q[1])), y2: Math.max(...r.map((q) => q[1])), ringe: [r], gefuellt: true, dicke: 0 });
  };
  // ---------- Notenlinien entfernen ----------
  const linien = [-2, -1, 0, 1, 2].map((n) => mitte + n * g);
  const spiel = Math.max(1, Math.round(0.12 * g));
  let [x1, x2] = [b, 0];
  for (let x = 0; x < b; x++) {
    let da = 0;
    for (const l of linien) {
      let y = -1;
      for (let d = 0; d <= spiel && y < 0; d++) for (const v of [Math.round(l) + d, Math.round(l) - d]) if (p[v * b + x]) { y = v; break; }
      if (y < 0) continue;
      da++;
      let [o, u] = [y, y];
      while (o > 0 && p[(o - 1) * b + x]) o--;
      while (u < h - 1 && p[(u + 1) * b + x]) u++;
      if (u - o + 1 <= Math.max(dicke + 1, 1.6 * dicke)) for (let v = o; v <= u; v++) p[v * b + x] = 0;
    }
    if (da >= 4) { x1 = Math.min(x1, x); x2 = Math.max(x2, x); }
  }
  for (const l of linien) lege(viereck(x1, l, x2, l, Math.min(dicke, 0.2 * g)));

  // Hilfslinien ausserhalb des Systems: kurze Linien, die mitten durch einen Kopf gehen.
  for (const n of [-5, -4, -3, 3, 4, 5]) {
    const l = Math.round(mitte + n * g);
    for (let v = l - spiel; v <= l + spiel; v++) for (let x = 0; x < b; x++) {
      if (v < 1 || v >= h - 1 || !p[v * b + x]) continue;
      let ende = x; while (ende < b && p[v * b + ende]) ende++;
      const breit = ende - x;
      if (breit > 1.55 * g && breit < 5 * g) {
        const tinte = (o: number, u: number) => { let s = 0; for (let y = Math.max(0, o); y < Math.min(h, u); y++) for (let q = x; q < ende; q++) s += p[y * b + q]; return s; };
        const ueber = tinte(Math.round(l - 0.5 * g), v - dicke), unter = tinte(v + dicke + 1, Math.round(l + 0.5 * g) + 1);
        if (ueber > 0.08 * g * g && unter > 0.08 * g * g) for (let q = x; q < ende; q++) {
          let [o, u] = [v, v];
          while (o > 0 && p[(o - 1) * b + q]) o--;
          while (u < h - 1 && p[(u + 1) * b + q]) u++;
          if (u - o + 1 <= Math.max(dicke + 1, 0.3 * g)) for (let y = o; y <= u; y++) p[y * b + q] = 0;
        }
      }
      x = ende;
    }
  }

  const raster = (x1: number, y1: number, x2: number, y2: number, hat: (x: number, y: number) => number): Float32Array => {
    const N = 12, m = new Float32Array(N * N);
    for (let r = 0; r < N; r++) for (let c = 0; c < N; c++) for (const v of [0.25, 0.75]) for (const u of [0.25, 0.75])
      m[r * N + c] += hat(Math.min(x2 - 1, Math.floor(x1 + ((c + u) / N) * (x2 - x1))), Math.min(y2 - 1, Math.floor(y1 + ((r + v) / N) * (y2 - y1)))) / 4;
    return m;
  };
  /** Die Punkte als Form, eng umrandet. */
  const alsForm = (punkte: number[]): Form => {
    const drin = new Set(punkte);
    let [a, o, e, u] = [b, h, 0, 0];
    for (const q of punkte) { const x = q % b, y = (q - x) / b; a = Math.min(a, x); e = Math.max(e, x + 1); o = Math.min(o, y); u = Math.max(u, y + 1); }
    return { x1: a * E, x2: e * E, y1: o * E + versatz, y2: u * E + versatz, ringe: [], gefuellt: true, dicke: 0, maske: raster(a, o, e, u, (x, y) => (drin.has(y * b + x) ? 1 : 0)) };
  };
  const anLinie = (y: number) => (linien.some((l) => Math.abs(l - y) < dicke + 1.5) ? dicke + 2 : 1);

  // Ziffern, Pausen und Schlüssel zuerst: Ihre Striche sind keine Hälse und keine Balken.
  for (const f of flecken(t, anLinie)) {
    // Die zwei Zahlen einer Taktart berühren sich in der Mitte des Systems.
    if (f.y2 - f.y1 > 3.2 * g && f.y2 - f.y1 < 4.7 * g && f.x2 - f.x1 < 2.6 * g && Math.abs((f.y1 + f.y2) / 2 - mitte) < 0.4 * g) {
      const haelften = [f.punkte.filter((q) => q / b < mitte), f.punkte.filter((q) => q / b >= mitte)].map(alsForm);
      const zahlen = haelften.map((q) => erkenne(q, 5, 0.42, 'ziffer'));
      if (zahlen.every(Boolean)) {
        haelften.forEach((q, i) => formen.push({ ...q, erkannt: zahlen[i]!.zeichen }));
        for (const q of f.punkte) p[q] = 0;
        continue;
      }
    }
    if (f.x2 - f.x1 > 3.5 * g || f.y2 - f.y1 > 4.2 * g || f.y2 - f.y1 < 1.05 * g) continue;
    const form = alsForm(f.punkte), z = erkenne(form, 5, 0.27);
    if (!z || !['ziffer', 'pause', 'schluessel', 'faulenzer'].includes(z.zeichen.art)) continue;
    formen.push(form);
    for (const q of f.punkte) p[q] = 0;
  }

  // ---------- Senkrechte Striche ----------
  const lang = 1.9 * g;
  const senkrecht = new Uint8Array(b * h);
  for (let x = 0; x < b; x++) {
    let von = -1, pause = 0;
    for (let y = 0; y <= h; y++) {
      if (y < h && p[y * b + x]) { if (von < 0) von = y; pause = 0; continue; }
      if (von >= 0 && (++pause > dicke + 1 || y === h)) { const bis = y - pause + 1; if (bis - von >= lang) for (let v = von; v < bis; v++) senkrecht[v * b + x] = 1; von = -1; pause = 0; }
    }
  }
  const waagrecht = (x: number, y: number) => { let [l, r] = [x, x]; while (l > 0 && p[y * b + l - 1]) l--; while (r < b - 1 && p[y * b + r + 1]) r++; return r - l + 1; };
  const striche: { x1: number; x2: number; y1: number; y2: number }[] = [];
  for (const f of flecken({ b, h, p: senkrecht }, () => 1)) {
    // Eine Säule kann neben Balken oder Köpfen breiter werden; der Strich ist dort, wo sie am höchsten ist.
    const spalten = new Map<number, [number, number]>();
    for (const q of f.punkte) { const x = q % b, y = (q - x) / b, s = spalten.get(x); spalten.set(x, s ? [Math.min(s[0], y), Math.max(s[1], y)] : [y, y]); }
    const hoechste = Math.max(...[...spalten.values()].map(([o, u]) => u - o));
    let lauf: number[] = [];
    const fertig = () => {
      if (lauf.length && lauf.length < 0.95 * g) striche.push({ x1: lauf[0], x2: lauf.at(-1)! + 1, y1: Math.min(...lauf.map((x) => spalten.get(x)![0])), y2: Math.max(...lauf.map((x) => spalten.get(x)![1])) + 1 });
      lauf = [];
    };
    for (let x = f.x1; x <= f.x2; x++) { const s = spalten.get(x); if (s && s[1] - s[0] > 0.72 * hoechste) lauf.push(x); else fertig(); }
  }
  for (const s of striche) {
    // Ein echter Strich ist auf dem grössten Teil seiner Höhe frei.
    let frei = 0;
    for (let y = s.y1; y < s.y2; y++) if (waagrecht(Math.round((s.x1 + s.x2 - 1) / 2), y) <= s.x2 - s.x1 + 0.2 * g) frei++;
    // Ausserhalb des Systems sind kurze Striche Teile von Buchstaben, lange sind Hälse.
    const draussen = s.y2 < mitte - 2.2 * g || s.y1 > mitte + 2.2 * g;
    if (frei < 0.3 * (s.y2 - s.y1) || (draussen && s.y2 - s.y1 < 2.35 * g)) continue;
    // Der Bogen einer Fahne läuft ein Stück weit neben seinem Hals her.
    if (striche.some((q) => q !== s && s.x1 - q.x2 > 0.3 * g && s.x1 - q.x2 < 1.3 * g && s.y1 > q.y1 - 0.4 * g && s.y2 < q.y2 + 0.2 * g && s.y2 - s.y1 < 0.8 * (q.y2 - q.y1))) continue;
    const x = (s.x1 + s.x2) / 2;
    // Am Ende eines Taktstrichs fehlt die halbe Linienbreite.
    lege([[x - Math.min(0.12 * g, (s.x2 - s.x1) / 2), s.y1], [x + Math.min(0.12 * g, (s.x2 - s.x1) / 2), s.y1], [x + Math.min(0.12 * g, (s.x2 - s.x1) / 2), s.y2], [x - Math.min(0.12 * g, (s.x2 - s.x1) / 2), s.y2]].map(([u, v]): Punkt =>
      [s.x2 - s.x1 > 0.35 * g ? x + Math.sign(u - x) * (s.x2 - s.x1) / 2 : u, v]));
    for (let y = s.y1; y < s.y2; y++) if (waagrecht(Math.round(x - 0.5), y) <= s.x2 - s.x1 + 0.25 * g) for (let u = s.x1 - 1; u <= s.x2; u++) if (u >= 0 && u < b) p[y * b + u] = 0;
  }

  // Das Zeichen für zwei wiederholte Takte liegt quer über dem Taktstrich.
  for (const s of striche) {
    if (s.y2 - s.y1 < 3.6 * g || Math.abs((s.y1 + s.y2) / 2 - mitte) > 0.5 * g) continue;
    const punkte: number[] = [];
    for (let y = Math.max(0, Math.round(mitte - 2.2 * g)); y < mitte + 2.2 * g; y++) for (let x = Math.max(0, Math.round(s.x1 - 1.9 * g)); x < Math.min(b, s.x2 + 1.9 * g); x++) if (p[y * b + x]) punkte.push(y * b + x);
    if (punkte.length < g * g) continue;
    const form = alsForm(punkte), z = erkenne(form, 5, 0.4)?.zeichen;
    if (z?.art !== 'faulenzer' || form.x2 - form.x1 < 12) continue;
    formen.push(form);
    for (const q of punkte) p[q] = 0;
  }

  // ---------- Balken ----------
  interface Lauf { x: number; o: number; u: number }
  const amHals = (x: number, y: number) => striche.some((s) => s.x2 > x - 0.35 * g && s.x1 < x + 0.35 * g && s.y1 < y + 0.6 * g && s.y2 > y - 0.6 * g);
  // Klammern über Triolen und Wiederholungen: dünne Linien ausserhalb des Systems.
  for (let y = 0; y < h; y++) {
    if (Math.abs(y - mitte) < 2.3 * g) continue;
    for (let x = 0; x < b; x++) {
      if (!p[y * b + x]) continue;
      const von = x;
      while (x < b && (p[y * b + x] || (y + 1 < h && p[(y + 1) * b + x]))) x++;
      if (x - von < 0.7 * g) continue;
      const m = Math.round((von + x) / 2);
      if (p[(y - 1) * b + m] || !p[y * b + m]) continue;
      let u = y; while (u < h && p[u * b + m]) u++;
      if (u - y < 0.28 * g) lege(viereck(von, (y + u) / 2, x, (y + u) / 2, Math.min(u - y, 0.2 * g)));
    }
  }
  let offen: Lauf[][] = [];
  const ketten: Lauf[][] = [];
  for (let x = 0; x < b; x++) {
    const laeufe: Lauf[] = [];
    for (let y = 0; y < h; y++) {
      if (!p[y * b + x]) continue;
      let u = y; while (u < h && p[u * b + x]) u++;
      if (u - y > 0.28 * g && u - y < 0.85 * g) laeufe.push({ x, o: y, u });
      y = u;
    }
    for (const l of laeufe) {
      const k = offen.find((q) => { const e = q.at(-1)!; return e.x < x && Math.abs(e.o + e.u - l.o - l.u) / 2 <= 1.5 + 0.15 * (x - e.x) && Math.abs(e.u - e.o - l.u + l.o) <= 0.2 * g; });
      if (k) k.push(l); else offen.push([l]);
    }
    const jung = offen.filter((q) => x - q.at(-1)!.x <= 0.3 * g);
    ketten.push(...offen.filter((q) => !jung.includes(q)));
    offen = jung;
  }
  ketten.push(...offen);
  for (const k of ketten) {
    const [a, e] = [k[0], k.at(-1)!];
    const breit = e.x - a.x + 1;
    if (breit < 0.8 * g || k.length < 0.75 * breit) continue;
    const dicken = k.map((l) => l.u - l.o).sort((c, d) => c - d), m = dicken[dicken.length >> 1];
    if (dicken.filter((d) => Math.abs(d - m) <= Math.max(1, 0.12 * g)).length < 0.85 * k.length) continue;
    const yBei = (l: Lauf) => (l.o + l.u) / 2;
    const n = Math.max(1, Math.round(k.length / 10)), mittel = (l: Lauf[]) => l.reduce((s, q) => s + yBei(q), 0) / l.length;
    const [ya, ye] = [mittel(k.slice(0, n)), mittel(k.slice(-n))];
    if (Math.abs(ye - ya) > 0.6 * breit || k.some((l) => Math.abs(yBei(l) - ya - ((ye - ya) * (l.x - a.x)) / breit) > 0.2 * g + 1)) continue;
    // Kurze Stücke sind nur dann Balken oder Pausen, wenn sie allein stehen oder an einem Hals hängen, nicht Teil eines Kopfs.
    if (breit < 1.7 * g) {
      let rand = 0;
      for (const l of k) { if (l.o > 0 && p[(l.o - 1) * b + l.x]) rand++; if (l.u < h && p[l.u * b + l.x]) rand++; }
      const ecke = k.slice(0, 2).concat(k.slice(-2)).every((l) => l.u - l.o > 0.75 * m);
      if (rand || !ecke) continue;
      if (!amHals(a.x, ya) && !amHals(e.x, ye) && Math.abs(ya - mitte) > 2.1 * g) continue;
    }
    lege(viereck(a.x, ya, e.x + 1, ye, m));
    for (const l of k) for (let y = l.o - 1; y <= l.u; y++) if (y >= 0 && y < h) p[y * b + l.x] = 0;
  }

  // ---------- Übrige Zeichen ----------
  let reste = flecken(t, anLinie).filter((f) => (f.x2 - f.x1 <= 8 * g && f.y2 - f.y1 <= 7 * g) || f.y2 - f.y1 <= 4 * g).map((f) => ({ ...f, form: alsForm(f.punkte) }));
  // Wo eine Notenlinie durch einen hohlen Kopf ging, zerfällt er in zwei Teile.
  const guete = (f: Form) => erkenne(f, 5, 0.6)?.abstand ?? 1;
  for (let i = 0; i < reste.length; i++) for (let j = i + 1; j < reste.length; j++) {
    const [c, d] = [reste[i], reste[j]];
    const [x1, x2, y1, y2] = [Math.min(c.x1, d.x1), Math.max(c.x2, d.x2), Math.min(c.y1, d.y1), Math.max(c.y2, d.y2)];
    if (x2 - x1 > 1.9 * g || y2 - y1 > 1.4 * g || Math.max(c.x1, d.x1) - Math.min(c.x2, d.x2) > 0.3 * g || Math.max(c.y1, d.y1) - Math.min(c.y2, d.y2) > 0.3 * g) continue;
    const punkte = [...c.punkte, ...d.punkte], form = alsForm(punkte);
    if (guete(form) < Math.min(0.32, guete(c.form), guete(d.form))) { reste[i] = { x1, x2, y1, y2, punkte, form }; reste.splice(j, 1); j = i; }
  }
  for (const f of reste) {
    const treffer = erkenne(f.form, 5);
    const [breit, hoch] = [(f.x2 - f.x1) / g, (f.y2 - f.y1) / g];
    // Beim Entfernen des Halses gehen Teile dünner Köpfe verloren; neben einem Hals genügt darum eine gröbere Ähnlichkeit.
    if ((!treffer || treffer.abstand > 0.28) && breit > 0.75 && breit < 1.5 && hoch > 0.75 && hoch < 1.5
      && striche.some((s) => Math.min(Math.abs(s.x1 - f.x2), Math.abs(s.x2 - f.x1)) < 0.3 * g && s.y1 < f.y2 && s.y2 > f.y1)) {
      const kopf = erkenne(f.form, 5, 0.5, 'kopf');
      if (kopf) { formen.push({ ...f.form, erkannt: kopf.zeichen }); continue; }
    }
    if (breit < 0.8 || hoch < 0.8 || (hoch < 1.4 && breit < 1.7) || (treffer && treffer.abstand < 0.22)) { formen.push(f.form); continue; }
    // Aneinanderklebende Köpfe: ein Fenster in Kopfgrösse über den Fleck schieben, die besten Stellen gelten.
    let punkte = f.punkte;
    const gefunden: Form[] = [];
    for (let runde = 0; runde < 60 && punkte.length > 0.25 * g * g; runde++) {
      let beste: { form: Form; abstand: number; innen: Set<number> } | null = null;
      for (let n = -9; n <= 9; n++) {
        const y = mitte + (n * g) / 2;
        const reihe = punkte.filter((q) => Math.abs(q / b - y) < 0.62 * g);
        if (reihe.length < 0.2 * g * g) continue;
        const xs = reihe.map((q) => q % b), [von, bis] = [Math.min(...xs), Math.max(...xs) + 1];
        for (let x = von; ; x += Math.max(1, 0.15 * g)) {
          const innen = bis - von < 1.7 * g ? reihe : reihe.filter((q) => q % b >= x && q % b < x + 1.3 * g);
          if (innen.length > 0.2 * g * g) {
            const form = alsForm(innen), e = erkenne(form, 5, beste?.abstand ?? 0.3);
            if (e?.zeichen.art === 'kopf') beste = { form, abstand: e.abstand, innen: new Set(innen) };
          }
          if (bis - von < 1.7 * g || x + 1.3 * g >= bis) break;
        }
      }
      if (!beste) {
        // Zwei Köpfe auf benachbarten Plätzen überdecken sich: Vom zweiten schaut nur ein Rand hervor.
        const ys = punkte.map((q) => Math.floor(q / b)), xs = punkte.map((q) => q % b);
        const [o, u, l, r] = [Math.min(...ys), Math.max(...ys) + 1, Math.min(...xs), Math.max(...xs) + 1];
        const an = gefunden.at(-1);
        if (an && punkte.length > 0.06 * g * g && u - o > 0.2 * g && u - o < 1.25 * g && r - l > 0.7 * g && r - l < 1.7 * g) {
          const unten = (o + u) / 2 > ((an.y1 + an.y2) / 2 - versatz) / E;
          const rand = punkte.filter((q) => (unten ? Math.floor(q / b) >= u - 0.25 * g : Math.floor(q / b) < o + 0.25 * g)).map((q) => q % b);
          const kern = rand.filter((x) => Math.abs(x - (l + r) / 2) < 0.18 * g).length;
          const art = kern < 0.12 * rand.length ? 'kreuz' : 'normal', hoch = Math.max(u - o, art === 'kreuz' ? 1.15 * g : 1.05 * g);
          const y = unten ? u - hoch / 2 : o + hoch / 2, x = (l + r) / 2;
          gefunden.push({ x1: (x - 0.6 * g) * E, x2: (x + 0.6 * g) * E, y1: (y - hoch / 2) * E + versatz, y2: (y + hoch / 2) * E + versatz, ringe: [], gefuellt: true, dicke: 0, maske: kopfMaske(art) });
        }
        break;
      }
      gefunden.push(beste.form);
      punkte = punkte.filter((q) => !beste!.innen.has(q));
    }
    if (gefunden.length) formen.push(...gefunden); else formen.push(f.form);
  }
}
