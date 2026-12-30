<script module lang="ts">
  import { FARBEN, type Farbe } from '../lib/notizen.ts';
  /** Bleibt gewählt, bis die Seite neu geladen wird. */
  let zuletzt: Farbe = 'rot';
</script>

<script lang="ts">
  import { flushSync } from 'svelte';
  import { A4, anordnung, gruppiere, LEISTE, LUECKE, type Blatt as Seite } from '../lib/blatt.ts';
  import { beruehrt, lage, verankere, type Notizen, type Strich } from '../lib/notizen.ts';
  import Blatt from './Blatt.svelte';
  import Handschrift from './Handschrift.svelte';
  import { behalte, ladeNotizen, merkeNotizen } from './notizspeicher.ts';

  /** Blätter so gross wie möglich und ganz sichtbar, zum Blättern und Zoomen. Nach dem letzten Blatt folgt der nächste Song. */
  let { songs, start, onzu }: { songs: { pfad: string; titel: string; seiten: Seite[]; spuren: string[] }[]; start: { song: number; seite: number }; onzu: () => void } = $props();

  const MAX = 5;
  let breite = $state(window.innerWidth);
  let hoehe = $state(window.innerHeight);
  let zoom = $state(1);
  /** Über alle Songs gezählt. */
  // svelte-ignore state_referenced_locally
  let seite = $state(songs.slice(0, start.song).reduce((n, s) => n + s.seiten.length, 0) + start.seite);
  let flaeche: HTMLElement;

  const plan = $derived(anordnung(breite, hoehe, Math.max(...songs.map((s) => s.seiten.length))));
  const alle = $derived(songs.flatMap((s) => s.seiten.map((blatt, i) => ({ blatt, nr: i + 1, von: s.seiten.length, titel: s.titel }))));
  const songVon = (nr: number) => gruppen.find((g) => nr < g.bis)!.song;
  const gruppen = $derived(gruppiere(songs.map((s) => s.seiten.length), plan.spalten));
  const gruppe = $derived(gruppen.findIndex((g) => seite < g.bis));
  const song = $derived(gruppen[gruppe].song);

  const geheZu = (g: number, behavior: ScrollBehavior) => {
    const ziel = flaeche.children[g] as HTMLElement | undefined;
    if (ziel) flaeche.scrollTo({ left: ziel.offsetLeft, top: 0, behavior });
  };
  /** Dorthin blättert es gerade. Solange zählt nicht, was unterwegs in der Mitte steht, sonst verliert schnelles Tippen Seiten. */
  let unterwegs: number | null = null;
  function blaettere(richtung: number) {
    const g = Math.min(gruppen.length - 1, Math.max(0, gruppe + richtung));
    if (g === gruppe) return;
    if (zoom > 1) {
      flushSync(() => (seite = gruppen[g].von));
      return flaeche.scrollTo({ left: 0, top: 0, behavior: 'instant' });
    }
    seite = gruppen[g].von;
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
    if (zoom > 1) return;
    if (gemessen !== `${breite} ${hoehe} ${plan.spalten}` || flaeche.clientWidth + (plan.leiste === 'seite' ? LEISTE : 0) !== breite) return;
    if (unterwegs !== null && Math.abs(flaeche.scrollLeft - unterwegs) > 2) return;
    unterwegs = null;
    const mitte = flaeche.scrollLeft + flaeche.clientWidth / 2;
    const g = [...flaeche.children].findLastIndex((k) => (k as HTMLElement).offsetLeft <= mitte);
    if (g >= 0 && g !== gruppe) seite = gruppen[g].von;
  }

  let songliste = $state<HTMLElement>();
  function springe(zu: number) {
    songliste?.hidePopover();
    zoome(1);
    unterwegs = null;
    const g = gruppen.findIndex((x) => x.song === zu);
    seite = gruppen[g].von;
    geheZu(g, 'instant');
  }

  // ---------- Notizen ----------

  /** Pro Song, null bis sie geladen sind. */
  let notizen = $state.raw<Notizen[] | null>(null);
  let hinweis = $state('');
  let werkzeuge = $state(false);
  let werkzeug = $state<Farbe | 'radierer'>(zuletzt);
  let versteckt = $state(false);
  let entsteht = $state.raw<{ nr: number; farbe: Farbe; punkte: number[] } | null>(null);
  /** Was sich rückgängig machen lässt: der Song und seine Striche davor. */
  let vorher = $state.raw<{ song: number; striche: Strich[] }[]>([]);
  // svelte-ignore state_referenced_locally
  ladeNotizen(songs).then((n) => (notizen = n), () => (hinweis = 'Notizen lassen sich auf diesem Gerät nicht speichern.'));

  const setze = (song: number, striche: Strich[]) => (notizen = notizen!.with(song, { ...notizen![song], striche }));
  function sichere(song: number, davor?: Strich[]) {
    if (davor) vorher = [...vorher, { song, striche: davor }];
    behalte();
    merkeNotizen(songs[song].pfad, notizen![song]).then(() => (hinweis = ''), () => (hinweis = 'Die Notiz liess sich nicht speichern.'));
  }
  function rueckgaengig() {
    const letzte = vorher.at(-1);
    if (!letzte) return;
    vorher = vorher.slice(0, -1);
    setze(letzte.song, letzte.striche);
    sichere(letzte.song);
  }
  function waehle(w: Farbe | 'radierer') {
    werkzeug = w;
    if (w !== 'radierer') zuletzt = w;
    versteckt = false;
  }

  /** Der Stift schreibt immer, die Maus nur mit offenen Werkzeugen. Finger blättern und zoomen. */
  let zeiger: number | null = null;
  let mitFinger = true;
  function schreiben(el: HTMLElement) {
    let nr = 0, davor: Strich[] = [], punkte: number[] = [], blatt: HTMLElement;
    let letzter = { zeit: -Infinity, takt: 0, nr: -1 };
    const aufBlatt = (e: PointerEvent) => {
      const r = blatt.getBoundingClientRect();
      return [((e.clientX - r.x) / r.width) * A4.breite, ((e.clientY - r.y) / r.height) * A4.hoehe];
    };
    const zieh = (e: PointerEvent) => {
      const song = songVon(nr);
      const teile = e.getCoalescedEvents?.() ?? [];
      for (const t of teile.length ? teile : [e]) {
        const [x, y] = aufBlatt(t);
        if (werkzeug !== 'radierer') { punkte.push(x, y); continue; }
        // Bei schnellen Bewegungen liegen die Meldungen weit auseinander, darum zählt auch der Weg dazwischen.
        const [vx, vy] = punkte.length ? punkte : [x, y];
        const schritte = Math.max(1, Math.ceil(Math.hypot(x - vx, y - vy) / 5));
        const weg = Array.from({ length: schritte }, (_, i) => [vx + ((x - vx) * (i + 1)) / schritte, vy + ((y - vy) * (i + 1)) / schritte]);
        punkte = [x, y];
        const da = notizen![song].striche;
        const rest = da.filter((s) => { const p = lage(alle[nr].blatt, s); return !p || !weg.some(([wx, wy]) => beruehrt(p, wx, wy, 6)); });
        if (rest.length < da.length) setze(song, rest);
      }
      if (werkzeug !== 'radierer') entsteht = { nr, farbe: werkzeug, punkte };
    };
    const ab = (e: PointerEvent) => {
      mitFinger = e.pointerType === 'touch';
      if (!notizen || zeiger !== null || e.button !== 0 || !(e.pointerType === 'pen' || (e.pointerType === 'mouse' && werkzeuge))) return;
      const ziel = (e.target as Element).closest<HTMLElement>('.blatt');
      if (!ziel) return;
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      [zeiger, blatt, nr, punkte] = [e.pointerId, ziel, Number(ziel.dataset.nr), []];
      davor = notizen[songVon(nr)].striche;
      werkzeuge = true;
      versteckt = false;
      zieh(e);
    };
    const weiter = (e: PointerEvent) => { if (e.pointerId === zeiger) zieh(e); };
    const auf = (e: PointerEvent) => {
      if (e.pointerId !== zeiger) return;
      const song = songVon(nr);
      zeiger = null;
      if (werkzeug !== 'radierer' && e.type === 'pointerup') {
        const nahe = letzter.nr === nr && e.timeStamp - letzter.zeit < 1500 ? letzter.takt : undefined;
        const s = verankere(alle[nr].blatt, werkzeug, punkte, nahe);
        letzter = { zeit: e.timeStamp, takt: s.takt, nr };
        setze(song, [...notizen![song].striche, s]);
      }
      entsteht = null;
      if (notizen![song].striche !== davor) sichere(song, davor);
    };
    const paare = [['pointerdown', ab], ['pointermove', weiter], ['pointerup', auf], ['pointercancel', auf]] as const;
    for (const [art, f] of paare) el.addEventListener(art, f);
    return () => { for (const [art, f] of paare) el.removeEventListener(art, f); };
  }

  /** Solange Noten offen sind, soll der Bildschirm nicht ausgehen. Beim Wechsel in eine andere App hebt der Browser das auf. */
  function wachhalten() {
    let sperre: WakeLockSentinel | null = null;
    let fragt = false, zu = false;
    const hole = async () => {
      if (fragt || zu || document.hidden || (sperre && !sperre.released)) return;
      fragt = true;
      try { sperre = await navigator.wakeLock?.request('screen') ?? null; } catch { /* zum Beispiel im Stromsparmodus */ }
      fragt = false;
      if (zu) void sperre?.release();
    };
    void hole();
    document.addEventListener('visibilitychange', hole);
    document.addEventListener('pointerdown', hole);
    return () => {
      zu = true;
      document.removeEventListener('visibilitychange', hole);
      document.removeEventListener('pointerdown', hole);
      void sperre?.release();
    };
  }

  /** Der Punkt unter den Fingern oder dem Mauszeiger bleibt beim Zoomen, wo er ist. */
  function zoome(auf: number, x = flaeche.clientWidth / 2, y = flaeche.getBoundingClientRect().top + flaeche.clientHeight / 2) {
    const neu = Math.min(MAX, Math.max(1, auf));
    if (neu === zoom) return;
    unterwegs = null;
    const naechste = [...flaeche.children[gruppe].querySelectorAll<HTMLElement>('.blatt')]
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
      // Der Stift darf nicht zugleich blättern, und eine aufliegende Hand nicht zoomen. `touchType` gibt es nur auf dem iPad.
      const stift = [...e.changedTouches].some((t) => (t as Touch & { touchType?: string }).touchType === 'stylus') && (e.target as Element).closest('.blatt');
      if (zeiger !== null || (stift && notizen)) { if (e.cancelable) e.preventDefault(); anfang.finger = ''; reihe = []; return; }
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
      if (songliste?.contains(e.target as Node)) return;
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
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key === 'z' && werkzeuge) { e.preventDefault(); return rueckgaengig(); }
    if (e.metaKey || e.ctrlKey || e.altKey || songliste?.contains(e.target as Node)) return;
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
<dialog class={[plan.leiste, { seiteGezoomt }]} style="--leiste-platz: {LEISTE}px; --luecke: {LUECKE}px; --b: {plan.breite * zoom}px" aria-label={songs[song].titel} bind:clientWidth={breite} bind:clientHeight={hoehe}
  {@attach (d) => (d as HTMLDialogElement).showModal()} {@attach gesten} {@attach wachhalten} onclose={onzu} onkeydown={taste}>
  <!-- svelte-ignore a11y_no_static_element_interactions -->
  <div class={["flaeche", { ganz: zoom === 1, schreibt: werkzeuge }]} bind:this={flaeche} {@attach schreiben} onscroll={gescrollt} ondblclick={(e) => (mitFinger || !werkzeuge) && zoome(zoom > 1 ? 1 : 2, e.clientX, e.clientY)}>
    {#each gruppen as gr, g}
      <!-- Vergrössert ist nur da, was offen ist. Sonst schöbe man sich unbemerkt aufs Nachbarblatt und schriebe dort. -->
      <div class="gruppe" hidden={zoom > 1 && g !== gruppe}>
        {#each alle.slice(gr.von, gr.bis) as b, i}
          <div class="blatt" role="img" data-nr={gr.von + i} aria-label="{b.titel}, Seite {b.nr} von {b.von}">
            <!-- Nur was gleich drankommt, wird gezeichnet, sonst wird ein langes Programm träge. -->
            {#if Math.abs(g - gruppe) <= 2}<Blatt blatt={b.blatt} />
              {#if notizen && !versteckt}<Handschrift blatt={b.blatt} striche={notizen[gr.song].striche} neu={entsteht?.nr === gr.von + i ? entsteht : null} />{/if}{/if}
            {#if b.nr === b.von && songs[gr.song + 1]}<p class="naechster">Als Nächstes: {songs[gr.song + 1].titel}</p>{/if}
          </div>
        {/each}
      </div>
    {/each}
  </div>
  <div class="leiste">
    <button aria-label="Schliessen" title="Schliessen" onclick={(e) => e.currentTarget.closest('dialog')!.close()}>{@render zeichen('M6 6l12 12M18 6L6 18')}</button>
    {#if songs.length > 1}<button aria-label="Songs" title="Songs" popovertarget="songliste">{@render zeichen('M9 6h11M9 12h11M9 18h11M4 6h.01M4 12h.01M4 18h.01')}</button>{/if}
    {#if Math.min(breite, hoehe) >= 500 || notizen?.some((n) => n.striche.length)}
      <button aria-label="Notizen" title="Notizen" aria-pressed={werkzeuge} onclick={() => (werkzeuge = !werkzeuge)}>{@render zeichen('M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19zM14.5 6.5l3 3')}</button>
    {/if}
    <span></span>
    {#if werkzeuge}
      {#each Object.entries(FARBEN) as [name, farbe] (name)}
        <button class="farbe" aria-label="Stift {name}" title="Stift {name}" aria-pressed={werkzeug === name} onclick={() => waehle(name as Farbe)}><i style="background: {farbe}"></i></button>
      {/each}
      <button aria-label="Radierer" title="Radierer" aria-pressed={werkzeug === 'radierer'} onclick={() => waehle('radierer')}>{@render zeichen('M8.5 19.5l-4.6-4.6a1.5 1.5 0 0 1 0-2.1l8.9-8.9a1.5 1.5 0 0 1 2.1 0l5.2 5.2a1.5 1.5 0 0 1 0 2.1l-8.3 8.3zM8.4 8.4l7.2 7.2M8.5 19.5H20')}</button>
      <button aria-label="Rückgängig" title="Rückgängig" disabled={!vorher.length} onclick={rueckgaengig}>{@render zeichen('M8 5L4 9l4 4M4 9h10a5.5 5.5 0 0 1 0 11h-3')}</button>
      <button aria-label="Notizen ausblenden" title="Notizen ausblenden" aria-pressed={versteckt} onclick={() => (versteckt = !versteckt)}>{@render zeichen('M3 3l18 18M10 5.2A9.6 9.6 0 0 1 12 5c5 0 8.5 4 9.5 7a12.5 12.5 0 0 1-2.6 4M6.5 6.7A12.7 12.7 0 0 0 2.5 12c1 3 4.5 7 9.5 7a9.7 9.7 0 0 0 4.5-1.1M9.9 9.9a3 3 0 0 0 4.2 4.2')}</button>
    {:else}
      <button aria-label="Grösser" title="Grösser (+)" disabled={zoom >= MAX} onclick={() => zoome(zoom * 1.4)}>{@render zeichen('M12 5v14M5 12h14')}</button>
      <button aria-label="Kleiner" title="Kleiner (-)" disabled={zoom <= 1} onclick={() => zoome(zoom / 1.4)}>{@render zeichen('M5 12h14')}</button>
      <button aria-label="Ganzes Blatt" title="Ganzes Blatt (0)" disabled={zoom === 1} onclick={() => zoome(1)}>{@render zeichen('M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5')}</button>
    {/if}
    {#if gruppen.length > 1}
      <span></span>
      <button aria-label="Zurückblättern" title="Zurückblättern" disabled={gruppe === 0} onclick={() => blaettere(-1)}>{@render zeichen('M15 5l-7 7 7 7')}</button>
      <button aria-label="Weiterblättern" title="Weiterblättern" disabled={gruppe >= gruppen.length - 1} onclick={() => blaettere(1)}>{@render zeichen('M9 5l7 7-7 7')}</button>
    {/if}
  </div>
  {#if hinweis}<p class="hinweis" role="alert">{hinweis}</p>{/if}
  {#if songs.length > 1}
    <ol id="songliste" popover bind:this={songliste}>
      {#each songs as s, i}<li><button aria-current={i === song ? 'true' : undefined} onclick={() => springe(i)}><span>{i + 1}</span>{s.titel}</button></li>{/each}
    </ol>
  {/if}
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
  .gruppe[hidden] { display: none; }
  /* margin statt align-items: center, sonst wäre beim Zoomen der obere Rand nicht erreichbar. */
  .blatt { position: relative; flex: none; width: var(--b); aspect-ratio: 595.28 / 841.89; margin: auto 0; background: #fff; }
  /* Auf der Höhe der Seitenzahl, wächst mit dem Blatt. */
  .naechster { position: absolute; right: 6%; bottom: 2.1%; max-width: 40%; margin: 0; overflow: hidden; color: #4a5a5d; font-size: calc(var(--b) * 0.0165); line-height: 1.3; text-overflow: ellipsis; white-space: nowrap; }
  #songliste { position: fixed; inset: 8px calc(var(--leiste-platz) + 4px) auto auto; width: min(24rem, calc(100vw - var(--leiste-platz) - 20px)); max-height: calc(100dvh - 16px); margin: 0; padding: 0.4rem; overflow-y: auto; overscroll-behavior: contain; border: 0; border-radius: 8px; background: #fff; color: #123f45; box-shadow: 0 8px 30px #0008; list-style: none; }
  .oben #songliste { inset: calc(var(--leiste-platz) + 4px) auto auto 8px; width: min(24rem, calc(100vw - 16px)); max-height: calc(100dvh - var(--leiste-platz) - 12px); }
  #songliste button { display: flex; justify-content: flex-start; gap: 0.7rem; width: 100%; min-height: 44px; padding: 0.4rem 0.7rem; border-color: transparent; background: none; color: inherit; text-align: left; }
  #songliste button:hover { background: #0b2a2e14; }
  #songliste button[aria-current] { background: #d3e4e5; font-weight: 650; }
  #songliste span { flex: none; min-width: 1.4em; text-align: right; font-variant-numeric: tabular-nums; }
  .leiste { flex: none; display: flex; align-items: center; gap: 0.25rem; padding: 6px; }
  .seite .leiste { flex-direction: column; width: var(--leiste-platz); overflow-y: auto; scrollbar-width: none; }
  .oben .leiste { height: var(--leiste-platz); overflow-x: auto; scrollbar-width: none; }
  .leiste button[aria-pressed='true'] { background: #ffffff2e; }
  .farbe i { width: 22px; height: 22px; border: 2px solid #fff; border-radius: 50%; }
  .leiste .farbe[aria-pressed='true'] { border-color: #fff; }
  .flaeche { user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; }
  .schreibt .blatt { cursor: crosshair; }
  .hinweis { position: fixed; left: 50%; bottom: 1rem; translate: -50% 0; margin: 0; padding: 0.7rem 1.1rem; border-radius: 8px; background: #9d2317; color: #fff; }
  .leiste span { flex: 0 1 1rem; }
  .leiste button { flex: none; width: 44px; height: 44px; min-height: 0; padding: 0; border-color: transparent; background: none; color: #fff; }
  .leiste button:hover:not(:disabled) { border-color: #ffffff80; }
</style>
