<script lang="ts">
  import { SCHRIFT_IDS, SCHRIFTEN, type SchriftId } from '../lib/schriften.ts';
  import { LOKAL, setzeSchriften, zustand } from './zustand.svelte.ts';
  import { leseThema, setzeThema, THEMEN, type Thema } from './thema.ts';

  let thema = $state(leseThema());
  const wahl = $derived(zustand.schriften);
  const TEILE = [['titel', 'Titel'], ['interpret', 'Interpret']] as const;
  const stil = (id: SchriftId, teil: 'titel' | 'interpret', px: number) => {
    const s = SCHRIFTEN[id];
    return `font-family: '${s.familie}'; font-weight: ${s[teil]}; font-size: ${px * s.mass}px`;
  };
</script>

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
</style>
