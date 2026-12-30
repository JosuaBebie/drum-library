<script lang="ts">
  import { elternpfad } from '../lib/pfade.ts';
  import { ordnerAnlegen } from './aktionen.ts';
  import Baum from './Baum.svelte';
  import EinstellungenSeite from './EinstellungenSeite.svelte';
  import Editor from './Editor.svelte';
  import Fragefenster from './Fragefenster.svelte';
  import KeySeite from './KeySeite.svelte';
  import NotenSeite from './NotenSeite.svelte';
  import { offline, starteOffline } from './offline.svelte.ts';
  import Ordnerseite from './Ordnerseite.svelte';
  import Suche from './Suche.svelte';
  import { ladeBaum, ladeEinstellungen, link, LOKAL, zustand } from './zustand.svelte.ts';

  void ladeBaum();
  void ladeEinstellungen();
  starteOffline();
  const seite = $derived(zustand.seite);
  const aktiv = $derived(seite.art === 'ordner' ? seite.pfad : seite.art === 'beat' ? elternpfad(seite.pfad) : null);
  let menue = $state(false);
  $effect(() => { void seite; void zustand.gesucht; menue = false; });
</script>

<!-- Im Editor macht der Ordnerbaum Platz für die Noten. -->
<div class={['rahmen', { breit: seite.art === 'beat' }]}>
  <nav aria-label="Kapitel" class={{ menue }}>
    <div class="kopf">
      <a class="marke" href={link('ordner', '')}>Drum Notebook</a>
      <button class="auf" aria-expanded={menue} onclick={() => (menue = !menue)}>Kapitel</button>
    </div>
    <div class="inhalt">
      <Suche>
        <Baum eintraege={zustand.baum} {aktiv} />
        {#if LOKAL}<button class="neu nurlokal" onclick={() => ordnerAnlegen('')}>Neues Kapitel</button>{/if}
      </Suche>
      <div class="fuss">
        {#if LOKAL}<a href="#/key" aria-current={seite.art === 'key' ? 'page' : undefined}>Notation Key</a>{:else}<a href="#/noten" aria-current={seite.art === 'noten' ? 'page' : undefined}>{zustand.entsperrt ? 'Meine Noten' : 'Noten entsperren'}</a>{/if}
        <a href="#/einstellungen" aria-current={seite.art === 'einstellungen' ? 'page' : undefined}>Einstellungen</a>
      </div>
    </div>
  </nav>

  <main>
    {#if seite.art === 'key'}
      <KeySeite />
    {:else if seite.art === 'einstellungen'}
      <EinstellungenSeite />
    {:else if seite.art === 'noten'}
      <NotenSeite />
    {:else if seite.art === 'beat'}
      <Editor pfad={seite.pfad} />
    {:else if zustand.geladen}
      <Ordnerseite pfad={seite.pfad} />
    {/if}
  </main>
</div>

{#if zustand.meldung}
  <div class={['meldung', { fehler: zustand.meldung.fehler }]} role={zustand.meldung.fehler ? 'alert' : 'status'}>
    {zustand.meldung.text}
    {#if zustand.meldung.fehler}<button onclick={() => (zustand.meldung = null)}>Schliessen</button>{/if}
  </div>
{/if}
{#if offline.neueVersion && !zustand.meldung}
  <div class="meldung" role="status">Es gibt einen neuen Stand. <button onclick={() => location.reload()}>Neu laden</button></div>
{/if}
<Fragefenster />

<style>
  .rahmen { display: grid; grid-template-columns: 15.5rem minmax(0, 1fr); min-height: 100vh; }
  nav { position: sticky; top: 0; display: flex; flex-direction: column; height: 100dvh; overflow-y: auto; padding: 1.5rem 0.9rem; background: var(--leiste); color: #e9f2f2; }
  .marke { display: block; padding: 0 0.6rem; font-size: 1.3rem; font-weight: 800; letter-spacing: -0.02em; text-decoration: none; color: #fff; }
  .inhalt { flex: 1; display: flex; flex-direction: column; align-items: stretch; margin-top: 1.4rem; }
  .auf { display: none; }
  .neu { justify-content: flex-start; margin-top: 0.4rem; padding: 0.3rem 0.6rem 0.3rem 1.7rem; border: 0; background: none; color: inherit; opacity: 0.75; }
  .neu:hover { background: #ffffff14; opacity: 1; }
  .fuss { margin-top: auto; padding-top: 1.4rem; }
  .fuss a { display: block; padding: 0.4rem 0.6rem; border-radius: 6px; text-decoration: none; }
  .fuss a:hover { background: #ffffff14; }
  .fuss a[aria-current] { background: var(--gewaehlt); color: #123f45; font-weight: 650; }
  nav :global(:focus-visible) { outline-color: #fff; }
  main { min-width: 0; padding: 2rem clamp(1rem, 2.5vw, 2.6rem) 6rem; }
  .meldung {
    position: fixed; left: 50%; bottom: 1.4rem; translate: -50% 0; z-index: 5; display: flex; align-items: center; gap: 1rem;
    max-width: calc(100vw - 2rem); padding: 0.7rem 1.1rem; border-radius: 8px; background: var(--lack); color: #fff; box-shadow: 0 8px 30px #0b2a2e55;
  }
  .fehler { background: #9d2317; }
  .meldung button { min-height: 2rem; background: none; color: inherit; border-color: #ffffff80; }
  /* Im Hochformat ist die Leiste nur so breit wie der Name, links und rechts mit gleich viel Rand. */
  @media (orientation: portrait) {
    .rahmen { grid-template-columns: max-content minmax(0, 1fr); }
    .inhalt { width: 0; min-width: 100%; }
  }
  .breit { grid-template-columns: minmax(0, 1fr); }
  .breit nav { display: none; }
  @media (max-width: 900px) {
    .rahmen { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto 1fr; }
    nav { z-index: 4; height: auto; max-height: 100vh; padding: 0.6rem 0.7rem; }
    .kopf { display: flex; justify-content: space-between; align-items: center; }
    .auf { display: inline-flex; background: none; border-color: #ffffff60; }
    .inhalt { display: none; margin-top: 0.7rem; }
    .menue .inhalt { display: flex; }
    main { padding-top: 1.3rem; }
  }
  @media print { .rahmen { display: block; } main { padding: 0; } }
</style>
