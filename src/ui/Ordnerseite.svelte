<script lang="ts">
  import { blaetter } from '../lib/blatt.ts';
  import { taktspuren } from '../lib/notizen.ts';
  import { elternpfad, type Eintrag } from '../lib/pfade.ts';
  import { beatAnlegen, importiereDateien, importierePdf, loeschen, ordnerAnlegen, songAnlegen, umbenennen, verschieben } from './aktionen.ts';
  import BeatKarte from './BeatKarte.svelte';
  import Grossansicht from './Grossansicht.svelte';
  import PdfKarte from './PdfKarte.svelte';
  import Platzhalter from './Platzhalter.svelte';
  import Startgrafik from './Startgrafik.svelte';
  import { api, finde, ladeBeat, link, LOKAL, melde, tue, zustand } from './zustand.svelte.ts';

  let { pfad }: { pfad: string } = $props();

  const selbst = $derived.by(() => { const e = pfad ? finde(pfad) : undefined; return e?.art === 'ordner' ? e : undefined; });
  const kinder = $derived(pfad ? (selbst?.kinder ?? []) : zustand.baum);
  const unterordner = $derived(kinder.filter((e) => e.art === 'ordner'));
  const inhalt = $derived(kinder.filter((e) => e.art !== 'ordner'));

  const songs = $derived(/^songs?$/i.test(pfad.split('/')[0]));

  /** Die Songs eines Kapitels, gross hintereinander. */
  let spiel = $state.raw<null | { songs: { pfad: string; titel: string; seiten: ReturnType<typeof blaetter>; spuren: string[] }[]; start: { song: number; seite: number } }>(null);
  $effect(() => { void pfad; spiel = null; });
  const spielbar = (e: Eintrag) => e.art === 'beat' && !e.gesperrt;
  async function spiele(kapitel: Eintrag[], ab?: string, seite = 0) {
    const hier = pfad;
    const geladen = await Promise.all(kapitel.filter(spielbar).map(async (e) => {
      try {
        const beat = await ladeBeat(e.pfad);
        return beat.song ? [{ pfad: e.pfad, titel: beat.titel, seiten: blaetter(beat, zustand.schriften), spuren: taktspuren(beat) }] : [];
      } catch { return []; } // Was nicht lesbar ist, steht mit dem Grund schon auf der Kapitelseite.
    }));
    if (hier !== pfad) return;
    const lieder = geladen.flat();
    const song = ab ? lieder.findIndex((l) => l.pfad === ab) : 0;
    if (!lieder[song]) return melde(ab ? 'Dieser Song lässt sich nicht laden' : 'In diesem Kapitel ist kein Song zum Durchspielen', true);
    spiel = { songs: lieder, start: { song, seite: Math.min(seite, lieder[song].seiten.length - 1) } };
  }

  /** Zeigt das gesuchte Stück. Was darüber steht, lädt noch und wird dabei höher, darum rückt die Seite eine Weile nach. */
  let seite = $state<HTMLElement>();
  $effect(() => {
    const ziel = zustand.gesucht?.pfad;
    if (!ziel || !seite || !inhalt.some((e) => e.pfad === ziel)) return;
    const stueck = [...seite.querySelectorAll<HTMLElement>('article')].find((a) => a.dataset.pfad === ziel);
    if (!stueck) return;
    const o = new ResizeObserver(() => stueck.scrollIntoView({ block: 'start', behavior: 'instant' }));
    o.observe(seite);
    const ARTEN = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
    const seit = performance.now();
    // Der Tastendruck, der hierher geführt hat, ist noch unterwegs und zählt nicht.
    const fertig = (e?: Event) => { if (!e || e.timeStamp > seit) zustand.gesucht = null; };
    for (const art of ARTEN) addEventListener(art, fertig, { passive: true });
    const uhr = setTimeout(() => fertig(), 4000);
    return () => { o.disconnect(); clearTimeout(uhr); for (const art of ARTEN) removeEventListener(art, fertig); };
  });

  let alles = $state(localStorage.getItem('unterkapitel') === 'ja');
  $effect(() => localStorage.setItem('unterkapitel', alles ? 'ja' : 'nein'));

  let gezogen = $state<Eintrag | null>(null);
  let ueber = $state('');
  let dateiDrueber = $state(false);

  async function ablegen(ziel: Eintrag) {
    const quelle = gezogen;
    gezogen = null; ueber = '';
    if (!quelle || quelle.pfad === ziel.pfad) return;
    const namen = kinder.map((k) => k.datei);
    const nachUnten = namen.indexOf(quelle.datei) < namen.indexOf(ziel.datei);
    const rest = namen.filter((n) => n !== quelle.datei);
    rest.splice(rest.indexOf(ziel.datei) + (nachUnten ? 1 : 0), 0, quelle.datei);
    await tue(() => api.reihenfolge(pfad, rest));
  }
  const mitDateien = (e: DragEvent) => LOKAL && !!e.dataTransfer?.types.includes('Files');

  const zahl = (n: number, eins: string, viele: string) => (n ? [`${n} ${n === 1 ? eins : viele}`] : []);
  /** Was in einem Unterkapitel liegt, zum Beispiel «2 Unterkapitel, 5 Songs». */
  function umfang(e: Eintrag) {
    const ordner = e.kinder!.filter((k) => k.art === 'ordner').length;
    const rest = e.kinder!.length - ordner;
    return [...zahl(ordner, 'Unterkapitel', 'Unterkapitel'), ...(songs ? zahl(rest, 'Song', 'Songs') : zahl(rest, 'Eintrag', 'Einträge'))].join(', ') || 'leer';
  }

  const oeffne = (p: string | null) => { if (p !== null) location.hash = link('ordner', p); };
</script>

{#snippet ziehbar(e: Eintrag)}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <span class="griff nurlokal" draggable="true" title="Ziehen, um die Reihenfolge zu ändern"
    ondragstart={(ev) => { gezogen = e; ev.dataTransfer!.effectAllowed = 'move'; ev.dataTransfer!.setData('text/plain', e.name); }}
    ondragend={() => { gezogen = null; ueber = ''; }}>
    <svg viewBox="0 0 8 14" width="8" aria-hidden="true"><path d="M1.5 2h0M6.5 2h0M1.5 7h0M6.5 7h0M1.5 12h0M6.5 12h0" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" /></svg>
  </span>
{/snippet}

{#snippet stueck(e: Eintrag, sortierbar: boolean, kapitel: Eintrag[])}
  <article data-pfad={e.pfad} class={{ ueber: sortierbar && ueber === e.pfad, gefunden: zustand.gesucht?.pfad === e.pfad }}
    ondragover={(ev) => { if (sortierbar && gezogen && gezogen.art !== 'ordner') { ev.preventDefault(); ueber = e.pfad; } }}
    ondrop={(ev) => { if (sortierbar && gezogen && gezogen.art !== 'ordner') { ev.preventDefault(); void ablegen(e); } }}>
    <header>
      {#if LOKAL && sortierbar}{@render ziehbar(e)}{/if}
      <h2>{e.name}</h2>
      {#if LOKAL}
        <div class="werkzeug nurlokal">
          {#if e.art === 'beat'}<a class="leise" href={link('beat', e.pfad)}>Bearbeiten</a>{/if}
          {#if e.art === 'pdf'}<button class="leise" onclick={() => importierePdf(e)}>In Noten übertragen</button>{/if}
          <button class="leise" onclick={() => umbenennen(e)}>Umbenennen</button>
          <button class="leise" onclick={() => verschieben(e)}>Verschieben</button>
          <button class="leise" onclick={() => loeschen(e)}>Löschen</button>
        </div>
      {/if}
    </header>
    {#if e.gesperrt}<Platzhalter song={e.gesperrt} />{:else if e.art === 'beat'}<BeatKarte pfad={e.pfad} ongross={(seite) => spiele(kapitel, e.pfad, seite)} />{:else}<PdfKarte pfad={e.pfad} name={e.name} />{/if}
  </article>
{/snippet}

{#snippet einblenden()}<input type="checkbox" bind:checked={alles} /> {pfad ? 'Inhalt der Unterkapitel zeigen' : 'Unterkapitel einblenden'}{/snippet}

{#snippet kapitel(e: Eintrag)}
  <section>
    <h2 class="kapitel"><a href={link('ordner', e.pfad)}>{e.pfad.slice(pfad ? pfad.length + 1 : 0).split('/').join(' / ')}</a></h2>
    {#each e.kinder!.filter((k) => k.art !== 'ordner') as k (k.pfad)}{@render stueck(k, false, e.kinder!)}{/each}
    {#each e.kinder!.filter((k) => k.art === 'ordner') as k (k.pfad)}{@render kapitel(k)}{/each}
  </section>
{/snippet}

<svelte:head><title>{selbst?.name ?? 'Drum Notebook'}</title></svelte:head>

{#if pfad && !selbst}
  <h1>Dieses Kapitel gibt es nicht</h1>
  <p class="leer">Es wurde umbenannt, verschoben oder gelöscht. <a href={link('ordner', '')}>Zur obersten Ebene</a></p>
{:else}
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class={['seite', { dateiDrueber }]} bind:this={seite}
    ondragover={(e) => { if (mitDateien(e)) { e.preventDefault(); dateiDrueber = true; } }}
    ondragleave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) dateiDrueber = false; }}
    ondrop={(e) => { if (mitDateien(e)) { e.preventDefault(); dateiDrueber = false; void importiereDateien(pfad, [...e.dataTransfer!.files]); } }}>
    <header class="titel">
      <h1>{selbst?.name ?? 'Alle Kapitel'}</h1>
      {#if songs && inhalt.filter(spielbar).length > 1}<button class="spielen" onclick={() => spiele(inhalt)}>Durchspielen</button>{/if}
      {#if LOKAL && selbst}
        <div class="werkzeug nurlokal">
          <button class="leise" onclick={async () => oeffne(await umbenennen(selbst))}>Umbenennen</button>
          <button class="leise" onclick={async () => oeffne(await verschieben(selbst))}>Verschieben</button>
          <button class="leise" onclick={async () => { if (await loeschen(selbst)) oeffne(elternpfad(pfad)); }}>Löschen</button>
        </div>
      {/if}
    </header>

    {#if LOKAL}
      <div class="leiste nurlokal">
        {#if songs}
          <button class="haupt" onclick={() => songAnlegen(pfad)}>Neuer Song</button>
          <button onclick={() => beatAnlegen(pfad)}>Neuer Beat</button>
        {:else}
          <button class="haupt" onclick={() => beatAnlegen(pfad)}>Neuer Beat</button>
          <button onclick={() => songAnlegen(pfad)}>Neuer Song</button>
        {/if}
        <button onclick={() => ordnerAnlegen(pfad)}>{pfad ? 'Neues Unterkapitel' : 'Neues Kapitel'}</button>
        <label class="knopf">PDF importieren
          <input type="file" accept="application/pdf,.pdf,image/*" multiple onchange={async (e) => {
            const feld = e.currentTarget;
            if (feld.files?.length) await importiereDateien(pfad, [...feld.files]);
            feld.value = '';
          }} />
        </label>
      </div>
    {/if}

    {#if unterordner.length && pfad}
      {#if !alles}
        <ul class="liste">
          {#each unterordner as e (e.pfad)}
            <li><a href={link('ordner', e.pfad)}>
              <svg viewBox="0 0 20 16" width="20" aria-hidden="true"><path d="M1 3a2 2 0 0 1 2-2h4.2l2 2.4H17a2 2 0 0 1 2 2V13a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" /></svg>
              <span>{e.name}</span><small>{umfang(e)}</small>
            </a></li>
          {/each}
        </ul>
      {/if}
      <label class="schalter">{@render einblenden()}</label>
    {:else if unterordner.length}
      <div class="unterkapitel">
        {#if !alles}
          <ul class="reihe">
            {#each unterordner as e (e.pfad)}
              <li class={{ ueber: ueber === e.pfad }}
                ondragover={(ev) => { if (gezogen?.art === 'ordner') { ev.preventDefault(); ueber = e.pfad; } }}
                ondrop={(ev) => { if (gezogen?.art === 'ordner') { ev.preventDefault(); void ablegen(e); } }}>
                {#if LOKAL}{@render ziehbar(e)}{/if}<a href={link('ordner', e.pfad)}>{e.name}</a>
              </li>
            {/each}
          </ul>
        {/if}
        <label class="schalter">{@render einblenden()}</label>
      </div>
    {/if}

    {#each inhalt as e (e.pfad)}{@render stueck(e, true, inhalt)}{/each}
    {#if alles}{#each unterordner as e (e.pfad)}{@render kapitel(e)}{/each}{/if}
    {#if !pfad && !alles && !inhalt.length}<Startgrafik anzahl={unterordner.length} />{/if}
    {#if !kinder.length}
      <p class="leer">{LOKAL ? 'Hier ist noch nichts. Leg einen Beat an oder zieh ein PDF mit Noten hierher.' : 'In diesem Kapitel ist noch nichts.'}</p>
    {/if}
  </div>
{/if}
{#if spiel}<Grossansicht {...spiel} onzu={() => (spiel = null)} />{/if}

<style>
  .seite { min-height: 70vh; border-radius: 8px; }
  .dateiDrueber { outline: 3px dashed var(--position); outline-offset: 10px; }
  .titel, article header { display: flex; align-items: baseline; flex-wrap: wrap; gap: 0.3rem 1rem; }
  .werkzeug { display: flex; flex-wrap: wrap; gap: 0.2rem 0.5rem; }
  .leiste { display: flex; flex-wrap: wrap; gap: 0.5rem; margin-top: 1.1rem; }
  .leiste input { position: absolute; width: 1px; height: 1px; min-height: 0; opacity: 0; }
  .leiste label:focus-within { outline: 3px solid var(--position); outline-offset: 2px; }
  .unterkapitel { display: flex; flex-wrap: wrap; align-items: center; gap: 0.7rem 1.5rem; margin-top: 1.4rem; }
  ul { margin: 0; padding: 0; list-style: none; }
  .reihe { display: flex; flex-wrap: wrap; gap: 0.5rem; }
  .reihe li { display: flex; align-items: center; border-radius: 6px; background: var(--blech); }
  .reihe a { padding: 0.45rem 0.9rem; text-decoration: none; font-weight: 600; }
  .reihe a:hover { text-decoration: underline; }
  .liste { max-width: 40rem; margin: 1.4rem 0 1rem; border-top: 1px solid var(--blech-dunkel); }
  .liste a { display: flex; align-items: center; gap: 0.8rem; padding: 0.75rem 0.6rem; border-bottom: 1px solid var(--blech-dunkel); text-decoration: none; }
  .liste a:hover { background: var(--blech); }
  .liste svg { flex: none; color: var(--akzent); }
  .liste span { flex: 1; min-width: 0; font-weight: 600; overflow-wrap: anywhere; }
  .liste small { color: var(--grau); font-size: 0.92rem; }
  .reihe .griff { margin: 0 -0.5rem 0 0.7rem; }
  .schalter { display: flex; align-items: center; gap: 0.5rem; cursor: pointer; }
  .schalter input { width: 1.1rem; min-height: 0; height: 1.1rem; accent-color: var(--akzent); }
  article { margin-top: 2.2rem; scroll-margin-top: 1.2rem; border-radius: 6px; break-inside: avoid; }
  .gefunden { animation: gefunden 2.5s 0.3s ease-out backwards; }
  @keyframes gefunden { from { box-shadow: 0 0 0 0.6rem var(--blech); background: var(--blech); } }
  @media (max-width: 900px) { article { scroll-margin-top: 5rem; } }
  article header { margin-bottom: 0.4rem; }
  .griff { align-self: center; color: var(--grau); cursor: grab; }
  .ueber { box-shadow: 0 0 0 3px var(--position); border-radius: 6px; }
  section { margin-top: 3.4rem; }
  .kapitel { font-size: 1.55rem; letter-spacing: -0.015em; }
  .kapitel a { text-decoration: none; }
  .kapitel a:hover { text-decoration: underline; }
  .leer { margin-top: 1.6rem; color: var(--grau); }
</style>
