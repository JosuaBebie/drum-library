<script lang="ts" module>
  // Ausserhalb der Komponente, damit sich Kopiertes auch in einen anderen Beat einfügen lässt.
  let kopie = $state.raw<Kopie>([]);
</script>

<script lang="ts">
  import { tick } from 'svelte';
  import { taktnummern } from '../lib/ablauf.ts';
  import { fehlendeZeichen, fuegeEin, fuegeTaktEin, gabelUeber, instrumentVon, kopiere, loescheGabel, loescheNoten, loescheTakt, loescheWiederholungen, mitZahl, naechsterAkzent, notenUnter, naechstesInstrument, schalteGabel, schalteZahlen, selbe, setzeAngabe, setzeGabeltext, setzeNote, setzeTaktart, setzeWiederholung, wechsleAkzent, wechsleZusatz, wechsleNote, type Kopie } from '../lib/bearbeiten.ts';
  import type { Glyph } from '../lib/glyphen.ts';
  import { ersetzeInstrument, uebernehmeKey, verwaist, weichtAb } from '../lib/keyabgleich.ts';
  import { angabeBei, GABELN, schreibeBeat, SPRUENGE, TEMPO, wiederholungBei, ZIELE, type Beat, type Gabel, type Key, type Sprung, type Taktangabe } from '../lib/modell.ts';
  import { choke, gabellinien, wiederholungsstrich, zielzeichen, type Element } from '../lib/notenbild.ts';
  import { anzeigename, elternpfad } from '../lib/pfade.ts';
  import { einrasten, rasterSchritt, ziel, type Raster } from '../lib/raster.ts';
  import { aktionVon, type Aktion } from '../lib/tasten.ts';
  import { gleicheTaktart, GRUNDWERTE, type Taktart } from '../lib/zeit.ts';
  import { benenneBeatUm } from './aktionen.ts';
  import KeyVergleich from './KeyVergleich.svelte';
  import Notenbild, { type Auswahl, type Ort } from './Notenbild.svelte';
  import { exportiere } from './export.ts';
  import Symbol from './Symbol.svelte';
  import Taktliste from './Taktliste.svelte';
  import Zeichnung from './Zeichnung.svelte';
  import { api, BEFEHL, ersetzeAdresse, ladeBaum, ladeBeat, ladeHauptKey, link, melde, merkePruefen, pruefListe, taste, zustand } from './zustand.svelte.ts';

  let { pfad }: { pfad: string } = $props();

  const NAMEN: Record<number, string> = { 192: 'Ganze', 96: 'Halbe', 48: 'Viertel', 24: 'Achtel', 12: '16tel', 6: '32tel' };
  /** Weniger als in der Übersicht, damit beim Bearbeiten alles gross genug bleibt. */
  const PRO_ZEILE = 3;
  /** Kreuzkopf mit Hals und Apostroph. */
  const CHOKEBILD: Element[] = [
    { art: 'glyph', teil: 'note', glyph: 'kreuz', x: -1, y: 1 },
    { art: 'linie', teil: 'note', x1: 0.1, y1: 0.55, x2: 0.1, y2: -1.5, dicke: 0.12 },
    choke(0.5, 1),
  ];
  const ZIELNAMEN = { segno: 'Segno', coda: 'Coda' };
  const KLAMMERN = ['1', '2', '3', '4', '1,2', '1,2,3'];
  const TAKTARTEN = ['2/4', '3/4', '4/4', '5/4', '6/4', '7/4', '3/8', '5/8', '6/8', '7/8', '9/8', '12/8', '16/8'];

  let beat = $state.raw<Beat | null>(null);
  let haupt = $state.raw<Key | null>(null);
  let fehler = $state('');
  let titel = $state('');
  let notiz = $state('');
  // Bei einem Song sind Interpret und Tempo Pflicht, beim Tippen dürfen sie kurz leer sein.
  let istSong = $state(false);
  let song = $state<{ interpret: string; tempo: number | null; drummer: string; transcriber: string }>({ interpret: '', tempo: null, drummer: '', transcriber: '' });
  let exportiert = $state(false);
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

  /** Takte, bei denen das Einlesen eines PDFs unsicher war. */
  let pruefen = $state.raw<number[]>([]);
  function geprueft(liste: number[]) { pruefen = liste; merkePruefen(geladenerPfad, liste); }

  async function springe(t: number) {
    gewaehlterTakt = t;
    await tick();
    document.querySelector('.taktkopf.aktiv')?.scrollIntoView({ block: 'center' });
  }

  let geladenerPfad = '';
  $effect(() => {
    if (pfad === geladenerPfad) return;
    geladenerPfad = pfad;
    beat = null; fehler = ''; speicherfehler = ''; gescheitert = null; zurueck = []; vor = []; ort = null; auswahl = NICHTS; gewaehlterTakt = 1; pruefen = pruefListe(pfad);
    const gefragt = pfad;
    Promise.all([ladeBeat(pfad), ladeHauptKey()]).then(([b, k]) => {
      if (gefragt !== geladenerPfad) return;
      beat = b; haupt = k; titel = b.titel; notiz = b.notiz;
      istSong = !!b.song;
      song = b.song ? { ...b.song } : { interpret: '', tempo: null, drummer: '', transcriber: '' };
      gespeichert = schreibeBeat(b);
    }, (e: Error) => (fehler = e.message));
  });

  const ganz = $derived.by((): Beat | null => {
    if (!beat) return null;
    const { song: _, ...rest } = beat;
    const angaben = { interpret: song.interpret.trim(), tempo: song.tempo ?? 0, drummer: song.drummer.trim(), transcriber: song.transcriber.trim() };
    return { ...rest, titel: titel.trim(), notiz: notiz.trim(), ...(istSong ? { song: angaben } : {}) };
  });
  /** Was noch fehlt, damit sich der Beat speichern oder exportieren lässt. */
  const mangel: string = $derived.by(() => {
    if (!ganz?.titel) return istSong ? 'Der Song braucht einen Titel' : 'Der Beat braucht einen Titel';
    if (!ganz.song) return '';
    if (!ganz.song.interpret) return 'Der Song braucht einen Interpreten';
    const { tempo } = ganz.song;
    return Number.isInteger(tempo) && tempo >= TEMPO.min && tempo <= TEMPO.max ? '' : `Der Song braucht ein Tempo, eine ganze Zahl von ${TEMPO.min} bis ${TEMPO.max}`;
  });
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
  const geist = $derived(!fuegtEin && !anzahl && getroffen && 'neu' in getroffen ? { beat: getroffen.danach, noten: [getroffen.neu] } : null);
  // Gleich nach dem Einfügen stehen die Noten schon da, dann gibt es nichts zu zeigen.
  const vorschau = $derived(fuegtEin && einfuegung && typeof einfuegung !== 'string' && einfuegung.beat.noten.length !== beat!.noten.length
    ? { beat: einfuegung.beat, noten: einfuegung.noten.filter((n) => !beat!.noten.some((m) => selbe(m, n))) } : null);
  const abweichend = $derived(!!beat && !!haupt && weichtAb(beat, haupt));
  const fehlende = $derived(beat && haupt ? verwaist(beat, haupt).map((i) => ({ ...i, takte: beat!.noten.filter((n) => n.instrument === i.id).map((n) => n.takt) })) : []);
  const fehlendeIds = $derived(new Set(fehlende.map((i) => i.id)));
  function ersetze(id: string, durch: string) {
    const neu = haupt!.instrumente.find((i) => i.id === durch);
    if (!neu) return;
    const vorher = fehlende.find((i) => i.id === id)!;
    aendere(ersetzeInstrument(beat!, id, neu));
    melde(`${vorher.name} durch ${neu.name} ersetzt. ${taste('rueckgaengig')} holt es zurück.`);
  }

  const takt = $derived(Math.min(gewaehlterTakt, beat?.takte ?? 1));
  const taktart = $derived(beat?.taktarten[takt - 1].join('/') ?? '');
  const gemischt = $derived(!!beat && beat.taktarten.some((t) => !gleicheTaktart(t, beat!.taktarten[0])));
  const angabe = $derived(beat ? angabeBei(beat, takt) : undefined);
  const zeichenFehlen = $derived(beat ? fehlendeZeichen(beat) : []);
  const nummern = $derived(beat ? taktnummern(beat) : []);
  /** So heisst der gewählte Takt für Menschen, Wiederholungen mitgezählt. */
  const nummer = $derived(nummern[takt - 1]);
  const wiederholt = $derived(beat ? wiederholungBei(beat, takt) : undefined);
  const wiederholungHier = $derived(beat && ort ? wiederholungBei(beat, ort.takt) : undefined);

  const hinweis = $derived.by(() => {
    if (fuegtEin) return typeof einfuegung === 'string' ? einfuegung : `${taste('einfuegen')} oder Klick: ${kopie.length === 1 ? '1 Note' : `${kopie.length} Noten`} einfügen`;
    if (anzahl) return `${anzahl} ausgewählt. ${taste('kopieren')} kopiert, ${taste('einfuegen')} fügt bei der Maus ein (${BEFEHL} halten zeigt die Vorschau), ${taste('loeschen')} entfernt, ${taste('flam')} macht Flams, ${taste('choke')} Chokes, ${taste('lauter')} ${taste('leiser')} lauter und leiser, ${taste('aufheben')} hebt die Auswahl auf.`;
    if (wiederholungHier) return 'Wiederholung. Rechtsklick löscht sie.';
    if (!beat || !getroffen) return 'Klick setzt eine Note. Klick auf eine Note wechselt das Instrument, Rechtsklick setzt einen Akzent. Ziehen wählt mehrere aus.';
    if ('neu' in getroffen) return `Klick: ${instrumentVon(beat.key, getroffen.neu.instrument)!.name} setzen`;
    const n = naechstesInstrument(beat, getroffen.treffer);
    const akzent = { laut: '^ für laut', leise: '( ) für leise' }[naechsterAkzent(beat, getroffen.treffer)!] ?? 'ohne Akzent';
    return `${instrumentVon(beat.key, getroffen.treffer.instrument)!.name}. Klick: ${n ? `zu ${n.name} wechseln` : 'löschen'}. Rechtsklick: ${akzent}. ${taste('flam')}: ${getroffen.treffer.flam ? 'kein Flam' : 'Flam'}. ${taste('choke')}: ${getroffen.treffer.choke ? 'kein Choke' : 'Choke'}. Alt-Klick: löschen`;
  });

  // Beim Tippen soll ⌘Z das ganze Wort zurücknehmen, nicht jeden Buchstaben.
  let zuletzt = '';
  function aendere(neu: Beat | null, art = '') {
    if (!beat || !neu || neu === beat) return;
    const weg = beat.noten.length - neu.noten.length;
    if (!art || art !== zuletzt) zurueck = [...zurueck.slice(-199), beat];
    zuletzt = art;
    vor = [];
    beat = neu;
    auswahl = NICHTS;
    if (weg > 1) melde(`${weg} Noten entfernt. ${taste('rueckgaengig')} holt sie zurück.`);
  }
  function rueckgaengig() {
    if (!beat || !zurueck.length) return;
    zuletzt = '';
    vor = [...vor, beat];
    auswahl = NICHTS;
    beat = zurueck.at(-1)!;
    zurueck = zurueck.slice(0, -1);
  }
  function wiederherstellen() {
    if (!beat || !vor.length) return;
    zuletzt = '';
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
    melde(`${kopie.length === 1 ? '1 Note' : `${kopie.length} Noten`} kopiert${auswahl.wiederholungen.length ? ', ohne Wiederholungszeichen' : ''}. ${taste('einfuegen')} fügt sie bei der Maus ein.`);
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
    const neu = setzeWiederholung(beat, takte, takt);
    if (!neu) return melde('Dafür braucht es zwei Takte davor. Wähl den Takt, nach dem das Zeichen stehen soll.', true);
    const hinter = wiederholt ? wiederholt.takt + wiederholt.takte - 1 : takt;
    aendere(neu);
    // Das neue Zeichen ist gewählt, damit das nächste dahinter kommt.
    gewaehlterTakt = hinter + takte;
  }

  const gibAn = (neu: Partial<Taktangabe>, art = '') => aendere(setzeAngabe(beat!, takt, neu), art);
  function zahlen() {
    if (!beat || !auswahl.noten.length) return;
    const behalten = auswahl;
    aendere(schalteZahlen(beat, auswahl.noten));
    auswahl = behalten;
  }
  const GABELNAMEN = { lauter: 'Lauter werden', leiser: 'Leiser werden' };
  const gabelHier = $derived(beat ? gabelUeber(beat, auswahl.noten) : undefined);
  const gabelMoeglich = $derived(auswahl.noten.some((n) => n.takt !== auswahl.noten[0].takt || n.start !== auswahl.noten[0].start));
  function gabel(art: Gabel['art']) {
    if (!beat) return;
    const neu = schalteGabel(beat, auswahl.noten, art);
    if (!neu) return melde('Wähl dafür mindestens zwei Schläge aus', true);
    const behalten = auswahl;
    aendere(neu);
    auswahl = behalten;
  }
  function gabeltext(neu: string) {
    if (!beat || !gabelHier) return;
    const behalten = auswahl;
    aendere(setzeGabeltext(beat, gabelHier, neu), `gabel${gabelHier.von.takt} ${gabelHier.von.start}`);
    auswahl = behalten;
  }
  async function alsPdf() {
    if (!ganz || exportiert) return;
    if (mangel) return melde(mangel, true);
    exportiert = true;
    await exportiere(ganz);
    exportiert = false;
  }

  // Gespeichert wird von selbst, kurz nach der letzten Änderung. Einen Titel zuerst fertig tippen lassen: Er
  // benennt auch die Datei um.
  let titelOffen = $state(false);
  let speicherfehler = $state('');
  /** Dieser Stand liess sich nicht speichern: erst bei der nächsten Änderung oder auf Knopfdruck nochmals versuchen. */
  let gescheitert = $state.raw<Beat | null>(null);
  $effect(() => {
    if (ganz === gescheitert || !geaendert || mangel || titelOffen || speichert) return;
    const uhr = setTimeout(speichern, 700);
    return () => clearTimeout(uhr);
  });

  let laufend: Promise<void> | null = null;
  function speichern(): Promise<void> {
    return (laufend ??= schreibe().finally(() => (laufend = null)));
  }
  async function schreibe() {
    if (!ganz || !geaendert || mangel) return;
    speichert = true;
    const stand = ganz;
    let inhalt = ganz;
    let fehlschlag = '';
    try {
      const alterTitel = JSON.parse(gespeichert).titel as string;
      if (inhalt.titel !== alterTitel) {
        try {
          const neuerPfad = await benenneBeatUm(geladenerPfad, inhalt.titel);
          if (neuerPfad !== geladenerPfad) { geladenerPfad = neuerPfad; ersetzeAdresse(link('beat', neuerPfad)); }
          void ladeBaum();
        } catch (e) {
          // Zum Beispiel weil es den Namen schon gibt: Die Noten werden trotzdem gesichert, unter dem alten Titel.
          fehlschlag = `Titel nicht geändert. ${(e as Error).message}`;
          inhalt = { ...inhalt, titel: alterTitel };
        }
      }
      const text = schreibeBeat(inhalt);
      if (text !== gespeichert) await api.schreibe(geladenerPfad, text);
      gespeichert = text;
    } catch (e) {
      fehlschlag = `Nicht gespeichert. ${(e as Error).message}`;
    }
    speicherfehler = fehlschlag;
    gescheitert = fehlschlag ? stand : null;
    speichert = false;
  }
  // Vor dem Verlassen der Seite sofort sichern. Läuft schon etwas, danach nochmals, was seither dazukam.
  $effect(() => {
    zustand.sichern = async () => { await laufend; await speichern(); await tick(); };
    return () => { zustand.sichern = null; };
  });

  // Auch bei jeder Mausbewegung, falls das Drücken oder Loslassen in einem anderen Fenster geschah.
  function merkeBefehl(e: KeyboardEvent | PointerEvent) { befehl = e.metaKey || e.ctrlKey; }
  function zusatz(art: 'flam' | 'choke') {
    if (!beat) return;
    const behalten = auswahl;
    if (anzahl) { aendere(wechsleZusatz(beat, auswahl.noten, art)); auswahl = behalten; }
    else if (treffer) aendere(wechsleZusatz(beat, [treffer], art));
  }
  function druck(e: KeyboardEvent) {
    merkeBefehl(e);
    if (vergleich) return;
    const aktion = aktionVon(e, zustand.tasten);
    if (!aktion) return;
    const mitBefehl = e.metaKey || e.ctrlKey;
    const imText = e.target instanceof HTMLInputElement && e.target.type !== 'checkbox';
    const imFeld = imText || e.target instanceof HTMLSelectElement;
    // Ohne ⌘ gehört die Taste dem Feld. Nach der Wahl in einer Liste zeigt die Maus aber wieder auf Noten.
    if (!mitBefehl && (imText || (imFeld && !treffer))) return;
    const tun: Record<Aktion, (() => void) | false> = {
      flam: !imText && (!!treffer || auswahl.noten.length > 0) && (() => { if (!e.repeat) zusatz('flam'); }),
      choke: !imFeld && (!!treffer || auswahl.noten.length > 0) && (() => { if (!e.repeat) zusatz('choke'); }),
      lauter: !imFeld && auswahl.noten.length > 0 && (() => { if (!e.repeat) gabel('lauter'); }),
      leiser: !imFeld && auswahl.noten.length > 0 && (() => { if (!e.repeat) gabel('leiser'); }),
      loeschen: !imFeld && anzahl > 0 && loescheAuswahl,
      aufheben: !imFeld && anzahl > 0 && (() => { auswahl = NICHTS; }),
      kopieren: !imFeld && anzahl > 0 && kopiereAuswahl,
      einfuegen: !imFeld && einfuegen,
      speichern: () => void speichern(),
      // In Textfeldern gehört ⌘Z dem Textfeld.
      rueckgaengig: !imText && rueckgaengig,
      wiederherstellen: !imText && wiederherstellen,
    };
    const los = tun[aktion];
    if (!los) return;
    e.preventDefault();
    los();
  }

  const artMoeglich = (art: Raster['art'], wert: number) => art === 'gerade' || (wert < 192 && !(art === 'punkt' && wert === 6));
  function waehleWert(wert: number) { raster = { wert, art: artMoeglich(raster.art, wert) ? raster.art : 'gerade' }; }
  function schalte(art: 'punkt' | 'triole') { raster = { ...raster, art: raster.art === art ? 'gerade' : art }; }
</script>

<svelte:window onkeydown={druck} onkeyup={merkeBefehl} onpointermove={merkeBefehl} onblur={() => (befehl = false)} />
<svelte:head><title>{titel || anzeigename(pfad.split('/').at(-1)!)}</title></svelte:head>

<a class="leise zurueck" href={link('ordner', elternpfad(pfad))}>Zurück zu {elternpfad(pfad).split('/').at(-1) || 'Alle Kapitel'}</a>

{#snippet bild(elemente: Element[], mitte?: number)}
  <svg fill="currentColor" viewBox="{mitte === undefined ? (elemente.some((e) => e.art === 'glyph' && e.x > 0) ? -13 : -23) : -18} -18 36 36" height="34" aria-hidden="true"><Zeichnung {elemente} /></svg>
{/snippet}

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
        <button aria-pressed={mitZahl(beat, auswahl.noten)} disabled={!auswahl.noten.length} onclick={zahlen}
          title="Über den ausgewählten Noten steht dann dauerhaft 1 e + a">Zählzeiten {mitZahl(beat, auswahl.noten) ? 'ausblenden' : 'einblenden'}</button>
      </div>
      <div class="gruppe">
        <button class="note" aria-pressed={auswahl.noten.length > 0 && auswahl.noten.every((n) => n.choke)} disabled={!auswahl.noten.length} aria-label="Choke, für die ausgewählten Noten" title="Choke, für die ausgewählten Noten: anschlagen und sofort mit der Hand abstoppen ({taste('choke')})" onclick={() => zusatz('choke')}>
          {@render bild(CHOKEBILD, 0)}
        </button>
      </div>
      <div class="gruppe" role="group" aria-label="Lautstärke">
        {#each GABELN as art (art)}
          <button class="note" aria-pressed={gabelHier?.art === art} disabled={!gabelMoeglich} aria-label="{GABELNAMEN[art]}, über den ausgewählten Noten" title="{GABELNAMEN[art]}, über den ausgewählten Noten ({taste(art)})" onclick={() => gabel(art)}>
            {@render bild(gabellinien(-1.3, 1.3, 0, art === 'lauter' ? 0 : 1, art === 'lauter' ? 1 : 0), 0)}
          </button>
        {/each}
        <input class="gabeltext" value={gabelHier?.text ?? ''} disabled={!gabelHier} maxlength="24" placeholder="HiHat …" aria-label="Notiz zu lauter oder leiser"
          title={gabelHier ? 'Steht klein am Anfang des Zeichens' : 'Notiz zu lauter oder leiser. Klick zuerst auf das Zeichen über den Noten.'} oninput={(e) => gabeltext(e.currentTarget.value)} />
      </div>
      <div class="gruppe">
        <button onclick={rueckgaengig} disabled={!zurueck.length} title={taste('rueckgaengig')}>Rückgängig</button>
        <button onclick={wiederherstellen} disabled={!vor.length} title={taste('wiederherstellen')}>Wiederherstellen</button>
      </div>
      <div class="umbruch"></div>
      <div class="gruppe">
        <label title={wiederholt ? 'Eine Wiederholung hat die Taktart ihres Originals' : undefined}>Taktart Takt {nummer}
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
        <button onclick={() => aendere(loescheTakt(beat!, takt))} disabled={beat.takte <= 1} aria-label="Takt {nummer} entfernen" title="Takt {nummer} entfernen">−</button>
        <span class="takte">{beat.takte} {beat.takte === 1 ? 'Takt' : 'Takte'}</span>
        <button onclick={() => aendere(fuegeTaktEin(beat!, takt))} aria-label="Takt nach Takt {nummer} einfügen" title="Takt nach Takt {nummer} einfügen">+</button>
      </div>
      <div class="gruppe" role="group" aria-label="Wiederholung">
        <button class="note" aria-label="1 Takt wiederholen, nach Takt {nummer}" title="1 Takt wiederholen, nach Takt {nummer}" onclick={() => wiederhole(1)}>
          <Symbol glyph="wiederholung1" hoehe={24} box="-2 -13 25 26" />
        </button>
        <button class="note" aria-label="2 Takte wiederholen, nach Takt {nummer}" title="2 Takte wiederholen, nach Takt {nummer}" onclick={() => wiederhole(2)}>
          <Symbol glyph="wiederholung2" hoehe={24} box="-2 -13 34.5 26" />
        </button>
      </div>
      <div class="gruppe" role="group" aria-label="Wiederholungszeichen">
        <button class="note" aria-pressed={!!angabe?.anfang} aria-label="Wiederholung beginnt vor Takt {nummer}" title="Wiederholung beginnt vor Takt {nummer}" onclick={() => gibAn({ anfang: angabe?.anfang ? undefined : true })}>
          {@render bild(wiederholungsstrich('anfang', 0))}
        </button>
        <button class="note" aria-pressed={!!angabe?.ende} aria-label="Wiederholung endet nach Takt {nummer}" title="Wiederholung endet nach Takt {nummer}" onclick={() => gibAn({ ende: angabe?.ende ? undefined : 2 })}>
          {@render bild(wiederholungsstrich('ende', 0))}
        </button>
        {#if angabe?.ende}
          <select aria-label="So oft spielen" value={angabe.ende} onchange={(e) => gibAn({ ende: Number(e.currentTarget.value) })}>
            {#each new Set([2, 3, 4, 5, 6, 7, 8, angabe.ende]) as n (n)}<option value={n}>{n}×</option>{/each}
          </select>
        {/if}
        <label title="Klammer für den ersten, zweiten … Durchgang">Klammer
          <select value={angabe?.klammer?.join() ?? ''} onchange={(e) => gibAn({ klammer: e.currentTarget.value.split(',').filter(Boolean).map(Number) })}>
            <option value="">keine</option>
            {#each new Set([...KLAMMERN, ...(angabe?.klammer ? [angabe.klammer.join()] : [])]) as k (k)}<option value={k}>{k.split(',').map((n) => `${n}.`).join(' ')}</option>{/each}
          </select>
        </label>
      </div>
      <div class="gruppe" role="group" aria-label="Sprünge">
        {#each ZIELE as ziel (ziel)}
          <button class="note" aria-pressed={angabe?.ziel === ziel} aria-label="{ZIELNAMEN[ziel]} über Takt {nummer}" title="{ZIELNAMEN[ziel]} über Takt {nummer}" onclick={() => gibAn({ ziel: angabe?.ziel === ziel ? undefined : ziel })}>
            {@render bild(zielzeichen(ziel, 0, 0), 0)}
          </button>
        {/each}
        <label title="Steht am Ende des Takts">Sprung
          <select value={angabe?.sprung ?? ''} onchange={(e) => gibAn({ sprung: (e.currentTarget.value || undefined) as Sprung | undefined })}>
            <option value="">keiner</option>
            {#each Object.entries(SPRUENGE) as [wert, name] (wert)}<option value={wert}>{name}</option>{/each}
          </select>
        </label>
      </div>
      <label class="taktnotiz">Notiz Takt {nummer}
        <input value={angabe?.text ?? ''} maxlength="40" placeholder="Vers, Chorus, Bridge …" oninput={(e) => gibAn({ text: e.currentTarget.value }, `text${takt}`)} />
      </label>
      {#if zeichenFehlen.length}<span class="fehlt">Für den Ablauf fehlt noch: {zeichenFehlen.join(', ')}</span>{/if}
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
    <input class="titel" bind:value={titel} onfocus={() => (titelOffen = true)} onblur={() => (titelOffen = false)} aria-label="Titel" maxlength="100" />
    {#if istSong}<button disabled={exportiert} onclick={alsPdf}>Als PDF exportieren</button>{/if}
    <span class={['stand', { offen: geaendert && (mangel || speicherfehler) }]} role="status">
      {#if geaendert && mangel}Noch nicht gespeichert. {mangel}
      {:else if geaendert && speicherfehler}{speicherfehler}
      {:else}{geaendert || speichert ? 'Speichert …' : 'Gespeichert'}{/if}
    </span>
    {#if geaendert && speicherfehler && !mangel}<button disabled={speichert} onclick={speichern}>Nochmals versuchen</button>{/if}
  </div>
  <div class="song">
    <label class="schalter"><input type="checkbox" bind:checked={istSong} /> Song</label>
    {#if istSong}
      <label><span>Interpret <b>*</b></span> <input bind:value={song.interpret} maxlength="100" required /></label>
      <label><span>Tempo <b>*</b></span> <input class="tempo" type="number" min={TEMPO.min} max={TEMPO.max} step="1" bind:value={song.tempo} required /></label>
      <label>Drummer <input bind:value={song.drummer} maxlength="100" /></label>
      <label>Transcriber <input bind:value={song.transcriber} maxlength="100" /></label>
    {/if}
    <label class="notiz">Notiz <input bind:value={notiz} maxlength="500" placeholder="Zum Beispiel: Ghost Notes ganz leise" /></label>
  </div>

  {#if abweichend || fehlende.length}
    <div class="abweichung">
      {#if abweichend}
        <span>Der Haupt-Key hat sich geändert. Dieser Beat zeigt noch seinen eigenen Key.</span>
        <button onclick={() => (vergleich = true)}>Haupt-Key übernehmen</button>
      {/if}
      {#each fehlende as i (i.id)}
        <div class="fehlend">
          <span>{i.name} fehlt im Haupt-Key: {i.takte.length === 1 ? '1 Note, rot markiert.' : `${i.takte.length} Noten, rot markiert.`}</span>
          <Taktliste {beat} takte={i.takte} onspringe={springe} />
          <select aria-label="{i.name} ersetzen durch" value="" onchange={(e) => ersetze(i.id, e.currentTarget.value)}>
            <option value="" disabled>Ersetzen durch …</option>
            {#each haupt.instrumente.filter((h) => h.linie !== null) as h (h.id)}<option value={h.id}>{h.name}</option>{/each}
          </select>
          <button onclick={() => aendere(ersetzeInstrument(beat!, i.id, null))}>Noten löschen</button>
        </div>
      {/each}
    </div>
  {/if}

  {#if pruefen.length}
    <div class="abweichung">
      <span>Beim Einlesen unsicher, bitte mit dem Original vergleichen. Takt:</span>
      {#each pruefen as t (t)}<button onclick={() => springe(t)} aria-pressed={takt === t}>{nummern[t - 1]}</button>{/each}
      {#if pruefen.includes(takt) && pruefen.length > 1}<button onclick={() => geprueft(pruefen.filter((t) => t !== takt))}>Takt {nummer} stimmt</button>{/if}
      <button onclick={() => geprueft([])}>Alles geprüft</button>
    </div>
  {/if}

  <Notenbild {beat} fest leiste={werkzeug} proZeile={PRO_ZEILE} {geist} einfuegung={vorschau} markiert={fehlendeIds} {treffer} {auswahl} {takt} schritt={rasterSchritt(raster)}
    onauswahl={(a) => (auswahl = a)} ontakt={(t) => (gewaehlterTakt = t)} onort={(o) => (ort = o)} onsetzen={setzen} onloeschen={loeschen} onrechtsklick={rechtsklick} ongabel={(g) => (auswahl = { noten: notenUnter(beat!, g), wiederholungen: [] })} ongabelweg={(g) => aendere(loescheGabel(beat!, g))} />

  {#if vergleich}
    <KeyVergleich {beat} {haupt}
      onfertig={(ja) => { vergleich = false; if (ja) aendere(uebernehmeKey(beat!, haupt!)); }} />
  {/if}
</div>
{/if}

<style>
  /* Notenbild.svelte hält die Zeile beim Taktwechsel selbst fest. Dafür braucht es unten etwas Platz zum Scrollen. */
  .editor { overflow-anchor: none; }
  .lang { min-height: calc(100vh + 6rem); }
  /* Steht die Leiste weiter unten, braucht das Notenblatt selbst den Abstand, den sonst sie hat (.leiste). */
  .editor > :global(.rolle > .blatt > .papier:first-child) { margin-top: 0.8rem; }
  .zurueck { display: inline-block; margin: 0 0 0.8rem -0.3rem; }
  .oben { display: flex; gap: 1rem; align-items: center; margin-bottom: 0.5rem; }
  .titel { flex: 1; min-width: 0; padding: 0.1rem 0.4rem; margin-left: -0.4rem; border-color: transparent; font-size: 2.1rem; font-weight: 750; letter-spacing: -0.02em; line-height: 1.1; }
  .titel:hover { border-color: var(--blech-dunkel); }
  .leiste { display: flex; flex-wrap: wrap; align-items: center; gap: 0.7rem 1rem; margin-top: 0.8rem; padding: 0.6rem 0.8rem; border-radius: 8px; background: var(--blech); }
  .gruppe { display: flex; align-items: center; gap: 0.3rem; }
  .note { width: 2.9rem; height: 2.9rem; padding: 0; }
  .note[aria-pressed='true'] { background: var(--blech-dunkel); border-color: var(--blech-dunkel); color: #7d8b8f; box-shadow: inset 0 1px 3px #0b2a2e40; }
  .leiste button[aria-pressed='true']:not(.note) { background: var(--blech-dunkel); }
  .umbruch { flex-basis: 100%; height: 0; margin-top: -0.7rem; }
  .taktnotiz { flex: 1; min-width: 18rem; white-space: nowrap; }
  .taktnotiz input { flex: 1; min-width: 0; max-width: 22rem; }
  .gabeltext { width: 7.5rem; }
  .fehlt { color: var(--kopf); font-size: 0.93rem; }
  .song { display: flex; flex-wrap: wrap; align-items: center; gap: 0.5rem 1.2rem; min-height: 2.35rem; color: var(--grau); }
  .song label { display: flex; align-items: center; gap: 0.5rem; }
  .song input { color: var(--tinte); width: 12rem; }
  .song b { color: var(--kopf); }
  .song .notiz { flex: 1; min-width: 16rem; }
  .song .notiz input { flex: 1; min-width: 0; max-width: 40rem; }
  .stand { color: var(--grau); font-size: 0.93rem; }
  .stand.offen { color: var(--fehler); }
  .song input.tempo { width: 5.5rem; }
  .song .schalter { cursor: pointer; }
  .song .schalter input { width: 1.1rem; height: 1.1rem; min-height: 0; accent-color: var(--akzent); }
  .takte { min-width: 4.6rem; text-align: center; font-variant-numeric: tabular-nums; }
  .leiste label { display: flex; align-items: center; gap: 0.5rem; }
  .abweichung { display: flex; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.8rem; margin-top: 0.8rem; padding-left: 0.8rem; border-left: 4px solid var(--kopf); font-size: 0.93rem; }
  .abweichung button, .abweichung select { min-height: 2rem; }
  .fehlend { display: flex; flex-basis: 100%; flex-wrap: wrap; align-items: center; gap: 0.4rem 0.8rem; }
  /* Immer eine Zeile, sonst springen die Noten beim Hovern. */
  .hinweis { margin: 0.6rem 0 0.3rem; color: var(--grau); font-size: 0.93rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
</style>
