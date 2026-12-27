<script lang="ts">
  import type { Beat } from '../lib/modell.ts';
  import { exportiere } from './export.ts';
  import Notenbild from './Notenbild.svelte';
  import { sichtbar } from './sichtbar.ts';
  import Notensymbol from './Symbol.svelte';
  import { ladeBeat } from './zustand.svelte.ts';

  let { pfad }: { pfad: string } = $props();
  let beat = $state.raw<Beat | null>(null);
  let fehler = $state('');
  let exportiert = $state(false);
  const lade = () => ladeBeat(pfad).then((b) => (beat = b), (e: Error) => (fehler = e.message));
  async function alsPdf() {
    exportiert = true;
    await exportiere(beat!);
    exportiert = false;
  }
</script>

{#if beat}
  {#if beat.song}
    <div class="song">
      <strong>{beat.song.interpret}</strong>
      <span class="tempo"><Notensymbol glyph="knopf48" hoehe={20} box="-1 -36 16 43" /> = {beat.song.tempo}</span>
      {#if beat.song.drummer}<span>Drummer: {beat.song.drummer}</span>{/if}
      {#if beat.song.transcriber}<span>Transcriber: {beat.song.transcriber}</span>{/if}
      <button disabled={exportiert} onclick={alsPdf}>Als PDF exportieren</button>
    </div>
  {/if}
  <Notenbild {beat} />
  {#if beat.notiz}<p class="notiz">{beat.notiz}</p>{/if}
{:else if fehler}
  <p class="fehler">Dieser Beat lässt sich nicht lesen. {fehler}</p>
{:else}
  <div class="platz" {@attach sichtbar(lade)}></div>
{/if}

<style>
  .platz { height: 7rem; }
  .song { display: flex; flex-wrap: wrap; align-items: center; gap: 0.3rem 1.2rem; margin-bottom: 0.4rem; }
  .song button { min-height: 2rem; }
  .tempo { display: inline-flex; align-items: center; gap: 0.35rem; }
  .notiz { max-width: 70ch; color: var(--grau); }
  .fehler { color: #9d2317; }
</style>
