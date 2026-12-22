<script lang="ts" module>
  /** Ort der Maus im Notenbild: ticks ist noch nicht eingerastet, linie ist ein Kommawert. */
  export interface Ort { takt: number; ticks: number; linie: number }
</script>

<script lang="ts">
  import { GLYPHEN } from '../lib/glyphen.ts';
  import type { Beat, Note } from '../lib/modell.ts';
  import { MASS, notenbild, ZEILENBREITE, type Element, type Zeile } from '../lib/notenbild.ts';
  import { taktLaenge } from '../lib/zeit.ts';

  let { beat, fest = false, geist = null, treffer = null, markiert, onort, onsetzen, onloeschen }: {
    beat: Beat;
    fest?: boolean;
    geist?: Beat | null;
    treffer?: Note | null;
    markiert?: Set<string>;
    onort?: (ort: Ort | null) => void;
    onsetzen?: () => void;
    onloeschen?: () => void;
  } = $props();

  const zeilen = $derived(notenbild(beat, { fest }));
  const geister = $derived(geist ? notenbild(geist, { fest, nurNoten: true }) : []);
  // Im Editor wird auf die vorhandenen Takte zugeschnitten und vergrössert, damit sich die Linien gut treffen lassen.
  const breite = $derived(MASS.kopf + Math.max(...zeilen.map((z) => z.takte)) * MASS.takt + 0.3);
  // Sonst sind alle Takte in der ganzen Library gleich breit: ein Viertel der Zeile, auf kleinen Bildschirmen
  // mindestens so breit, dass sich nichts überlappt (dann scrollt die Zeile).
  const anteil = $derived(breite / ZEILENBREITE);
  const groesse = $derived(fest
    ? `min-width: ${breite * 8}px; max-width: ${breite * 12}px`
    : `width: max(${anteil * 100}%, ${anteil * 900}px)`);
  const E = 10; // Einheiten pro Zwischenraum, wie in glyphen.ts

  function ortVon(e: MouseEvent, z: Zeile): Ort | null {
    const svg = e.currentTarget as SVGSVGElement;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.getScreenCTM()!.inverse());
    const x = p.x / E - MASS.kopf;
    const i = Math.floor(x / MASS.takt);
    if (i < 0 || i >= z.takte) return null;
    const imTakt = x - i * MASS.takt - MASS.randLinks - MASS.kopfbreite / 2;
    return { takt: z.ersterTakt + i, ticks: (imTakt / MASS.innen) * taktLaenge(beat.taktart), linie: (-p.y / E) * 2 };
  }

  const klasse = (el: Element) => {
    if (!el.note) return undefined;
    const t = treffer;
    if (t && t.instrument === el.note.instrument && t.takt === el.note.takt && t.start === el.note.start) return 'treffer';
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
    {:else}
      <circle cx={el.x * E} cy={el.y * E} r={el.r * E} class={['ring', klasse(el)]} />
    {/if}
  {/each}
{/snippet}

<div class="rolle">
  <div class="blatt" style={groesse} role="img" aria-label="Noten: {beat.titel}, {beat.takte} {beat.takte === 1 ? 'Takt' : 'Takte'}, {beat.noten.length} Noten">
    {#each zeilen as z, i (z.ersterTakt)}
      <!-- svelte-ignore a11y_no_static_element_interactions, a11y_click_events_have_key_events -->
      <svg
        viewBox="0 {z.oben * E} {breite * E} {(z.unten - z.oben) * E}"
        class={{ bedienbar: !!onort }}
        onpointermove={onort && ((e) => onort(ortVon(e, z)))}
        onpointerleave={onort && (() => onort(null))}
        onclick={onsetzen && ((e) => { onort?.(ortVon(e, z)); if (e.altKey) onloeschen?.(); else onsetzen(); })}
        oncontextmenu={onloeschen && ((e) => { e.preventDefault(); onort?.(ortVon(e, z)); onloeschen(); })}
      >
        {@render zeichne(z.elemente)}
        {#if geister[i]}<g class="geist">{@render zeichne(geister[i].elemente)}</g>{/if}
      </svg>
    {/each}
  </div>
</div>

<style>
  .rolle { overflow-x: auto; }
  svg { display: block; width: 100%; fill: currentColor; stroke: none; }
  line, .ring { stroke: currentColor; }
  .ring { fill: none; stroke-width: 1.4; }
  .bedienbar { cursor: crosshair; touch-action: pan-x pan-y; }
  .geist { color: var(--position); opacity: 0.55; pointer-events: none; }
  .treffer { color: var(--position); }
  .markiert { color: var(--kopf); }
  path.treffer, path.markiert { fill: currentColor; }
</style>
