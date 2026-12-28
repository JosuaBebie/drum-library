<script lang="ts">
  import { schalteZahlen, selbe } from '../lib/bearbeiten.ts';
  import { neuerBeat, type Akzent, type Beat, type Instrument, type Note } from '../lib/modell.ts';
  import { geometrie, halsX, MASS, notenbild, zeitX, type Element } from '../lib/notenbild.ts';
  import Zeichnung from './Zeichnung.svelte';

  /** Anzahl Kapitel darüber: Ändert sie sich, wird neu geprüft, ob die Grafik noch Platz hat. */
  let { anzahl }: { anzahl: number } = $props();

  // Zwei Takte aus dem eigenen Zeichner, darum herum steht, was sich damit machen lässt.
  const teil = (id: string, linie: number, kopf: Instrument['kopf'], zeichen: Instrument['zeichen'] = null): Instrument => ({ id, name: id, linie, kopf, zeichen });
  const key = { format: 1 as const, instrumente: [
    teil('hihat', 5, 'kreuz'), teil('offen', 5, 'kreuz', 'offen'), teil('snare', 1, 'normal'), teil('tom', 3, 'normal'), teil('standtom', -1, 'normal'), teil('kick', -3, 'normal'),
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
  type Hinweis = { text: string; x: number; y: number; bis?: number; anker: 'start' | 'middle' | 'end' };
  const E = 10;

  /** `proZeile` 2 stellt die Takte nebeneinander, 1 für schmale Bildschirme untereinander, mit grösserer Schrift. */
  function zeichne(proZeile: 1 | 2) {
    const geo = geometrie(beat, proZeile);
    const schrift = proZeile === 2 ? 1.7 : 1.55;
    const x = (takt: number, start: number) => zeitX(geo, takt, start) + MASS.kopfbreite / 2;
    return notenbild(beat, { proZeile }).map((z, i) => {
      const hoehe = (passt: (e: Element) => boolean) => { const e = z.elemente.find(passt); return e && 'y' in e ? e.y : 0; };
      const OBEN = z.oben - 2.6, UNTEN = z.unten + 4;
      const erster: Hinweis[] = [
        { text: 'Notiz zu jedem Takt', x: geo.takte[0].links + 5.5, y: OBEN, bis: hoehe((e) => e.art === 'text' && e.text === 'Chorus') - 2.1, anker: 'middle' },
        { text: 'Zählzeiten', x: halsX(geo, 1, 120), y: OBEN, bis: hoehe((e) => e.teil === 'zahl') - 1.8, anker: 'middle' },
        { text: 'Ein Klick setzt eine Note', x: halsX(geo, 1, 120), y: UNTEN, bis: z.unten - 0.3, anker: 'middle' },
      ];
      const zweiter: Hinweis[] = [
        { text: 'Akzente', x: x(2, 48), y: OBEN, bis: hoehe((e) => e.art === 'strich' && e.note?.akzent === 'laut') - 0.7, anker: 'middle' },
        { text: 'Wiederholungen und Coda', x: z.breite - 4, y: OBEN, bis: hoehe((e) => e.art === 'text' && e.text.startsWith('D.S.')) - 2.1, anker: 'end' },
        { text: 'Songs aus PDFs einlesen und auf A4 exportieren', x: proZeile === 2 ? x(2, 90) : z.breite / 2, y: UNTEN, anker: 'middle' },
      ];
      const hinweise = proZeile === 2 ? [...erster, ...zweiter] : i ? zweiter : erster;
      return { elemente: z.elemente, breite: z.breite, oben: OBEN - 2.2, hoehe: UNTEN - OBEN + 3.4, schrift, hinweise };
    });
  }
  const [nebeneinander, untereinander] = [zeichne(2), zeichne(1)];
  const verhaeltnis = (b: typeof nebeneinander) => b.reduce((h, z) => h + z.hoehe / z.breite, 0);

  const BREITE_MAX = 1050;
  const SCHMAL_MAX = 560;
  let fenster = $state(0);
  let breite = $state(0);
  let anfang = $state(Infinity);
  let platz: HTMLDivElement;
  $effect(() => {
    void [anzahl, breite, fenster];
    anfang = platz.getBoundingClientRect().top + scrollY;
  });
  // Nur zeigen, was ohne Scrollen ganz hineinpasst und lesbar bleibt. Auf dem Handy im Querformat fehlt dafür die Höhe.
  const reicht = (b: typeof nebeneinander, max: number) => anfang + Math.min(breite, max) * verhaeltnis(b) + (b === nebeneinander ? 48 : 16) <= fenster;
  const bilder = $derived(
    breite >= 620 && reicht(nebeneinander, BREITE_MAX) ? nebeneinander
    : breite >= 300 && reicht(untereinander, SCHMAL_MAX) ? untereinander
    : breite >= 300 && breite < 620 && reicht(untereinander.slice(0, 1), SCHMAL_MAX) ? untereinander.slice(0, 1)
    : []);
</script>

<svelte:window bind:innerHeight={fenster} />

<div class={{ platz: true, voll: bilder.length }} bind:this={platz} bind:clientWidth={breite} style:height={bilder.length ? `${fenster - anfang}px` : undefined}>
  {#if bilder.length}
    <div class="bilder" role="img" aria-label="Beispiel aus dem Notenheft: {bilder.flatMap((b) => b.hinweise.map((h) => h.text)).join(', ')}">
      {#each bilder as b}
        <svg style="max-width: {bilder === nebeneinander ? BREITE_MAX : SCHMAL_MAX}px" viewBox="0 {b.oben * E} {b.breite * E} {b.hoehe * E}" aria-hidden="true">
          <Zeichnung elemente={b.elemente} klasse={(e) => (e.note && selbe(e.note, neu) ? 'treffer' : undefined)} />
          {#each b.hinweise as h (h.text)}
            {#if h.bis !== undefined}<line x1={h.x * E} x2={h.x * E} y1={(h.y < 0 ? h.y + 0.7 : h.y - 1.9) * E} y2={h.bis * E} />{/if}
            <text x={(h.anker === 'end' ? b.breite - 0.4 : h.x) * E} y={h.y * E} font-size={b.schrift * E} text-anchor={h.anker}>{h.text}</text>
          {/each}
        </svg>
      {/each}
    </div>
  {/if}
</div>

<style>
  /* In der Mitte des freien Platzes, zurückhaltend, damit die Kapitel im Vordergrund bleiben. */
  .platz { display: grid; place-items: center; }
  /* Der untere Rand der Seite zählt zum freien Platz. */
  .voll { margin-bottom: -6rem; }
  .bilder { width: 100%; }
  svg { display: block; width: 100%; margin: 0 auto; fill: currentColor; opacity: 0.62; }
  @media screen { :global([data-thema='dunkel']) svg { opacity: 0.8; } }
  line { stroke: var(--akzent); stroke-width: 1; opacity: 0.55; }
  text { font-weight: 600; fill: var(--akzent); }
</style>
