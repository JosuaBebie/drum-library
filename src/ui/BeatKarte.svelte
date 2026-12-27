<script lang="ts">
  import type { Beat } from '../lib/modell.ts';
  import { blaetter } from '../lib/blatt.ts';
  import Blatt from './Blatt.svelte';
  import { exportiere } from './export.ts';
  import Notenbild from './Notenbild.svelte';
  import { sichtbar } from './sichtbar.ts';
  import Notensymbol from './Symbol.svelte';
  import { ladeBeat, zustand } from './zustand.svelte.ts';

  let { pfad }: { pfad: string } = $props();
  let beat = $state.raw<Beat | null>(null);
  let fehler = $state('');
  let exportiert = $state(false);
  const seiten = $derived(beat?.song ? blaetter(beat, zustand.schriften) : []);
  let gross = $state(false);
  /** Öffnet die grosse Ansicht bei der angeklickten Seite. */
  let zuSeite = 0;
  const zeige = (d: HTMLDialogElement) => { d.showModal(); d.querySelectorAll('.seite')[zuSeite]?.scrollIntoView(); };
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
      <button disabled={exportiert} onclick={alsPdf}>Als PDF exportieren</button>
    </div>
    <div class="blaetter">
      {#each seiten as blatt, i}
        <button aria-label="Seite {i + 1} von {seiten.length} gross anzeigen" onclick={() => { zuSeite = i; gross = true; }}><Blatt {blatt} /></button>
      {/each}
    </div>
    {#if gross}
      <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_noninteractive_element_interactions -->
      <dialog {@attach zeige} aria-label={beat.titel} onclose={() => (gross = false)} onclick={(e) => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <button class="zu" onclick={(e) => e.currentTarget.closest('dialog')!.close()}>Schliessen</button>
        {#each seiten as blatt}<div class="seite"><Blatt {blatt} /></div>{/each}
      </dialog>
    {/if}
  {:else}
    <Notenbild {beat} />
    {#if beat.notiz}<p class="notiz">{beat.notiz}</p>{/if}
  {/if}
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
  .blaetter { display: flex; flex-wrap: wrap; gap: 0.9rem; margin-top: 0.8rem; }
  .blaetter button { display: block; width: 13.5rem; min-height: 0; padding: 0; overflow: hidden; border-radius: 3px; box-shadow: 0 1px 5px #0b2a2e2b; cursor: zoom-in; }
  dialog { width: min(62rem, 100vw); max-width: none; height: 100dvh; max-height: none; margin: 0 auto; padding: 0 0 2rem; overflow: auto; border: 0; background: none; }
  dialog::backdrop { background: #0b2a2ecc; }
  .zu { position: sticky; z-index: 1; top: 0.8rem; left: 100%; margin: 0.8rem 0.8rem -3.15rem 0; }
  /* Auf dem Handy lieber seitwärts scrollen als unlesbar klein. */
  .seite { min-width: 44rem; margin-bottom: 1.2rem; }
  .notiz { max-width: 70ch; color: var(--grau); }
  .fehler { color: var(--fehler); }
</style>
