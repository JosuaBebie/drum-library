<script lang="ts">
  import { flushSync } from 'svelte';
  import { anordnung, LEISTE, LUECKE, type Blatt as Seite } from '../lib/blatt.ts';
  import Blatt from './Blatt.svelte';

  /** Blätter so gross wie möglich und ganz sichtbar, zum Blättern und Zoomen. */
  let { titel, seiten, start, onzu }: { titel: string; seiten: Seite[]; start: number; onzu: () => void } = $props();

  const MAX = 5;
  let breite = $state(window.innerWidth);
  let hoehe = $state(window.innerHeight);
  let zoom = $state(1);
  // svelte-ignore state_referenced_locally
  let seite = $state(start);
  let flaeche: HTMLElement;

  const plan = $derived(anordnung(breite, hoehe, seiten.length));
  const gruppen = $derived(Array.from({ length: Math.ceil(seiten.length / plan.spalten) }, (_, i) => seiten.slice(i * plan.spalten, (i + 1) * plan.spalten)));
  const gruppe = $derived(Math.floor(seite / plan.spalten));

  const geheZu = (g: number, behavior: ScrollBehavior) => {
    const ziel = flaeche.children[g] as HTMLElement | undefined;
    if (ziel) flaeche.scrollTo({ left: ziel.offsetLeft, top: 0, behavior });
  };
  /** Dorthin blättert es gerade. Solange zählt nicht, was unterwegs in der Mitte steht, sonst verliert schnelles Tippen Seiten. */
  let unterwegs: number | null = null;
  function blaettere(richtung: number) {
    const g = Math.min(gruppen.length - 1, Math.max(0, gruppe + richtung));
    if (g === gruppe) return;
    seite = g * plan.spalten;
    unterwegs = (flaeche.children[g] as HTMLElement).offsetLeft;
    geheZu(g, matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth');
  }

  // Nach dem Drehen des Geräts bleibt dieselbe Seite offen. Bis dahin zählt das Scrollen des Browsers nicht.
  let gemessen = '';
  $effect(() => {
    const neu = `${breite} ${hoehe} ${plan.spalten}`;
    if (neu === gemessen) return;
    geheZu(gruppe, 'instant');
    gemessen = neu;
  });
  function gescrollt() {
    if (gemessen !== `${breite} ${hoehe} ${plan.spalten}` || flaeche.clientWidth + (plan.leiste === 'seite' ? LEISTE : 0) !== breite) return;
    if (unterwegs !== null && Math.abs(flaeche.scrollLeft - unterwegs) > 2) return;
    unterwegs = null;
    const mitte = flaeche.scrollLeft + flaeche.clientWidth / 2;
    const g = [...flaeche.children].findLastIndex((k) => (k as HTMLElement).offsetLeft <= mitte);
    if (g >= 0 && g !== gruppe) seite = g * plan.spalten;
  }

  /** Der Punkt unter den Fingern oder dem Mauszeiger bleibt beim Zoomen, wo er ist. */
  function zoome(auf: number, x = flaeche.clientWidth / 2, y = flaeche.getBoundingClientRect().top + flaeche.clientHeight / 2) {
    const neu = Math.min(MAX, Math.max(1, auf));
    if (neu === zoom) return;
    unterwegs = null;
    const naechste = [...flaeche.querySelectorAll<HTMLElement>('.blatt')]
      .map((el) => ({ el, r: el.getBoundingClientRect() }))
      .reduce((a, b) => (Math.abs(b.r.x + b.r.width / 2 - x) < Math.abs(a.r.x + a.r.width / 2 - x) ? b : a));
    const [fx, fy] = [(x - naechste.r.x) / naechste.r.width, (y - naechste.r.y) / naechste.r.height];
    flushSync(() => (zoom = neu));
    if (neu === 1) return geheZu(gruppe, 'instant');
    const r = naechste.el.getBoundingClientRect();
    flaeche.scrollBy({ left: r.x + fx * r.width - x, top: r.y + fy * r.height - y, behavior: 'instant' });
  }

  /** Ist die ganze Seite vom Browser vergrössert, bleibt das Zoomen ihm überlassen, sonst käme man nicht mehr heraus. */
  let seiteGezoomt = $state(false);
  const pruefeSeite = () => (seiteGezoomt = (window.visualViewport?.scale ?? 1) > 1.01);
  function gesten(el: HTMLElement) {
    const ab = new AbortController();
    const hoere = (art: string, f: (e: any) => void) => el.addEventListener(art, f, { passive: false, signal: ab.signal });
    let anfang = { zoom: 1, abstand: 1, finger: '' };
    let bild = 0;
    const sanft = (auf: number, x: number, y: number) => { cancelAnimationFrame(bild); bild = requestAnimationFrame(() => zoome(auf, x, y)); };

    pruefeSeite();
    window.visualViewport?.addEventListener('resize', pruefeSeite, { signal: ab.signal });

    hoere('pointerdown', () => (unterwegs = null));
    // Es zählen die zwei zuletzt aufgesetzten Finger, so stört ein aufliegender Handballen nicht. Wechselt das Paar,
    // beginnt das Zoomen beim aktuellen Stand neu, sonst würde der andere Abstand als Zoomen gelten.
    // Die Reihenfolge in `touches` ist nicht in jedem Browser jene des Aufsetzens.
    let reihe: number[] = [];
    const finger = (e: TouchEvent) => {
      const da = new Map([...e.touches].map((t) => [t.identifier, t]));
      reihe = [...new Set([...reihe, ...da.keys()])].filter((id) => da.has(id));
      if (e.touches.length < 2) { anfang.finger = ''; return; }
      if (seiteGezoomt) return;
      if (e.cancelable) e.preventDefault();
      const [a, b] = reihe.slice(-2).map((id) => da.get(id)!);
      const abstand = Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY));
      const paar = `${a.identifier} ${b.identifier}`;
      if (anfang.finger !== paar) { anfang = { zoom, abstand, finger: paar }; return; }
      sanft((anfang.zoom * abstand) / anfang.abstand, (a.clientX + b.clientX) / 2, (a.clientY + b.clientY) / 2);
    };
    for (const art of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) hoere(art, finger);
    // Safari meldet das Zoomen auf dem Trackpad als Geste. Auf iPad und iPhone zählen die Finger oben.
    const trackpad = !('ontouchstart' in window);
    hoere('gesturestart', (e) => { if (seiteGezoomt) return; e.preventDefault(); if (trackpad) anfang = { zoom, abstand: 1, finger: '' }; });
    hoere('gesturechange', (e) => { if (seiteGezoomt) return; e.preventDefault(); if (trackpad) sanft(anfang.zoom * e.scale, e.clientX, e.clientY); });

    let letztes = 0;
    hoere('wheel', (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        // Ein Mausrad liefert grosse Schritte, ein Trackpad viele kleine.
        return zoome(zoom * Math.exp(-Math.max(-30, Math.min(30, e.deltaY)) / 100), e.clientX, e.clientY);
      }
      if (zoom > 1 || Math.abs(e.deltaX) >= Math.abs(e.deltaY)) return;
      // Ganz sichtbare Blätter lassen sich nicht nach unten schieben, darum blättert das Rad, einmal pro Bewegung.
      e.preventDefault();
      if (e.timeStamp - letztes > 180) blaettere(Math.sign(e.deltaY));
      letztes = e.timeStamp;
    });
    return () => { ab.abort(); cancelAnimationFrame(bild); };
  }

  function taste(e: KeyboardEvent) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const pfeile = zoom === 1;
    if (e.key === 'PageDown' || (pfeile && ['ArrowRight', 'ArrowDown'].includes(e.key))) blaettere(1);
    else if (e.key === 'PageUp' || (pfeile && ['ArrowLeft', 'ArrowUp'].includes(e.key))) blaettere(-1);
    else if (e.key === '+') zoome(zoom * 1.4);
    else if (e.key === '-') zoome(zoom / 1.4);
    else if (e.key === '0') zoome(1);
    else return;
    e.preventDefault();
  }
</script>

{#snippet zeichen(pfad: string)}<svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true"><path d={pfad} fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>{/snippet}

<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<dialog class={[plan.leiste, { seiteGezoomt }]} style="--leiste-platz: {LEISTE}px; --luecke: {LUECKE}px; --b: {plan.breite * zoom}px" aria-label={titel} bind:clientWidth={breite} bind:clientHeight={hoehe}
  {@attach (d) => (d as HTMLDialogElement).showModal()} {@attach gesten} onclose={onzu} onkeydown={taste}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class={["flaeche", { ganz: zoom === 1 }]} bind:this={flaeche} onscroll={gescrollt} ondblclick={(e) => zoome(zoom > 1 ? 1 : 2, e.clientX, e.clientY)}>
    {#each gruppen as blaetter, g}
      <div class="gruppe">
        {#each blaetter as blatt, i}<div class="blatt" role="img" aria-label="Seite {g * plan.spalten + i + 1} von {seiten.length}"><Blatt {blatt} /></div>{/each}
      </div>
    {/each}
  </div>
  <div class="leiste">
    <button aria-label="Schliessen" title="Schliessen" onclick={(e) => e.currentTarget.closest('dialog')!.close()}>{@render zeichen('M6 6l12 12M18 6L6 18')}</button>
    <span></span>
    <button aria-label="Grösser" title="Grösser (+)" disabled={zoom >= MAX} onclick={() => zoome(zoom * 1.4)}>{@render zeichen('M12 5v14M5 12h14')}</button>
    <button aria-label="Kleiner" title="Kleiner (-)" disabled={zoom <= 1} onclick={() => zoome(zoom / 1.4)}>{@render zeichen('M5 12h14')}</button>
    <button aria-label="Ganzes Blatt" title="Ganzes Blatt (0)" disabled={zoom === 1} onclick={() => zoome(1)}>{@render zeichen('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5')}</button>
    {#if gruppen.length > 1}
      <span></span>
      <button aria-label="Zurückblättern" title="Zurückblättern" disabled={gruppe === 0} onclick={() => blaettere(-1)}>{@render zeichen('M15 5l-7 7 7 7')}</button>
      <button aria-label="Weiterblättern" title="Weiterblättern" disabled={gruppe >= gruppen.length - 1} onclick={() => blaettere(1)}>{@render zeichen('M9 5l7 7-7 7')}</button>
    {/if}
  </div>
</dialog>

<style>
  /* Sonst steht der Scrollbalken der Seite dahinter neben den Blättern. */
  :global(html:has(.flaeche)) { overflow: hidden; }
  dialog { width: 100vw; max-width: none; height: 100dvh; max-height: none; margin: 0; padding: 0; overflow: hidden; border: 0; background: #0b2a2e; }
  /* Auch auf der Leiste, sonst vergrössert der Browser dort die ganze Seite. */
  dialog, .flaeche, .leiste, .leiste button { touch-action: pan-x pan-y; }
  .seiteGezoomt, .seiteGezoomt :is(.flaeche, .leiste, .leiste button) { touch-action: auto; }
  dialog[open] { display: flex; }
  dialog.oben { flex-direction: column-reverse; }
  .flaeche { position: relative; flex: 1; min-width: 0; min-height: 0; display: flex; overflow: auto; overscroll-behavior: contain; }
  .ganz { scroll-snap-type: x mandatory; scrollbar-width: none; }
  .ganz::-webkit-scrollbar { display: none; }
  .gruppe { flex: none; display: flex; justify-content: center; gap: var(--luecke); min-width: 100%; scroll-snap-align: start; scroll-snap-stop: always; }
  /* margin statt align-items: center, sonst wäre beim Zoomen der obere Rand nicht erreichbar. */
  .blatt { flex: none; width: var(--b); margin: auto 0; }
  .leiste { flex: none; display: flex; align-items: center; gap: 0.25rem; padding: 6px; }
  .seite .leiste { flex-direction: column; width: var(--leiste-platz); overflow-y: auto; scrollbar-width: none; }
  .oben .leiste { height: var(--leiste-platz); }
  .leiste span { flex: 0 1 1rem; }
  .leiste button { flex: none; width: 44px; height: 44px; min-height: 0; padding: 0; border-color: transparent; background: none; color: #fff; }
  .leiste button:hover:not(:disabled) { border-color: #ffffff80; }
</style>
