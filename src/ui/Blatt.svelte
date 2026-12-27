<script lang="ts">
  import { A4, RAND, type Blatt } from '../lib/blatt.ts';
  import { GLYPHEN } from '../lib/glyphen.ts';
  import Zeichnung from './Zeichnung.svelte';

  /** Eine A4-Seite, genau so wie sie exportiert wird. */
  let { blatt }: { blatt: Blatt } = $props();
  const ANKER = { links: 'start', mitte: 'middle', rechts: 'end' } as const;
</script>

<svg viewBox="0 0 {A4.breite} {A4.hoehe}" aria-hidden="true">
  {#each blatt.texte as t}
    <text x={t.x} y={t.y} font-size={t.groesse} text-anchor={ANKER[t.anker]} class={t.schrift}>{t.text}</text>
  {/each}
  {#if blatt.tempo}
    <path d={GLYPHEN.knopf48.pfad} transform="translate({blatt.tempo.x} {blatt.tempo.y}) scale({blatt.tempo.punkte / 10})" />
  {/if}
  {#each blatt.zeilen as { zeile, y } (zeile.ersterTakt)}
    <g transform="translate({RAND} {y - zeile.oben * blatt.punkte}) scale({blatt.punkte / 10})"><Zeichnung elemente={zeile.elemente} /></g>
  {/each}
</svg>

<style>
  svg { display: block; width: 100%; background: #fff; color: #000; fill: currentColor; }
  .titel { font-family: Syne, sans-serif; font-weight: 700; }
  .interpret { font-family: Syne, sans-serif; font-weight: 500; }
  .fett { font-weight: 700; }
</style>
