<script lang="ts">
  import { instrumentVon, loescheNote, naechstesInstrument, setzeNote, setzeTaktart, setzeTakte, wechsleNote } from '../lib/bearbeiten.ts';
  import type { Glyph } from '../lib/glyphen.ts';
  import { sichtbarGeaendert, uebernehmeKey, verwaist, weichtAb } from '../lib/keyabgleich.ts';
  import { schreibeBeat, type Beat, type Key } from '../lib/modell.ts';
  import { anzeigename, elternpfad } from '../lib/pfade.ts';
  import { ziel, type Raster } from '../lib/raster.ts';
  import { GRUNDWERTE, type Taktart } from '../lib/zeit.ts';
  import { benenneBeatUm } from './aktionen.ts';
  import KeyVergleich from './KeyVergleich.svelte';
  import Notenbild, { type Ort } from './Notenbild.svelte';
  import Symbol from './Symbol.svelte';
  import { api, ersetzeAdresse, ladeBeat, ladeHauptKey, link, melde, tue, zustand } from './zustand.svelte.ts';

  let { pfad }: { pfad: string } = $props();

  const NAMEN: Record<number, string> = { 192: 'Ganze', 96: 'Halbe', 48: 'Viertel', 24: 'Achtel', 12: '16tel', 6: '32tel' };
  const TAKTARTEN = ['2/4', '3/4', '4/4', '5/4', '6/4', '7/4', '3/8', '5/8', '6/8', '7/8', '9/8', '12/8'];

  let beat = $state.raw<Beat | null>(null);
  let haupt = $state.raw<Key | null>(null);
  let fehler = $state('');
  let titel = $state('');
  let notiz = $state('');
  let gespeichert = $state('');
  let speichert = $state(false);
  let zurueck = $state.raw<Beat[]>([]);
  let vor = $state.raw<Beat[]>([]);
  let raster = $state<Raster>({ wert: 24, art: 'gerade' });
  let ort = $state.raw<Ort | null>(null);
  let vergleich = $state(false);

  let geladenerPfad = '';
  $effect(() => {
    if (pfad === geladenerPfad) return;
    geladenerPfad = pfad;
    beat = null; fehler = ''; zurueck = []; vor = []; ort = null;
    const gefragt = pfad;
    Promise.all([ladeBeat(pfad), ladeHauptKey()]).then(([b, k]) => {
      if (gefragt !== geladenerPfad) return;
      beat = b; haupt = k; titel = b.titel; notiz = b.notiz;
      gespeichert = schreibeBeat(b);
    }, (e: Error) => (fehler = e.message));
  });

  const ganz = $derived(beat && { ...beat, titel: titel.trim(), notiz: notiz.trim() });
  const geaendert = $derived(!!ganz && schreibeBeat(ganz) !== gespeichert);
  $effect(() => { zustand.ungespeichert = geaendert; });

  const getroffen = $derived(beat && ort ? ziel(beat, ort, raster) : null);
  const treffer = $derived(getroffen && 'treffer' in getroffen ? getroffen.treffer : null);
  const geist = $derived(beat && getroffen && 'neu' in getroffen ? { ...beat, noten: [getroffen.neu] } : null);
  const abweichend = $derived(!!beat && !!haupt && weichtAb(beat, haupt));
  const fehlende = $derived(beat && haupt ? verwaist(beat, haupt) : []);

  const hinweis = $derived.by(() => {
    if (!beat || !getroffen) return 'Klick setzt eine Note. Klick auf eine Note wechselt das Instrument, Rechtsklick löscht sie.';
    if ('neu' in getroffen) return `Klick: ${instrumentVon(beat.key, getroffen.neu.instrument)!.name} setzen`;
    const n = naechstesInstrument(beat, getroffen.treffer);
    return `${instrumentVon(beat.key, getroffen.treffer.instrument)!.name}. Klick: ${n ? `zu ${n.name} wechseln` : 'löschen'}. Rechtsklick: löschen`;
  });

  function aendere(neu: Beat | null) {
    if (!beat || !neu || neu === beat) return;
    const weg = beat.noten.length - neu.noten.length;
    zurueck = [...zurueck.slice(-199), beat];
    vor = [];
    beat = neu;
    if (weg > 1) melde(`${weg} Noten entfernt. ⌘Z holt sie zurück.`);
  }
  function rueckgaengig() {
    if (!beat || !zurueck.length) return;
    vor = [...vor, beat];
    beat = zurueck.at(-1)!;
    zurueck = zurueck.slice(0, -1);
  }
  function wiederholen() {
    if (!beat || !vor.length) return;
    zurueck = [...zurueck, beat];
    beat = vor.at(-1)!;
    vor = vor.slice(0, -1);
  }

  function setzen() {
    if (!beat || !getroffen) return;
    aendere('treffer' in getroffen ? wechsleNote(beat, getroffen.treffer) : setzeNote(beat, getroffen.neu));
  }
  function loeschen() {
    if (beat && treffer) aendere(loescheNote(beat, treffer));
  }

  async function speichern() {
    if (!ganz || !geaendert || speichert) return;
    if (!ganz.titel) return melde('Der Beat braucht einen Titel', true);
    speichert = true;
    const inhalt = schreibeBeat(ganz);
    let neuerPfad = pfad;
    await tue(async () => {
      if (ganz.titel !== JSON.parse(gespeichert).titel) {
        neuerPfad = await benenneBeatUm(pfad, ganz.titel);
        if (neuerPfad !== pfad) { geladenerPfad = neuerPfad; ersetzeAdresse(link('beat', neuerPfad)); }
      }
      await api.schreibe(neuerPfad, inhalt);
      gespeichert = inhalt;
    }, 'Gespeichert');
    speichert = false;
  }

  function taste(e: KeyboardEvent) {
    if (!(e.metaKey || e.ctrlKey) || vergleich) return;
    const k = e.key.toLowerCase();
    if (k === 's') { e.preventDefault(); void speichern(); }
    // In Textfeldern gehört ⌘Z dem Textfeld.
    if (k === 'z' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); if (e.shiftKey) wiederholen(); else rueckgaengig(); }
  }

  const artMoeglich = (art: Raster['art'], wert: number) => art === 'gerade' || (wert < 192 && !(art === 'punkt' && wert === 6));
  function waehleWert(wert: number) { raster = { wert, art: artMoeglich(raster.art, wert) ? raster.art : 'gerade' }; }
  function schalte(art: 'punkt' | 'triole') { raster = { ...raster, art: raster.art === art ? 'gerade' : art }; }
</script>

<svelte:window onkeydown={taste} />
<svelte:head><title>{titel || anzeigename(pfad.split('/').at(-1)!)}</title></svelte:head>

<a class="leise zurueck" href={link('ordner', elternpfad(pfad))}>Zurück zu {elternpfad(pfad).split('/').at(-1) || 'Alle Kapitel'}</a>

{#if fehler}
  <h1>Dieser Beat lässt sich nicht öffnen</h1>
  <p>{fehler}</p>
{:else if beat && haupt}
  <div class="oben">
    <input class="titel" bind:value={titel} aria-label="Titel" maxlength="100" />
    <button class="haupt" disabled={!geaendert || speichert} onclick={speichern}>Speichern</button>
  </div>

  <div class="leiste">
    <div class="gruppe" role="group" aria-label="Notenlänge">
      {#each GRUNDWERTE as wert (wert)}
        <button class="note" aria-pressed={raster.wert === wert} aria-label={NAMEN[wert]} title={NAMEN[wert]} onclick={() => waehleWert(wert)}>
          <Symbol glyph={`knopf${wert}` as Glyph} hoehe={34} box="-4 -43 32 52" />
        </button>
      {/each}
    </div>
    <div class="gruppe" role="group" aria-label="Zusatz">
      <button class="note" aria-pressed={raster.art === 'punkt'} disabled={!artMoeglich('punkt', raster.wert)} aria-label="Punktiert" title="Punktiert" onclick={() => schalte('punkt')}>
        <svg viewBox="-4 -43 32 52" height="34" aria-hidden="true"><circle cx="12" cy="-10" r="4" fill="currentColor" /></svg>
      </button>
      <button class="note" aria-pressed={raster.art === 'triole'} disabled={!artMoeglich('triole', raster.wert)} aria-label="Triole" title="Triole" onclick={() => schalte('triole')}>
        <Symbol glyph="triole" hoehe={24} box="-3 -18 18 21" />
      </button>
    </div>
    <label>Taktart
      <select value={beat.taktart.join('/')} onchange={(e) => aendere(setzeTaktart(beat!, e.currentTarget.value.split('/').map(Number) as Taktart))}>
        {#each new Set([...TAKTARTEN, beat.taktart.join('/')]) as t (t)}<option>{t}</option>{/each}
      </select>
    </label>
    <div class="gruppe" role="group" aria-label="Anzahl Takte">
      <button onclick={() => aendere(setzeTakte(beat!, beat!.takte - 1))} disabled={beat.takte <= 1} aria-label="Letzten Takt entfernen">−</button>
      <span class="takte">{beat.takte} {beat.takte === 1 ? 'Takt' : 'Takte'}</span>
      <button onclick={() => aendere(setzeTakte(beat!, beat!.takte + 1))} aria-label="Takt anhängen">+</button>
    </div>
    <div class="gruppe">
      <button onclick={rueckgaengig} disabled={!zurueck.length} title="⌘Z">Rückgängig</button>
      <button onclick={wiederholen} disabled={!vor.length} title="⇧⌘Z">Wiederholen</button>
    </div>
  </div>

  {#if abweichend || fehlende.length}
    <div class="abweichung">
      {#if abweichend}
        <span>Der Haupt-Key hat sich geändert. Dieser Beat zeigt noch seinen eigenen Key.</span>
        <button onclick={() => (vergleich = true)}>Haupt-Key übernehmen</button>
      {/if}
      {#each fehlende as i (i.id)}
        <span>{i.name} fehlt im Haupt-Key, die Noten bleiben erhalten.</span>
        <button onclick={() => aendere({ ...beat!, noten: beat!.noten.filter((n) => n.instrument !== i.id) })}>Noten von {i.name} löschen</button>
      {/each}
    </div>
  {/if}

  <p class="hinweis" aria-live="off">{hinweis}</p>
  <Notenbild {beat} fest {geist} {treffer} onort={(o) => (ort = o)} onsetzen={setzen} onloeschen={loeschen} />

  <label class="notiz">Notiz
    <input bind:value={notiz} maxlength="500" placeholder="Zum Beispiel: Ghost Notes ganz leise" />
  </label>

  {#if vergleich}
    <KeyVergleich {beat} neu={uebernehmeKey(beat, haupt)} markiert={sichtbarGeaendert(beat, haupt)}
      onfertig={(ja) => { vergleich = false; if (ja) aendere(uebernehmeKey(beat!, haupt!)); }} />
  {/if}
{/if}

<style>
  .zurueck { display: inline-block; margin: 0 0 0.8rem -0.3rem; }
  .oben { display: flex; gap: 1rem; align-items: center; }
  .titel { flex: 1; min-width: 0; padding: 0.1rem 0.4rem; margin-left: -0.4rem; border-color: transparent; font-size: 2.1rem; font-weight: 750; letter-spacing: -0.02em; line-height: 1.1; }
  .titel:hover { border-color: var(--blech-dunkel); }
  .leiste { display: flex; flex-wrap: wrap; align-items: center; gap: 0.7rem 1.4rem; margin-top: 1.1rem; padding: 0.6rem 0.8rem; border-radius: 8px; background: var(--blech); }
  .gruppe { display: flex; align-items: center; gap: 0.3rem; }
  .note { width: 2.9rem; height: 2.9rem; padding: 0; }
  .note[aria-pressed='true'] { background: var(--blech-dunkel); border-color: var(--blech-dunkel); color: #7d8b8f; box-shadow: inset 0 1px 3px #0b2a2e40; }
  .takte { min-width: 4.6rem; text-align: center; font-variant-numeric: tabular-nums; }
  .leiste label { display: flex; align-items: center; gap: 0.5rem; }
  .abweichung { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.8rem; margin-top: 0.8rem; padding-left: 0.8rem; border-left: 4px solid var(--kopf); font-size: 0.93rem; }
  .abweichung button { min-height: 2rem; }
  .hinweis { margin: 1rem 0 0; color: var(--grau); font-size: 0.93rem; }
  .notiz { display: grid; gap: 0.3rem; max-width: 40rem; margin-top: 1rem; color: var(--grau); }
  .notiz input { color: var(--tinte); }
</style>
