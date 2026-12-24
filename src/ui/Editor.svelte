<script lang="ts" module>
  // Ausserhalb der Komponente, damit sich Kopiertes auch in einen anderen Beat einfügen lässt.
  let kopie = $state.raw<Kopie>([]);
</script>

<script lang="ts">
  import { fuegeEin, fuegeTaktEin, instrumentVon, kopiere, loescheNoten, loescheTakt, loescheWiederholungen, naechsterAkzent, naechstesInstrument, setzeNote, setzeTaktart, setzeWiederholung, wechsleAkzent, wechsleNote, type Kopie } from '../lib/bearbeiten.ts';
  import type { Glyph } from '../lib/glyphen.ts';
  import { sichtbarGeaendert, uebernehmeKey, verwaist, weichtAb } from '../lib/keyabgleich.ts';
  import { schreibeBeat, wiederholungBei, type Beat, type Key } from '../lib/modell.ts';
  import { anzeigename, elternpfad } from '../lib/pfade.ts';
  import { einrasten, rasterSchritt, ziel, type Raster } from '../lib/raster.ts';
  import { gleicheTaktart, GRUNDWERTE, type Taktart } from '../lib/zeit.ts';
  import { benenneBeatUm } from './aktionen.ts';
  import KeyVergleich from './KeyVergleich.svelte';
  import Notenbild, { type Auswahl, type Ort } from './Notenbild.svelte';
  import Symbol from './Symbol.svelte';
  import { api, ersetzeAdresse, ladeBeat, ladeHauptKey, link, melde, tue, zustand } from './zustand.svelte.ts';

  let { pfad }: { pfad: string } = $props();

  const NAMEN: Record<number, string> = { 192: 'Ganze', 96: 'Halbe', 48: 'Viertel', 24: 'Achtel', 12: '16tel', 6: '32tel' };
  /** Weniger als in der Übersicht, damit beim Bearbeiten alles gross genug bleibt. */
  const PRO_ZEILE = 2;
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
  const NICHTS: Auswahl = { noten: [], wiederholungen: [] };
  let auswahl = $state.raw<Auswahl>(NICHTS);
  let gewaehlterTakt = $state(1);

  let geladenerPfad = '';
  $effect(() => {
    if (pfad === geladenerPfad) return;
    geladenerPfad = pfad;
    beat = null; fehler = ''; zurueck = []; vor = []; ort = null; auswahl = NICHTS; gewaehlterTakt = 1;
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

  const anzahl = $derived(auswahl.noten.length + auswahl.wiederholungen.length);
  const getroffen = $derived(beat && ort ? ziel(beat, ort, raster, PRO_ZEILE) : null);
  // Solange ⌘ gedrückt ist, zeigt die Vorschau statt einer neuen Note das Kopierte.
  let befehl = $state(false);
  const einfuegung = $derived(beat && ort && kopie.length
    ? fuegeEin(beat, kopie, ort.takt, getroffen && 'treffer' in getroffen ? getroffen.treffer.start : einrasten(beat, ort, raster)) : null);
  const fuegtEin = $derived(befehl && !!einfuegung);
  const treffer = $derived(!fuegtEin && getroffen && 'treffer' in getroffen ? getroffen.treffer : null);
  // Mit einer Auswahl setzt ein Klick keine Note, also gibt es auch keine Vorschau.
  const geist = $derived.by(() => {
    if (fuegtEin) {
      // Gleich nach dem Einfügen stehen die Noten schon da.
      if (!einfuegung || typeof einfuegung === 'string' || einfuegung.beat.noten.length === beat!.noten.length) return null;
      return einfuegung;
    }
    return !anzahl && getroffen && 'neu' in getroffen ? { beat: getroffen.danach, noten: [getroffen.neu] } : null;
  });
  const abweichend = $derived(!!beat && !!haupt && weichtAb(beat, haupt));
  const fehlende = $derived(beat && haupt ? verwaist(beat, haupt) : []);

  const takt = $derived(Math.min(gewaehlterTakt, beat?.takte ?? 1));
  const taktart = $derived(beat?.taktarten[takt - 1].join('/') ?? '');
  const gemischt = $derived(!!beat && beat.taktarten.some((t) => !gleicheTaktart(t, beat!.taktarten[0])));
  const wiederholt = $derived(beat ? wiederholungBei(beat, takt) : undefined);
  const wiederholungHier = $derived(beat && ort ? wiederholungBei(beat, ort.takt) : undefined);

  const hinweis = $derived.by(() => {
    if (fuegtEin) return typeof einfuegung === 'string' ? einfuegung : `⌘V oder Klick: ${kopie.length === 1 ? '1 Note' : `${kopie.length} Noten`} einfügen`;
    if (anzahl) return `${anzahl} ausgewählt. ⌘C kopiert, ⌘V fügt bei der Maus ein (⌘ halten zeigt die Vorschau), die Löschtaste entfernt, Esc hebt die Auswahl auf.`;
    if (wiederholungHier) return 'Wiederholung. Rechtsklick löscht sie.';
    if (!beat || !getroffen) return 'Klick setzt eine Note. Klick auf eine Note wechselt das Instrument, Rechtsklick setzt einen Akzent. Ziehen wählt mehrere aus.';
    if ('neu' in getroffen) return `Klick: ${instrumentVon(beat.key, getroffen.neu.instrument)!.name} setzen`;
    const n = naechstesInstrument(beat, getroffen.treffer);
    const akzent = { laut: '^ für laut', leise: '( ) für leise' }[naechsterAkzent(beat, getroffen.treffer)!] ?? 'ohne Akzent';
    return `${instrumentVon(beat.key, getroffen.treffer.instrument)!.name}. Klick: ${n ? `zu ${n.name} wechseln` : 'löschen'}. Rechtsklick: ${akzent}. Alt-Klick: löschen`;
  });

  function aendere(neu: Beat | null) {
    if (!beat || !neu || neu === beat) return;
    const weg = beat.noten.length - neu.noten.length;
    zurueck = [...zurueck.slice(-199), beat];
    vor = [];
    beat = neu;
    auswahl = NICHTS;
    if (weg > 1) melde(`${weg} Noten entfernt. ⌘Z holt sie zurück.`);
  }
  function rueckgaengig() {
    if (!beat || !zurueck.length) return;
    vor = [...vor, beat];
    auswahl = NICHTS;
    beat = zurueck.at(-1)!;
    zurueck = zurueck.slice(0, -1);
  }
  function wiederherstellen() {
    if (!beat || !vor.length) return;
    zurueck = [...zurueck, beat];
    auswahl = NICHTS;
    beat = vor.at(-1)!;
    vor = vor.slice(0, -1);
  }

  function setzen() {
    if (fuegtEin) return einfuegen();
    // Mit einer Auswahl hebt der erste Klick nur diese auf.
    if (anzahl) { auswahl = NICHTS; return; }
    if (!beat || !getroffen) return;
    aendere('treffer' in getroffen ? wechsleNote(beat, getroffen.treffer) : setzeNote(beat, getroffen.neu));
  }
  function loeschen() {
    if (!beat) return;
    if (treffer) aendere(loescheNoten(beat, [treffer]));
    else if (wiederholungHier) aendere(loescheWiederholungen(beat, [wiederholungHier]));
  }
  function rechtsklick() {
    if (!beat) return;
    if (getroffen && 'treffer' in getroffen) aendere(wechsleAkzent(beat, getroffen.treffer));
    else if (wiederholungHier) aendere(loescheWiederholungen(beat, [wiederholungHier]));
  }
  function loescheAuswahl() {
    if (beat && anzahl) aendere(loescheWiederholungen(loescheNoten(beat, auswahl.noten), auswahl.wiederholungen));
  }
  function kopiereAuswahl() {
    if (!beat) return;
    if (!auswahl.noten.length) return melde('Wiederholungszeichen lassen sich nicht kopieren, nimm dafür die Knöpfe', true);
    kopie = kopiere(beat, auswahl.noten);
    melde(`${kopie.length === 1 ? '1 Note' : `${kopie.length} Noten`} kopiert${auswahl.wiederholungen.length ? ', ohne Wiederholungszeichen' : ''}. ⌘V fügt sie bei der Maus ein.`);
  }
  function einfuegen() {
    if (!beat || !kopie.length) return;
    const neu = einfuegung;
    if (!neu) return melde('Zeig zuerst mit der Maus auf die Stelle, an der die erste Note stehen soll', true);
    if (typeof neu === 'string') return melde(neu, true);
    aendere(neu.beat);
    auswahl = { noten: neu.noten, wiederholungen: [] };
    zustand.meldung = null;
  }
  function wiederhole(takte: 1 | 2) {
    if (!beat) return;
    const neu = setzeWiederholung(beat, takte);
    if (neu) aendere(neu);
    else melde('Davor braucht es zwei Takte', true);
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

  // Auch bei jeder Mausbewegung, falls das Drücken oder Loslassen in einem anderen Fenster geschah.
  function merkeBefehl(e: KeyboardEvent | PointerEvent) { befehl = e.metaKey || e.ctrlKey; }
  function taste(e: KeyboardEvent) {
    merkeBefehl(e);
    if (vergleich) return;
    const imFeld = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
    if (anzahl && !imFeld) {
      if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); return loescheAuswahl(); }
      if (e.key === 'Escape') { auswahl = NICHTS; return; }
    }
    if (!(e.metaKey || e.ctrlKey)) return;
    const k = e.key.toLowerCase();
    if (k === 'c' && anzahl && !imFeld) { e.preventDefault(); kopiereAuswahl(); }
    if (k === 'v' && !imFeld) { e.preventDefault(); einfuegen(); }
    if (k === 's') { e.preventDefault(); void speichern(); }
    // In Textfeldern gehört ⌘Z dem Textfeld.
    if (k === 'z' && !(e.target instanceof HTMLInputElement)) { e.preventDefault(); if (e.shiftKey) wiederherstellen(); else rueckgaengig(); }
  }

  const artMoeglich = (art: Raster['art'], wert: number) => art === 'gerade' || (wert < 192 && !(art === 'punkt' && wert === 6));
  function waehleWert(wert: number) { raster = { wert, art: artMoeglich(raster.art, wert) ? raster.art : 'gerade' }; }
  function schalte(art: 'punkt' | 'triole') { raster = { ...raster, art: raster.art === art ? 'gerade' : art }; }
</script>

<svelte:window onkeydown={taste} onkeyup={merkeBefehl} onpointermove={merkeBefehl} onblur={() => (befehl = false)} />
<svelte:head><title>{titel || anzeigename(pfad.split('/').at(-1)!)}</title></svelte:head>

<a class="leise zurueck" href={link('ordner', elternpfad(pfad))}>Zurück zu {elternpfad(pfad).split('/').at(-1) || 'Alle Kapitel'}</a>

{#snippet werkzeug()}
  {#if beat}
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
      <div class="gruppe">
        <label title={wiederholt ? 'Eine Wiederholung hat die Taktart ihres Originals' : undefined}>Taktart Takt {takt}
          <select value={taktart} disabled={!!wiederholt}
            onchange={(e) => aendere(setzeTaktart(beat!, [takt], e.currentTarget.value.split('/').map(Number) as Taktart))}>
            {#each new Set([...TAKTARTEN, taktart]) as t (t)}<option>{t}</option>{/each}
          </select>
        </label>
        {#if gemischt}
          <button onclick={() => aendere(setzeTaktart(beat!, beat!.taktarten.map((_, i) => i + 1), beat!.taktarten[takt - 1]))}>Alle Takte {taktart}</button>
        {/if}
      </div>
      <div class="gruppe" role="group" aria-label="Anzahl Takte">
        <button onclick={() => aendere(loescheTakt(beat!, takt))} disabled={beat.takte <= 1} aria-label="Takt {takt} entfernen" title="Takt {takt} entfernen">−</button>
        <span class="takte">{beat.takte} {beat.takte === 1 ? 'Takt' : 'Takte'}</span>
        <button onclick={() => aendere(fuegeTaktEin(beat!, takt))} aria-label="Takt nach Takt {takt} einfügen" title="Takt nach Takt {takt} einfügen">+</button>
      </div>
      <div class="gruppe" role="group" aria-label="Wiederholung">
        <button class="note" aria-label="1 Takt wiederholen" title="1 Takt wiederholen" onclick={() => wiederhole(1)}>
          <Symbol glyph="wiederholung1" hoehe={24} box="-2 -13 25 26" />
        </button>
        <button class="note" aria-label="2 Takte wiederholen" title="2 Takte wiederholen" onclick={() => wiederhole(2)}>
          <Symbol glyph="wiederholung2" hoehe={24} box="-2 -13 34.5 26" />
        </button>
      </div>
      <div class="gruppe">
        <button onclick={rueckgaengig} disabled={!zurueck.length} title="⌘Z">Rückgängig</button>
        <button onclick={wiederherstellen} disabled={!vor.length} title="⇧⌘Z">Wiederherstellen</button>
      </div>
    </div>
    <p class="hinweis" aria-live="off">{hinweis}</p>
  {/if}
{/snippet}

{#if fehler}
  <h1>Dieser Beat lässt sich nicht öffnen</h1>
  <p>{fehler}</p>
{:else if beat && haupt}
<div class={{ editor: true, lang: beat.takte > PRO_ZEILE }}>
  <div class="oben">
    <input class="titel" bind:value={titel} aria-label="Titel" maxlength="100" />
    <button class="haupt" disabled={!geaendert || speichert} onclick={speichern}>Speichern</button>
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

  <Notenbild {beat} fest leiste={werkzeug} proZeile={PRO_ZEILE} {geist} {treffer} {auswahl} {takt} schritt={rasterSchritt(raster)}
    onauswahl={(a) => (auswahl = a)} ontakt={(t) => (gewaehlterTakt = t)} onort={(o) => (ort = o)} onsetzen={setzen} onloeschen={loeschen} onrechtsklick={rechtsklick} />

  <label class="notiz">Notiz
    <input bind:value={notiz} maxlength="500" placeholder="Zum Beispiel: Ghost Notes ganz leise" />
  </label>

  {#if vergleich}
    <KeyVergleich {beat} neu={uebernehmeKey(beat, haupt)} markiert={sichtbarGeaendert(beat, haupt)}
      onfertig={(ja) => { vergleich = false; if (ja) aendere(uebernehmeKey(beat!, haupt!)); }} />
  {/if}
</div>
{/if}

<style>
  /* Notenbild.svelte hält die Zeile beim Taktwechsel selbst fest. Dafür braucht es unten etwas Platz zum Scrollen. */
  .editor { overflow-anchor: none; }
  .lang { min-height: calc(100vh + 6rem); }
  .zurueck { display: inline-block; margin: 0 0 0.8rem -0.3rem; }
  .oben { display: flex; gap: 1rem; align-items: center; margin-bottom: 0.5rem; }
  .titel { flex: 1; min-width: 0; padding: 0.1rem 0.4rem; margin-left: -0.4rem; border-color: transparent; font-size: 2.1rem; font-weight: 750; letter-spacing: -0.02em; line-height: 1.1; }
  .titel:hover { border-color: var(--blech-dunkel); }
  .leiste { display: flex; flex-wrap: wrap; align-items: center; gap: 0.7rem 1.4rem; margin-top: 0.8rem; padding: 0.6rem 0.8rem; border-radius: 8px; background: var(--blech); }
  .gruppe { display: flex; align-items: center; gap: 0.3rem; }
  .note { width: 2.9rem; height: 2.9rem; padding: 0; }
  .note[aria-pressed='true'] { background: var(--blech-dunkel); border-color: var(--blech-dunkel); color: #7d8b8f; box-shadow: inset 0 1px 3px #0b2a2e40; }
  .takte { min-width: 4.6rem; text-align: center; font-variant-numeric: tabular-nums; }
  .leiste label { display: flex; align-items: center; gap: 0.5rem; }
  .abweichung { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.8rem; margin-top: 0.8rem; padding-left: 0.8rem; border-left: 4px solid var(--kopf); font-size: 0.93rem; }
  .abweichung button { min-height: 2rem; }
  /* Immer eine Zeile, sonst springen die Noten beim Hovern. */
  .hinweis { margin: 0.6rem 0 0.3rem; color: var(--grau); font-size: 0.93rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .notiz { display: grid; gap: 0.3rem; max-width: 40rem; margin-top: 1rem; color: var(--grau); }
  .notiz input { color: var(--tinte); }
</style>
