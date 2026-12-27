<script lang="ts">
  import { GLYPHEN } from '../lib/glyphen.ts';
  import { KOEPFE, LINIE_MAX, schreibeKey, ZEICHEN, type Instrument, type Kopf } from '../lib/modell.ts';
  import { kopfGlyph } from '../lib/notenbild.ts';
  import { aktionVon } from '../lib/tasten.ts';
  import { api, ladeHauptKey, melde, tue, zustand } from './zustand.svelte.ts';

  const LINIEN = Array.from({ length: 2 * LINIE_MAX + 1 }, (_, i) => LINIE_MAX - i);
  const KOPFNAMEN: Record<Kopf, string> = {
    normal: 'Normal', schraeg: 'Schräg durchgestrichen', kreuz: 'Kreuz', kreis: 'Kreis', 'kreuz-kreis': 'Kreuz im Kreis',
    dreieck: 'Dreieck', 'dreieck-leer': 'Dreieck, leer', raute: 'Raute', 'raute-leer': 'Raute, leer',
  };
  const linienName = (l: number) => (l === 0 ? 'mittlere Linie' : `${Math.abs(l)} ${l > 0 ? 'über' : 'unter'} der Mitte, ${l % 2 ? 'Zwischenraum' : 'Linie'}`);

  let instrumente = $state<Instrument[]>([]);
  let gespeichert = $state('');
  let fehler = $state('');
  ladeHauptKey().then((k) => { instrumente = k.instrumente; gespeichert = schreibeKey(k); }, (e: Error) => (fehler = e.message));

  const jetzt = $derived(schreibeKey({ format: 1, instrumente }));
  const geaendert = $derived(!!gespeichert && jetzt !== gespeichert);
  $effect(() => { zustand.ungespeichert = geaendert; });

  function neu() {
    instrumente.push({ id: `neu-${crypto.randomUUID().slice(0, 8)}`, name: 'Neues Instrument', linie: null, kopf: 'normal', zeichen: null, stimme: 'oben' });
    requestAnimationFrame(() => document.querySelector<HTMLInputElement>('tbody tr:last-child input')?.select());
  }
  function schiebe(i: number, um: number) {
    [instrumente[i], instrumente[i + um]] = [instrumente[i + um], instrumente[i]];
  }
  async function speichern() {
    if (!geaendert) return;
    if (instrumente.some((i) => !i.name.trim())) return melde('Jedes Instrument braucht einen Namen', true);
    const inhalt = jetzt;
    if (await tue(() => api.schreibe('key.json', `${inhalt}\n`), 'Haupt-Key gespeichert')) gespeichert = inhalt;
  }
</script>

<svelte:window onkeydown={(e) => { if (aktionVon(e, zustand.tasten) === 'speichern' && (e.metaKey || e.ctrlKey || !(e.target instanceof HTMLInputElement))) { e.preventDefault(); void speichern(); } }} />
<svelte:head><title>Notation Key</title></svelte:head>

{#snippet notenlinien(linie: number | null, inhalt?: Instrument)}
  <svg viewBox="0 -38 24 76" height="30" aria-hidden="true">
    {#each [-20, -10, 0, 10, 20] as y}<line x1="0" x2="24" y1={y} y2={y} stroke="var(--blech-dunkel)" stroke-width="1.6" />{/each}
    {#if linie !== null}
      {#if inhalt}
        <path d={GLYPHEN[kopfGlyph(inhalt.kopf)].pfad} transform="translate(6 {-linie * 5})" fill="currentColor" />
      {:else}
        <line x1="3" x2="21" y1={-linie * 5} y2={-linie * 5} stroke="currentColor" stroke-width="4.5" />
      {/if}
    {/if}
  </svg>
{/snippet}

{#snippet zusatz(z: string)}
  <svg viewBox="-7 -7 14 14" height="17" aria-hidden="true"><circle r="4" fill="none" stroke="currentColor" stroke-width="1.6" />{#if z === 'halboffen'}<path d="M-4.6 6L4.6-6" stroke="currentColor" stroke-width="1.5" />{/if}</svg>
{/snippet}

<div class="oben">
  <h1>Notation Key</h1>
  <button class="haupt" disabled={!geaendert} onclick={speichern}>Speichern</button>
</div>
<p class="text">Gilt für neue Beats. Bestehende Beats behalten ihr Aussehen, bis du im Editor den Haupt-Key übernimmst. Stehen mehrere Instrumente auf derselben Linie, setzt ein Klick das oberste, weitere Klicks wechseln nach unten.</p>

{#if fehler}
  <p>{fehler}</p>
{:else if instrumente.length || gespeichert}
  <div class="rolle">
    <table>
      <thead>
        <tr>
          <th scope="col" class="name">Instrument</th>
          {#each LINIEN as l (l)}<th scope="col" title={linienName(l)}>{@render notenlinien(l)}</th>{/each}
          {#each KOEPFE as k, i (k)}<th scope="col" class={{ neu: i === 0 }} title={KOPFNAMEN[k]}><svg viewBox="-3 -8 18 16" height="20" aria-hidden="true"><path d={GLYPHEN[kopfGlyph(k)].pfad} fill="currentColor" /></svg></th>{/each}
          {#each ZEICHEN as z, i (z)}<th scope="col" class={{ neu: i === 0 }} title={z === 'offen' ? 'Offen' : 'Halb offen'}>{@render zusatz(z)}</th>{/each}
          <th scope="col" class="neu" title="Hals nach oben (Hände)">↑</th>
          <th scope="col" title="Hals nach unten (Füsse)">↓</th>
          <th scope="col" class="neu"><span class="versteckt">Aktionen</span></th>
        </tr>
      </thead>
      <tbody>
        {#each instrumente as ins, i (ins.id)}
          <tr class={{ aus: ins.linie === null }}>
            <th scope="row" class="name"><div>{@render notenlinien(ins.linie, ins)}<input bind:value={ins.name} aria-label="Name" maxlength="60" /></div></th>
            {#each LINIEN as l (l)}
              <td><button class="feld position" aria-pressed={ins.linie === l} aria-label="{ins.name}: {linienName(l)}" onclick={() => (ins.linie = ins.linie === l ? null : l)}></button></td>
            {/each}
            {#each KOEPFE as k, j (k)}
              <td class={{ neu: j === 0 }}><button class="feld kopf" aria-pressed={ins.kopf === k} aria-label="{ins.name}: {KOPFNAMEN[k]}" onclick={() => (ins.kopf = k)}></button></td>
            {/each}
            {#each ZEICHEN as z, j (z)}
              <td class={{ neu: j === 0 }}><button class="feld kopf" aria-pressed={ins.zeichen === z} aria-label="{ins.name}: {z}" onclick={() => (ins.zeichen = ins.zeichen === z ? null : z)}></button></td>
            {/each}
            {#each ['oben', 'unten'] as const as s, j (s)}
              <td class={{ neu: j === 0 }}><button class="feld hals" aria-pressed={ins.stimme === s} aria-label="{ins.name}: Hals nach {s}" onclick={() => (ins.stimme = s)}></button></td>
            {/each}
            <td class="neu tun">
              <button class="leise" disabled={i === 0} onclick={() => schiebe(i, -1)} aria-label="{ins.name} nach oben">↑</button>
              <button class="leise" disabled={i === instrumente.length - 1} onclick={() => schiebe(i, 1)} aria-label="{ins.name} nach unten">↓</button>
              <button class="leise" onclick={() => instrumente.splice(i, 1)} aria-label="{ins.name} entfernen">Entfernen</button>
            </td>
          </tr>
        {/each}
      </tbody>
    </table>
  </div>
  <button class="dazu" onclick={neu}>Instrument hinzufügen</button>
{/if}

<style>
  .oben { display: flex; justify-content: space-between; align-items: center; gap: 1rem; }
  .text { max-width: 72ch; margin: 0.6rem 0 1.3rem; color: var(--grau); }
  .rolle { position: relative; overflow-x: auto; }
  table { border-collapse: separate; border-spacing: 0; }
  th, td { padding: 0; font-weight: 400; text-align: center; }
  thead th { height: 2.6rem; vertical-align: middle; }
  thead .name { text-align: left; font-weight: 700; }
  .name { position: sticky; left: 0; z-index: 1; background: var(--papier); padding-right: 0.6rem; }
  .name div { display: flex; align-items: center; gap: 0.5rem; }
  .name svg { flex: none; }
  .name input { width: 10.5rem; min-height: 1.8rem; padding: 0 0.4rem; border-color: transparent; }
  .name input:hover { border-color: var(--blech-dunkel); }
  .neu { padding-left: 0.9rem; }
  .feld { display: block; width: 1.75rem; height: 1.75rem; min-height: 0; padding: 0; border: 1px solid var(--papier); border-radius: 0; background: var(--blech); }
  .feld:hover:not(:disabled) { background: var(--blech-dunkel); border-color: var(--papier); }
  .position[aria-pressed='true'], .position[aria-pressed='true']:hover { background: var(--position); }
  .kopf[aria-pressed='true'], .kopf[aria-pressed='true']:hover { background: var(--kopf); }
  .hals[aria-pressed='true'], .hals[aria-pressed='true']:hover { background: var(--lack); }
  .aus input { color: var(--grau); }
  .aus .kopf[aria-pressed='true'], .aus .hals[aria-pressed='true'] { opacity: 0.35; }
  .feld:focus-visible { position: relative; z-index: 2; }
  .tun { white-space: nowrap; }
  .dazu { margin-top: 1rem; }
  .versteckt { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
</style>
