<script lang="ts" module>
  /** Ort der Maus im Notenbild: ticks ist noch nicht eingerastet, linie ist ein Kommawert. */
  export interface Ort { takt: number; ticks: number; linie: number }
  export interface Auswahl { noten: Note[]; wiederholungen: Wiederholung[] }
</script>

<script lang="ts">
  import { tick, type Snippet } from 'svelte';
  import { selbe } from '../lib/bearbeiten.ts';
  import { GLYPHEN } from '../lib/glyphen.ts';
  import type { Beat, Note, Wiederholung } from '../lib/modell.ts';
  import { geometrie, MASS, notenbild, ZEILENBREITE, zeitX, type Element, type Zeile } from '../lib/notenbild.ts';
  import { zaehlung } from '../lib/zeit.ts';

  let { beat, fest = false, proZeile, geist = null, treffer = null, markiert, auswahl, takt, schritt, onort, onsetzen, onloeschen, onrechtsklick, onauswahl, ontakt, leiste }: {
    beat: Beat;
    fest?: boolean;
    proZeile?: number;
    /** Vorschau: der Beat, wie er danach wäre, und die Noten, die neu dazukämen. */
    geist?: { beat: Beat; noten: Note[] } | null;
    treffer?: Note | null;
    markiert?: Set<string>;
    auswahl?: Auswahl;
    /** Der Takt, für den Taktart und Wiederholung gelten. */
    takt?: number;
    /** Abstand der Zählzahlen unter den Noten. */
    schritt?: number;
    onort?: (ort: Ort | null) => void;
    onsetzen?: () => void;
    onloeschen?: () => void;
    onrechtsklick?: () => void;
    onauswahl?: (auswahl: Auswahl) => void;
    ontakt?: (takt: number) => void;
    /** Steht über der Zeile mit dem gewählten Takt. */
    leiste?: Snippet;
  } = $props();

  const zeilen = $derived(notenbild(beat, { fest, proZeile }));
  const geister = $derived(geist ? notenbild(geist.beat, { fest, proZeile, nur: geist.noten }) : []);
  // Im Editor wird auf die vorhandenen Takte zugeschnitten und vergrössert, damit sich die Linien gut treffen lassen.
  const breite = $derived(Math.max(...zeilen.map((z) => z.breite)));
  // Sonst sind alle Takte in der ganzen Library gleich breit: ein Viertel der Zeile, auf kleinen Bildschirmen
  // mindestens so breit, dass sich nichts überlappt (dann scrollt die Zeile).
  const anteil = $derived(breite / ZEILENBREITE);
  const groesse = $derived(fest
    ? `width: 100%; min-width: ${breite * 8}px; max-width: ${breite * 12}px`
    : `width: max(${anteil * 100}%, ${anteil * 900}px)`);
  const geo = $derived(geometrie(beat, proZeile));
  // Im Editor steht über den Noten die Taktnummer und darunter die Zählung.
  const oben = $derived(ontakt ? 2.4 : 0);
  const unten = $derived(schritt ? 1.8 : 0);
  const takte = (z: Zeile) => Array.from({ length: z.takte }, (_, i) => z.ersterTakt + i);
  const istWiederholung = (t: number) => beat.wiederholungen.some((w) => t >= w.takt && t < w.takt + w.takte);
  const E = 10; // Einheiten pro Zwischenraum, wie in glyphen.ts

  const punktIn = (svg: SVGSVGElement, x: number, y: number) => {
    const p = new DOMPoint(x, y).matrixTransform(svg.getScreenCTM()!.inverse());
    return { x: p.x / E, y: p.y / E };
  };
  function ortVon(e: MouseEvent, z: Zeile): Ort | null {
    const { x, y } = punktIn(e.currentTarget as SVGSVGElement, e.clientX, e.clientY);
    const takt = takte(z).find((t) => x >= geo.takte[t - 1].links && x < geo.takte[t - 1].rechts);
    if (!takt) return null;
    return { takt, ticks: (x - geo.takte[takt - 1].null - MASS.kopfbreite / 2) / geo.proTick, linie: -y * 2 };
  }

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
        if (el.art !== 'glyph' || el.glyph.startsWith('fahne') || el.glyph === 'punkt') return false;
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
    const rand = zeile.previousElementSibling?.getBoundingClientRect().top ?? 0;
    if (rand < 0) scrollBy(0, rand - 8);
  }

  function klick(e: MouseEvent, z: Zeile) {
    if (gezogen) { gezogen = false; return; }
    const ort = ortVon(e, z);
    onort?.(ort);
    if (ort) void waehle(ort.takt, e.currentTarget as globalThis.Element);
    if (e.altKey) onloeschen?.(); else onsetzen?.();
  }

  const klasse = (el: Element) => {
    if (el.wiederholung) return auswahl?.wiederholungen.some((w) => w.takt === el.wiederholung!.takt) ? 'treffer' : undefined;
    if (!el.note) return undefined;
    if (treffer && selbe(treffer, el.note)) return 'treffer';
    if (auswahl?.noten.some((n) => selbe(n, el.note!))) return 'treffer';
    return markiert?.has(el.note.instrument) ? 'markiert' : undefined;
  };
</script>

{#snippet zeichne(elemente: Element[])}
  {#each elemente as el}
    {#if el.art === 'glyph'}
      <path d={GLYPHEN[el.glyph].pfad} transform="translate({el.x * E} {el.y * E})" class={klasse(el)} />
    {:else if el.art === 'linie'}
      <line x1={el.x1 * E} y1={el.y1 * E} x2={el.x2 * E} y2={el.y2 * E} stroke-width={el.dicke * E} class={klasse(el)} />
    {:else if el.art === 'flaeche'}
      <rect x={el.x * E} y={el.y * E} width={el.b * E} height={el.h * E} />
    {:else if el.art === 'strich'}
      <path d={el.pfad} transform="translate({el.x * E} {el.y * E})" stroke-width={el.dicke * E} class={['strich', klasse(el)]} />
    {:else}
      <circle cx={el.x * E} cy={el.y * E} r={el.r * E} class={['ring', klasse(el)]} />
    {/if}
  {/each}
{/snippet}

{#snippet taktkopf(t: number, y: number, g: { links: number; rechts: number })}
  <g class={{ taktkopf: true, aktiv: t === takt }} role="button" tabindex="0" aria-label="Takt {t} wählen" aria-pressed={t === takt}
    onclick={(e) => { if (gezogen) return; e.stopPropagation(); void waehle(t, e.currentTarget.closest('svg')); }}
    onkeydown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); void waehle(t, e.currentTarget.closest('svg')); } }}>
    <rect x={(g.links + 0.3) * E} y={(y - 2.3) * E} width={(g.rechts - g.links - 0.6) * E} height={2 * E} rx="4" />
    <text x={(g.links + 1.1) * E} y={(y - 0.85) * E}>Takt {t}</text>
  </g>
{/snippet}

<svelte:window onpointermove={onauswahl && ziehe} onpointerup={onauswahl && lasseLos} onpointercancel={onauswahl && lasseLos} />

<div class="rolle">
  <div class="blatt" bind:this={blatt} role={onort ? 'group' : 'img'} aria-label="Noten: {beat.titel}, {beat.takte} {beat.takte === 1 ? 'Takt' : 'Takte'}, {beat.noten.length} Noten">
    {#each zeilen as z, i (z.ersterTakt)}
      {#if leiste && takt && takt >= z.ersterTakt && takt < z.ersterTakt + z.takte}
        <div>{@render leiste()}</div>
      {/if}
      <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
      <svg style={groesse}
        viewBox="0 {(z.oben - oben) * E} {breite * E} {(z.unten - z.oben + oben + unten) * E}"
        class={{ zeile: true, bedienbar: !!onort }}
        onpointerdown={onauswahl && druecke}
        onpointermove={onort && ((e) => { if (!rahmen) onort(ortVon(e, z)); })}
        onpointerleave={onort && (() => onort(null))}
        onclick={onsetzen && ((e) => klick(e, z))}
        oncontextmenu={onrechtsklick && ((e) => { e.preventDefault(); onort?.(ortVon(e, z)); onrechtsklick(); })}
      >
        {#if ontakt}
          {#each takte(z) as t (t)}
            {@render taktkopf(t, z.oben, geo.takte[t - 1])}
          {/each}
        {/if}
        {@render zeichne(z.elemente)}
        {#if schritt}
          <g class="zaehlung" aria-hidden="true">
            {#each takte(z).filter((t) => !istWiederholung(t)) as t (t)}
              {#each zaehlung(beat.taktarten[t - 1], schritt) as { start, text } (start)}
                <text x={(zeitX(geo, t, start) + MASS.kopfbreite / 2) * E} y={(z.unten + 0.9) * E}
                  class={{ schlag: /\d/.test(text), hier: geist?.noten.some((n) => n.takt === t && n.start === start) }}>{text}</text>
              {/each}
            {/each}
          </g>
        {/if}
        {#if geister[i]}<g class="geist">{@render zeichne(geister[i].elemente)}</g>{/if}
      </svg>
    {/each}
    {#if rahmen}
      <div class="rahmen" style="left: {rahmen.links}px; top: {rahmen.oben}px; width: {rahmen.breite}px; height: {rahmen.hoehe}px"></div>
    {/if}
  </div>
</div>

<style>
  .rolle { overflow-x: auto; }
  .blatt { position: relative; }
  .zeile { display: block; fill: currentColor; stroke: none; }
  line, .ring { stroke: currentColor; }
  .ring { fill: none; stroke-width: 1.4; }
  .bedienbar { cursor: crosshair; touch-action: pan-x pan-y; user-select: none; -webkit-user-select: none; }
  .rahmen { position: absolute; border: 1px solid var(--position); background: color-mix(in srgb, var(--position) 12%, transparent); pointer-events: none; }
  .zaehlung { font-size: 11px; text-anchor: middle; fill: var(--grau); pointer-events: none; }
  .schlag { font-weight: 750; fill: var(--tinte); }
  .zaehlung .hier { font-weight: 750; fill: var(--position); }
  .taktkopf { cursor: pointer; font-size: 12px; fill: var(--grau); }
  .taktkopf rect { fill: var(--blech); opacity: 0.55; }
  .taktkopf:hover rect, .taktkopf.aktiv rect { opacity: 1; }
  .taktkopf.aktiv rect { fill: var(--blech-dunkel); }
  .taktkopf.aktiv text { fill: var(--tinte); font-weight: 700; }
  .taktkopf:focus { outline: none; }
  .taktkopf:focus-visible rect { stroke: var(--position); stroke-width: 2; opacity: 1; }
  .geist { color: var(--position); opacity: 0.55; pointer-events: none; }
  .treffer { color: var(--position); }
  .markiert { color: var(--kopf); }
  path.treffer, path.markiert { fill: currentColor; }
  path.strich { fill: none; stroke: currentColor; }
</style>
