<script lang="ts" module>
  /** Ort der Maus im Notenbild: ticks ist noch nicht eingerastet, linie ist ein Kommawert. */
  export interface Ort { takt: number; ticks: number; linie: number }
  export interface Auswahl { noten: Note[]; wiederholungen: Wiederholung[] }
</script>

<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { taktnummern } from '../lib/ablauf.ts';
  import { selbe } from '../lib/bearbeiten.ts';
  import { GLYPHEN } from '../lib/glyphen.ts';
  import { angabeBei, TAKTE_PRO_ZEILE, type Beat, type Gabel, type Note, type Wiederholung } from '../lib/modell.ts';
  import { geometrie, kasten, MASS, notenbild, zeilenbreite, type Element, type Zeile } from '../lib/notenbild.ts';
  import Zeichnung from './Zeichnung.svelte';

  let { beat: vorhanden, fest = false, proZeile: gewuenscht, geist = null, einfuegung = null, taktzahlen = false, treffer = null, markiert, auswahl, takt, schritt, onort, onsetzen, onloeschen, onrechtsklick, ongabel, ongabelweg, onauswahl, ontakt, leiste }: {
    beat: Beat;
    fest?: boolean;
    proZeile?: number;
    /** Vorschau: der Beat, wie er danach wäre, und die Noten, die neu dazukämen. */
    geist?: { beat: Beat; noten: Note[] } | null;
    /** Vorschau beim Einfügen: Der ganze Beat, wie er danach aussieht, ersetzt das Notenbild. Die neuen Noten sind blau. */
    einfuegung?: { beat: Beat; noten: Note[] } | null;
    /** Nummer des ersten Takts über jeder Zeile. */
    taktzahlen?: boolean;
    treffer?: Note | null;
    /** Instrumente, deren Noten rot sind. */
    markiert?: Set<string>;
    auswahl?: Auswahl;
    /** Der Takt, für den Taktart und Wiederholung gelten. */
    takt?: number;
    /** Abstand der Zählzahlen über den Noten. */
    schritt?: number;
    onort?: (ort: Ort | null) => void;
    onsetzen?: () => void;
    onloeschen?: () => void;
    onrechtsklick?: () => void;
    /** Klick und Rechtsklick auf eine Gabel (lauter oder leiser werden). */
    ongabel?: (gabel: Gabel) => void;
    ongabelweg?: (gabel: Gabel) => void;
    onauswahl?: (auswahl: Auswahl) => void;
    ontakt?: (takt: number) => void;
    /** Steht über der Zeile mit dem gewählten Takt. */
    leiste?: Snippet;
  } = $props();

  const beat = $derived(einfuegung?.beat ?? vorhanden);
  // Auf dem Handy und schmalen Tablets wären vier Takte zu klein, dort stehen zwei in einer Zeile.
  let platz = $state(0);
  const proZeile = $derived(gewuenscht ?? (platz && platz < 640 ? 2 : TAKTE_PRO_ZEILE));
  const zeilen = $derived(notenbild(beat, { fest, proZeile, schritt, taktzahlen }));
  const geister = $derived(geist ? notenbild(geist.beat, { fest, proZeile, nur: geist.noten }) : []);
  // Im Editor wird auf die vorhandenen Takte zugeschnitten und vergrössert, damit sich die Linien gut treffen lassen.
  const breite = $derived(Math.max(...zeilen.map((z) => z.breite)));
  // Sonst sind alle Takte in der ganzen Library gleich breit, und die Zeile passt immer ganz auf den Bildschirm.
  const groesse = $derived(fest
    ? `width: 100%; min-width: ${breite * 8}px; max-width: ${breite * 12}px`
    : `width: ${(breite / zeilenbreite(proZeile)) * 100}%`);
  const geo = $derived(geometrie(beat, proZeile));
  const nummern = $derived(taktnummern(beat));
  /** Ein Takt, der sich allein wiederholt, zeigt alle seine Nummern, sonst wirkt der Sprung zum nächsten wie ein Fehler. */
  const nummer = (t: number) => {
    const a = angabeBei(beat, t);
    return a?.anfang && a.ende ? `${nummern[t - 1]}–${nummern[t - 1] + a.ende - 1}` : nummern[t - 1];
  };
  // Im Editor steht zuoberst die Taktnummer.
  const oben = $derived(ontakt ? 2.4 : 0);
  const takte = (z: Zeile) => Array.from({ length: z.takte }, (_, i) => z.ersterTakt + i);
  const E = 10; // Einheiten pro Zwischenraum, wie in glyphen.ts

  const punktIn = (svg: SVGSVGElement, x: number, y: number) => {
    const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: p.x / E, y: p.y / E };
  };
  function ortVon(e: MouseEvent, z: Zeile): Ort | null {
    const { x, y } = punktIn(e.currentTarget as SVGSVGElement, e.clientX, e.clientY);
    const takt = takte(z).find((t) => x >= geo.takte[t - 1].links && x < geo.takte[t - 1].rechts);
    // Die Vorschau beim Einfügen kann Takte zeigen, die es noch nicht gibt.
    if (!takt || takt > vorhanden.takte) return null;
    return { takt, ticks: (x - geo.takte[takt - 1].null - MASS.kopfbreite / 2) / geo.takte[takt - 1].proTick, linie: -y * 2 };
  }

  const gabelBei = (e: MouseEvent, z: Zeile) => {
    const { x, y } = punktIn(e.currentTarget as SVGSVGElement, e.clientX, e.clientY);
    return z.elemente.find((el) => {
      if (!el.gabel) return false;
      const k = kasten(el);
      return x >= k.x1 - 0.3 && x <= k.x2 + 0.3 && y >= k.y1 - 0.5 && y <= k.y2 + 0.5;
    })?.gabel;
  };

  // Ziehen mit der linken Maustaste spannt einen Rahmen auf, auch über mehrere Zeilen.
  let blatt: HTMLDivElement;
  let anfang: { x: number; y: number } | null = null;
  let rahmen = $state.raw<{ links: number; oben: number; breite: number; hoehe: number } | null>(null);
  let gezogen = false;

  function druecke(e: PointerEvent) {
    gezogen = false;
    if (e.button === 0 && !e.altKey && e.pointerType !== 'touch') anfang = { x: e.clientX, y: e.clientY };
  }
  function ziehe(e: PointerEvent) {
    if (!anfang) return;
    if (!(e.buttons & 1)) return lasseLos();
    if (!gezogen && Math.hypot(e.clientX - anfang.x, e.clientY - anfang.y) < 5) return;
    gezogen = true;
    onort?.(null);
    const [x1, x2] = [anfang.x, e.clientX].sort((a, b) => a - b);
    const [y1, y2] = [anfang.y, e.clientY].sort((a, b) => a - b);
    const b = blatt.getBoundingClientRect();
    rahmen = { links: x1 - b.left, oben: y1 - b.top, breite: x2 - x1, hoehe: y2 - y1 };
    const drin = [...blatt.querySelectorAll<SVGSVGElement>('svg.zeile')].flatMap((svg, i) => {
      const a = punktIn(svg, x1, y1), c = punktIn(svg, x2, y2);
      return zeilen[i].elemente.filter((el) => {
        if (el.art !== 'glyph' || el.skala || el.glyph.startsWith('fahne') || el.glyph === 'punkt') return false;
        const mx = el.x + GLYPHEN[el.glyph].breite / 2;
        return mx >= a.x && mx <= c.x && el.y >= a.y && el.y <= c.y;
      });
    });
    onauswahl?.({
      noten: drin.flatMap((el) => el.note ?? []),
      wiederholungen: [...new Set(drin.flatMap((el) => el.wiederholung ?? []))],
    });
  }
  function lasseLos() { anfang = null; rahmen = null; }

  /** Wechselt den Takt so, dass die angeklickte Zeile unter der Maus bleibt, auch wenn die Leiste dazwischenrückt. */
  async function waehle(t: number, zeile: globalThis.Element | null) {
    const vorher = zeile?.getBoundingClientRect().top;
    ontakt?.(t);
    await tick();
    if (!zeile || vorher === undefined) return;
    scrollBy(0, zeile.getBoundingClientRect().top - vorher);
    // Die Leiste selbst muss sichtbar sein.
    const rand = zeile.parentElement?.previousElementSibling?.getBoundingClientRect().top ?? 0;
    if (rand < 0) scrollBy(0, rand - 8);
  }

  function klick(e: MouseEvent, z: Zeile) {
    if (gezogen) { gezogen = false; return; }
    const ort = ortVon(e, z);
    const gabel = ongabel && !e.altKey ? gabelBei(e, z) : undefined;
    onort?.(gabel ? null : ort);
    if (ort) void waehle(ort.takt, e.currentTarget as globalThis.Element);
    if (gabel) ongabel!(gabel);
    else if (e.altKey) onloeschen?.(); else onsetzen?.();
  }

  const klasse = (el: Element) => {
    if (el.gabel) return ongabel ? 'gabel' : undefined;
    if (el.art === 'text' && el.ort) {
      const { takt: t, start } = el.ort;
      return (einfuegung ?? geist)?.noten.some((n) => n.takt === t && n.start === start) ? 'hier' : el.blass ? 'blass' : undefined;
    }
    if (el.wiederholung) return !einfuegung && auswahl?.wiederholungen.some((w) => w.takt === el.wiederholung!.takt) ? 'treffer' : undefined;
    if (!el.note) return undefined;
    if (treffer && selbe(treffer, el.note)) return 'treffer';
    // In der Vorschau ist nur das Neue blau, nicht auch noch die kopierte Auswahl.
    if ((einfuegung ?? auswahl)?.noten.some((n) => selbe(n, el.note!))) return 'treffer';
    return markiert?.has(el.note.instrument) ? 'markiert' : undefined;
  };
</script>

{#snippet taktkopf(t: number, y: number, g: { links: number; rechts: number })}
  <g class={{ taktkopf: true, aktiv: t === takt }} role="button" tabindex="0" aria-label="Takt {nummer(t)} wählen" aria-pressed={t === takt}
    onclick={(e) => { if (gezogen) return; e.stopPropagation(); void waehle(t, e.currentTarget.closest('svg')); }}
    onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void waehle(t, e.currentTarget.closest('svg')); } }}>
    <rect x={(g.links + 0.3) * E} y={(y - 2.3) * E} width={(g.rechts - g.links - 0.6) * E} height={2 * E} rx="4" />
    <text x={(g.links + 1.1) * E} y={(y - 0.85) * E}>Takt {nummer(t)}</text>
  </g>
{/snippet}

<svelte:window onpointermove={onauswahl && ziehe} onpointerup={onauswahl && lasseLos} onpointercancel={onauswahl && lasseLos} />

<div class="rolle" bind:clientWidth={platz}>
  <div class="blatt" bind:this={blatt} role={onort ? 'group' : 'img'} aria-label="Noten: {beat.titel}, {beat.takte} {beat.takte === 1 ? 'Takt' : 'Takte'}, {beat.noten.length} Noten">
    {#each zeilen as z, i (z.ersterTakt)}
      {#if leiste && takt && takt >= z.ersterTakt && takt < z.ersterTakt + z.takte}
        <div>{@render leiste()}</div>
      {/if}
      <div class="papier weiss" style={groesse}>
      <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
      <svg
        viewBox="0 {(z.oben - oben) * E} {breite * E} {(z.unten - z.oben + oben) * E}"
        class={{ zeile: true, bedienbar: !!onort }}
        data-takt={z.ersterTakt}
        onpointerdown={onauswahl && druecke}
        onpointermove={onort && ((e) => { if (!rahmen) onort(gabelBei(e, z) ? null : ortVon(e, z)); })}
        onpointerleave={onort && (() => onort(null))}
        onclick={onsetzen && ((e) => klick(e, z))}
        oncontextmenu={onrechtsklick && ((e) => { e.preventDefault(); const gabel = gabelBei(e, z); if (gabel) return ongabelweg?.(gabel); onort?.(ortVon(e, z)); onrechtsklick(); })}
      >
        {#if ontakt}
          {#each takte(z) as t (t)}
            {@render taktkopf(t, z.oben, geo.takte[t - 1])}
          {/each}
        {/if}
        <Zeichnung elemente={z.elemente} {klasse} />
        {#if geister[i]}<g class="geist"><Zeichnung elemente={geister[i].elemente} /></g>{/if}
      </svg>
      </div>
    {/each}
    {#if rahmen}
      <div class="rahmen" style="left: {rahmen.links}px; top: {rahmen.oben}px; width: {rahmen.breite}px; height: {rahmen.hoehe}px"></div>
    {/if}
  </div>
</div>

<style>
  .rolle { overflow-x: auto; }
  .blatt { position: relative; }
  /* Im Dark Mode liegt jede Zeile auf weissem Papier, aufeinanderfolgende bilden ein Blatt. */
  @media screen {
    :global([data-thema='dunkel']) .papier { padding: 0 0.9rem; }
    :global([data-thema='dunkel']) .papier:not(.papier + .papier) { padding-top: 0.7rem; border-top-left-radius: 8px; border-top-right-radius: 8px; }
    :global([data-thema='dunkel']) .papier:not(:has(+ .papier)) { padding-bottom: 0.7rem; border-bottom-left-radius: 8px; border-bottom-right-radius: 8px; }
  }
  .zeile { display: block; width: 100%; fill: currentColor; stroke: none; }
  .bedienbar { cursor: crosshair; touch-action: pan-x pan-y; user-select: none; -webkit-user-select: none; }
  .rahmen { position: absolute; border: 1px solid var(--position); background: color-mix(in srgb, var(--position) 12%, transparent); pointer-events: none; }
  .taktkopf { cursor: pointer; font-size: 12px; fill: var(--grau); }
  .taktkopf rect { fill: var(--blech); opacity: 0.55; }
  .taktkopf:hover rect, .taktkopf.aktiv rect { opacity: 1; }
  .taktkopf.aktiv rect { fill: var(--blech-dunkel); }
  .taktkopf.aktiv text { fill: var(--tinte); font-weight: 700; }
  .taktkopf:focus { outline: none; }
  .taktkopf:focus-visible rect { stroke: var(--position); stroke-width: 2; opacity: 1; }
  .geist { color: var(--position); opacity: 0.55; pointer-events: none; }
</style>
