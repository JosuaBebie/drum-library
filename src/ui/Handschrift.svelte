<script lang="ts">
  import { A4, type Blatt } from '../lib/blatt.ts';
  import { DICKE, FARBEN, lage, linie, type Farbe, type Strich } from '../lib/notizen.ts';

  /** Die Notizen auf einem Blatt, `neu` ist der Strich, der gerade entsteht. */
  let { blatt, striche, neu }: { blatt: Blatt; striche: Strich[]; neu: { farbe: Farbe; punkte: number[] } | null } = $props();
  const sichtbar = $derived(striche.flatMap((s) => { const p = lage(blatt, s); return p ? [{ id: s.id, farbe: s.farbe, d: linie(p) }] : []; }));
</script>

<svg viewBox="0 0 {A4.breite} {A4.hoehe}" stroke-width={DICKE} aria-hidden="true">
  {#each sichtbar as s (s.id)}<path d={s.d} stroke={FARBEN[s.farbe]} />{/each}
  {#if neu}<path d={linie(neu.punkte)} stroke={FARBEN[neu.farbe]} />{/if}
</svg>

<style>
  svg { position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none; }
  path { fill: none; stroke-linecap: round; stroke-linejoin: round; }
</style>
