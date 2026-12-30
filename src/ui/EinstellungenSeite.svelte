<script lang="ts">
  import { SCHRIFT_IDS, SCHRIFTEN, type SchriftId } from '../lib/schriften.ts';
  import { AKTION_IDS, AKTIONEN, einwand, kuerzelVon, STANDARDTASTEN, type Aktion } from '../lib/tasten.ts';
  import { BEFEHL, LOKAL, setzeSchriften, setzeTasten, taste, zustand } from './zustand.svelte.ts';
  import Notizsicherung from './Notizsicherung.svelte';
  import { leseThema, setzeThema, THEMEN, type Thema } from './thema.ts';

  let thema = $state(leseThema());
  const wahl = $derived(zustand.schriften);
  const TEILE = [['titel', 'Titel'], ['interpret', 'Interpret']] as const;
  const stil = (id: SchriftId, teil: 'titel' | 'interpret', px: number) => {
    const s = SCHRIFTEN[id];
    return `font-family: '${s.familie}'; font-weight: ${s[teil]}; font-size: ${px * s.mass}px`;
  };

  /** Für diese Aktion wird gerade auf eine neue Taste gewartet. */
  let wartet = $state<Aktion | null>(null);
  let grund = $state('');
  function merke(aktion: Aktion, kuerzel: string) {
    grund = einwand(kuerzel, aktion, zustand.tasten);
    if (grund) return;
    setzeTasten({ ...zustand.tasten, [aktion]: kuerzel });
    wartet = null;
  }
  function druck(e: KeyboardEvent) {
    if (!wartet || e.key === 'Tab') return;
    e.preventDefault();
    e.stopPropagation();
    const kuerzel = kuerzelVon(e);
    if (!kuerzel || e.repeat) return;
    // Esc bricht ab, ausser dort, wo es selbst das Kürzel ist.
    if (kuerzel === 'escape' && STANDARDTASTEN[wartet] !== 'escape') { wartet = null; grund = ''; return; }
    merke(wartet, kuerzel);
  }
  const FEST = [
    ['Klick', 'Note setzen, auf einer Note das Instrument wechseln'],
    ['Rechtsklick', 'Akzent wechseln, auf einem Wiederholungszeichen löschen'],
    ['Alt-Klick', 'Note löschen'],
    ['Ziehen', 'Mehrere Noten auswählen'],
    [`${BEFEHL} halten`, 'Vorschau des Kopierten, ein Klick fügt es ein'],
  ];
</script>

<svelte:window onkeydowncapture={druck} />

<svelte:head><title>Einstellungen</title></svelte:head>
<h1>Einstellungen</h1>

<section>
  <h2 id="darstellung">Darstellung</h2>
  <p>Noten und Blätter bleiben immer weiss. Gilt nur für dieses Gerät.</p>
  <div class="themen" role="radiogroup" aria-labelledby="darstellung">
    {#each Object.entries(THEMEN) as [wert, name] (wert)}
      <label><input type="radio" name="thema" value={wert} checked={thema === wert} onchange={() => { thema = wert as Thema; setzeThema(thema); }} />{name}</label>
    {/each}
  </div>
</section>

<Notizsicherung />

{#if LOKAL}
  <section>
    <h2>Schrift für Titel und Interpret</h2>
    <p>Gilt für alle Songs, auf den Blättern und im PDF.</p>
    <div class="probe weiss" aria-hidden="true">
      <div style={stil(wahl.titel, 'titel', 36)}>Superstition</div>
      <div style={stil(wahl.interpret, 'interpret', 19)}>Stevie Wonder</div>
    </div>
    <table>
      <thead><tr><th scope="col">Schrift</th>{#each TEILE as [teil, name] (teil)}<th scope="col">{name}</th>{/each}</tr></thead>
      <tbody>
        {#each SCHRIFT_IDS as id (id)}
          <tr>
            <th scope="row" style={stil(id, 'titel', 21)}>{SCHRIFTEN[id].name}</th>
            {#each TEILE as [teil, name] (teil)}
              <td><label><input type="radio" name={teil} checked={wahl[teil] === id} aria-label="{SCHRIFTEN[id].name} für {name}" onchange={() => setzeSchriften({ ...wahl, [teil]: id })} /></label></td>
            {/each}
          </tr>
        {/each}
      </tbody>
    </table>
  </section>

  <section>
    <h2>Tastenkürzel im Editor</h2>
    <p>Klick auf ein Kürzel und drück dann die neue Taste. Gilt nur für dieses Gerät.</p>
    <table class="tasten">
      <tbody>
        {#each AKTION_IDS as a (a)}
          <tr>
            <th scope="row">{AKTIONEN[a].name}{#if AKTIONEN[a].wo}<small>{AKTIONEN[a].wo}</small>{/if}{#if wartet === a && grund}<small class="grund" role="alert">{grund}</small>{/if}</th>
            <td class="zurueck">{#if zustand.tasten[a] !== STANDARDTASTEN[a]}<button class="leise" onclick={() => { wartet = a; merke(a, STANDARDTASTEN[a]); }}>Zurücksetzen</button>{/if}</td>
            <td><button class={{ kuerzel: true, wartet: wartet === a }} aria-label="{AKTIONEN[a].name}: {taste(a)}, ändern"
              onclick={(e) => { e.currentTarget.focus(); wartet = wartet === a ? null : a; grund = ''; }} onblur={() => { if (wartet === a) { wartet = null; grund = ''; } }}>{wartet === a ? 'Taste drücken' : taste(a)}</button></td>
          </tr>
        {/each}
      </tbody>
    </table>
    <h3>Mit der Maus, nicht änderbar</h3>
    <table class="tasten">
      <tbody>{#each FEST as [was, wozu] (was)}<tr><th scope="row">{wozu}</th><td class="maus">{was}</td></tr>{/each}</tbody>
    </table>
  </section>
{/if}

<style>
  section { max-width: 40rem; margin-top: 2.2rem; }
  p { margin: 0.2rem 0 0.9rem; color: var(--grau); }
  input { width: 1.15rem; height: 1.15rem; min-height: 0; margin: 0; accent-color: var(--akzent); }
  .themen { display: flex; flex-wrap: wrap; gap: 0.4rem 1.6rem; }
  .themen label { display: flex; align-items: center; gap: 0.5rem; min-height: 2.35rem; cursor: pointer; }
  .probe { padding: 1.6rem 1rem 1.4rem; border: 1px solid var(--blech-dunkel); border-radius: 3px; text-align: center; line-height: 1.25; overflow-wrap: anywhere; }
  table { width: 100%; margin-top: 1rem; border-collapse: collapse; }
  th { text-align: left; font-weight: 400; }
  thead th { padding-bottom: 0.3rem; color: var(--grau); font-size: 0.93rem; }
  thead th + th, td { width: 5.5rem; text-align: center; }
  tbody tr { border-top: 1px solid var(--blech); }
  tbody th { height: 2.9rem; line-height: 1.1; }
  td { padding: 0; }
  td label { display: grid; place-items: center; height: 2.9rem; cursor: pointer; }
  h3 { margin-top: 1.6rem; font-size: 1rem; }
  .tasten tbody th { height: 2.9rem; padding: 0.35rem 0; line-height: 1.3; }
  .tasten td { width: 1%; padding-left: 0.8rem; text-align: right; white-space: nowrap; }
  small { display: block; color: var(--grau); font-size: 0.88rem; }
  .grund { color: var(--fehler); }
  .kuerzel { min-width: 4.4rem; font-weight: 600; }
  .wartet { border-color: var(--position); font-weight: 400; }
  .maus { color: var(--grau); }
</style>
