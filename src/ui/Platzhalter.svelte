<script lang="ts">
  import type { Gesperrt } from '../lib/pfade.ts';
  import Notensymbol from './Symbol.svelte';

  /** Fremdes Stück auf der öffentlichen Seite: nur Angaben, nie Noten. */
  let { song }: { song: Gesperrt } = $props();
</script>

<div class="song">
  {#if song.interpret}<strong>{song.interpret}</strong>{/if}
  {#if song.tempo}<span class="tempo"><Notensymbol glyph="knopf48" hoehe={20} box="-1 -36 16 43" /> = {song.tempo}</span>{/if}
  {#if song.drummer}<span>Drummer: {song.drummer}</span>{/if}
  <span>{song.takte} {song.takte === 1 ? 'Takt' : 'Takte'}</span>
</div>
<div class="blatt">
  <svg viewBox="0 0 400 88" preserveAspectRatio="none" aria-hidden="true">
    {#each [0, 1] as z}{#each [0, 1, 2, 3, 4] as l}<path d="M0 {10 + z * 48 + l * 5}h400" />{/each}{/each}
  </svg>
  <p>Die Noten sind wegen des Urheberrechts nicht öffentlich.</p>
</div>

<style>
  .song { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem 1.2rem; }
  .tempo { display: inline-flex; align-items: center; gap: 0.35rem; }
  .blatt { position: relative; display: grid; place-items: center; max-width: 40rem; min-height: 8.5rem; margin-top: 0.8rem; overflow: hidden; border-radius: 6px; background: #fff; }
  svg { position: absolute; inset: 0; width: 100%; height: 100%; }
  path { stroke: #c3cfd0; stroke-width: 1; vector-effect: non-scaling-stroke; }
  p { position: relative; margin: 1rem; color: #33484b; text-align: center; }
</style>
