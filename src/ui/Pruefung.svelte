<script lang="ts">
  import { A4, blaetter } from '../lib/blatt.ts';
  import { leseBeat } from '../lib/modell.ts';
  import { ausschnitt, felder, type Notiz } from '../lib/notizen.ts';
  import Blatt from './Blatt.svelte';
  import Handschrift from './Handschrift.svelte';
  import { zustand } from './zustand.svelte.ts';

  /** Zeigt eine Notiz so, wie sie geschrieben wurde, mit den Noten von damals. */
  let { notiz, fassung, weitere, onlegen, onloeschen, onzu }: { notiz: Notiz; fassung: string; weitere: number; onlegen: () => void; onloeschen: () => void; onzu: () => void } = $props();
  const seiten = $derived(blaetter(leseBeat(JSON.parse(fassung)), zustand.schriften));
  const a = $derived(ausschnitt(notiz, felder(seiten)));
</script>

<div class="pruefung" role="group" aria-label="Notiz prüfen">
  <p><strong>So hast du die Notiz geschrieben.</strong> Ihre Takte stehen jetzt anders.{#if weitere} Hier sind noch {weitere} weitere zu prüfen.{/if}</p>
  <div class="bild" style="aspect-ratio: {a.breite} / {a.hoehe}; max-width: calc(38vh * {a.breite / a.hoehe})">
    <div style="width: {(A4.breite / a.breite) * 100}%; transform: translate({(-a.ax / A4.breite) * 100}%, {(-a.ay / A4.hoehe) * 100}%)">
      <Blatt blatt={seiten[a.nr]} />
      <Handschrift notizen={[{ ...notiz, x: a.x, y: a.y }]} />
    </div>
  </div>
  <div class="knoepfe">
    <button class="haupt" onclick={onlegen}>Neu hinlegen</button>
    <button onclick={onloeschen}>Löschen</button>
    <button onclick={onzu}>Später</button>
  </div>
</div>

<style>
  .pruefung { display: grid; gap: 0.7rem; }
  p { margin: 0; }
  .bild { position: relative; width: 100%; overflow: hidden; border: 1px solid #b9c9ca; border-radius: 4px; background: #fff; }
  .bild > div { position: absolute; top: 0; left: 0; }
  .knoepfe { display: flex; flex-wrap: wrap; gap: 0.5rem; }
</style>
