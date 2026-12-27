<script lang="ts">
  import { schalteZahlen, selbe } from '../lib/bearbeiten.ts';
  import { neuerBeat, type Akzent, type Beat, type Instrument, type Note } from '../lib/modell.ts';
  import { geometrie, halsX, MASS, notenbild, zeitX, type Element } from '../lib/notenbild.ts';
  import Zeichnung from './Zeichnung.svelte';

  /** Anzahl Kapitel darüber: Ändert sie sich, wird neu geprüft, ob die Grafik noch Platz hat. */
  let { anzahl }: { anzahl: number } = $props();

  // Zwei Takte aus dem eigenen Zeichner, darum herum steht, was sich damit machen lässt.
  const teil = (id: string, linie: number, kopf: Instrument['kopf'], stimme: Instrument['stimme'] = 'oben', zeichen: Instrument['zeichen'] = null): Instrument => ({ id, name: id, linie, kopf, zeichen, stimme });
  const key = { format: 1 as const, instrumente: [
    teil('hihat', 5, 'kreuz'), teil('offen', 5, 'kreuz', 'oben', 'offen'), teil('snare', 1, 'normal'), teil('tom', 3, 'normal'), teil('standtom', -1, 'normal'), teil('kick', -3, 'normal', 'unten'),
  ] };
  const n = (instrument: string, takt: number, start: number, akzent?: Akzent): Note => ({ instrument, takt, start, ...(akzent ? { akzent } : {}) });
  const neu = n('kick', 1, 120);
  const hihat = [0, 24, 48, 72, 96, 120, 144, 168].map((s) => n('hihat', 1, s));
  const beat: Beat = schalteZahlen({
    ...neuerBeat('Beispiel', key),
    noten: [
      ...hihat, n('kick', 1, 0), n('snare', 1, 48), n('snare', 1, 84, 'leise'), n('kick', 1, 96), neu, n('snare', 1, 144),
      n('offen', 2, 0), n('kick', 2, 0), n('snare', 2, 48, 'laut'), n('snare', 2, 60), n('snare', 2, 72), n('snare', 2, 84),
      n('tom', 2, 96), n('tom', 2, 108), n('tom', 2, 120), n('tom', 2, 132), n('standtom', 2, 144), n('standtom', 2, 160), n('standtom', 2, 176), n('kick', 2, 48),
    ],
    angaben: [{ takt: 1, text: 'Chorus', ziel: 'segno', anfang: true }, { takt: 2, ende: 2, sprung: 'ds-coda' }],
  }, hihat);
  const geo = geometrie(beat, 2);
  const [z] = notenbild(beat, { proZeile: 2 });
  const x = (takt: number, start: number) => zeitX(geo, takt, start) + MASS.kopfbreite / 2;
  const hoehe = (passt: (e: Element) => boolean) => { const e = z.elemente.find(passt); return e && 'y' in e ? e.y : 0; };

  const OBEN = z.oben - 2.6, UNTEN = z.unten + 4;
  type Hinweis = { text: string; x: number; y: number; bis?: number; anker: 'start' | 'middle' | 'end' };
  const hinweise: Hinweis[] = [
    { text: 'Notiz zu jedem Takt', x: geo.takte[0].links + 5.5, y: OBEN, bis: hoehe((e) => e.art === 'text' && e.text === 'Chorus') - 2.1, anker: 'middle' },
    { text: 'Zählzeiten', x: halsX(geo, 1, 120, 'oben'), y: OBEN, bis: hoehe((e) => e.teil === 'zahl') - 1.8, anker: 'middle' },
    { text: 'Akzente', x: x(2, 48), y: OBEN, bis: hoehe((e) => e.art === 'strich' && e.note?.akzent === 'laut') - 0.7, anker: 'middle' },
    { text: 'Wiederholungen und Coda', x: z.breite - 4, y: OBEN, bis: hoehe((e) => e.art === 'text' && e.text.startsWith('D.S.')) - 2.1, anker: 'end' },
    { text: 'Ein Klick setzt eine Note', x: halsX(geo, 1, 120, 'unten'), y: UNTEN, bis: z.unten - 0.3, anker: 'middle' },
    { text: 'Songs aus PDFs einlesen und auf A4 exportieren', x: x(2, 90), y: UNTEN, anker: 'middle' },
  ];
  const E = 10;
  const ausschnitt = { oben: OBEN - 2.2, hoehe: UNTEN + 1.2 - OBEN + 2.2 };
  const verhaeltnis = z.breite / ausschnitt.hoehe;

  const BREITE_MAX = 1050;
  let fenster = $state(0);
  let breite = $state(0);
  let anfang = $state(Infinity);
  let platz: HTMLDivElement;
  $effect(() => {
    void [anzahl, breite, fenster];
    anfang = platz.getBoundingClientRect().top + scrollY;
  });
  // Nur zeigen, wenn sie ohne Scrollen ganz hineinpasst und die Schrift lesbar bleibt.
  const passt = $derived(breite >= 620 && anfang + Math.min(breite, BREITE_MAX) / verhaeltnis + 48 <= fenster);
</script>

<svelte:window bind:innerHeight={fenster} />

<div class={{ platz: true, voll: passt }} bind:this={platz} bind:clientWidth={breite} style:height={passt ? `${fenster - anfang}px` : undefined}>
  {#if passt}
    <svg style="max-width: {BREITE_MAX}px" viewBox="0 {ausschnitt.oben * E} {z.breite * E} {ausschnitt.hoehe * E}" role="img"
      aria-label="Beispiel mit zwei Takten: {hinweise.map((h) => h.text).join(', ')}">
      <Zeichnung elemente={z.elemente} klasse={(e) => (e.note && selbe(e.note, neu) ? 'treffer' : undefined)} />
      {#each hinweise as h (h.text)}
        {#if h.bis !== undefined}<line x1={h.x * E} x2={h.x * E} y1={(h.y < 0 ? h.y + 0.7 : h.y - 1.9) * E} y2={h.bis * E} />{/if}
        <text x={(h.anker === 'end' ? z.breite - 0.4 : h.x) * E} y={h.y * E} text-anchor={h.anker}>{h.text}</text>
      {/each}
    </svg>
  {/if}
</div>

<style>
  /* In der Mitte des freien Platzes, zurückhaltend, damit die Kapitel im Vordergrund bleiben. */
  .platz { display: grid; place-items: center; }
  /* Der untere Rand der Seite zählt zum freien Platz. */
  .voll { margin-bottom: -6rem; }
  svg { display: block; width: 100%; fill: currentColor; opacity: 0.62; }
  @media screen { :global([data-thema='dunkel']) svg { opacity: 0.8; } }
  line { stroke: var(--akzent); stroke-width: 1; opacity: 0.55; }
  text { font-size: 17px; font-weight: 600; fill: var(--akzent); }
</style>
