<script lang="ts">
  import { A4 } from '../lib/blatt.ts';
  import { DICKE, FARBEN, linie, type Zug } from '../lib/notizen.ts';

  /** Die Notizen auf einem Blatt, `neu` ist der Zug, der gerade entsteht. */
  let { notizen, neu = null }: { notizen: { id: string; zuege: Zug[]; x: number; y: number }[]; neu?: Zug | null } = $props();
</script>

<svg class="handschrift" viewBox="0 0 {A4.breite} {A4.hoehe}" stroke-width={DICKE} aria-hidden="true">
  {#each notizen as n (n.id)}
    <g transform="translate({n.x} {n.y})">{#each n.zuege as z}<path d={linie(z.punkte)} stroke={FARBEN[z.farbe]} />{/each}</g>
  {/each}
  {#if neu}<path d={linie(neu.punkte)} stroke={FARBEN[neu.farbe]} />{/if}
</svg>

<style>
  svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  path { fill: none; stroke-linecap: round; stroke-linejoin: round; }
</style>
