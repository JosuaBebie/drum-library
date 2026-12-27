<script lang="ts">
  import { keyaenderungen, uebernehmeKey, type Keyaenderung } from '../lib/keyabgleich.ts';
  import type { Beat, Key } from '../lib/modell.ts';
  import Notenbild from './Notenbild.svelte';
  import Taktliste from './Taktliste.svelte';

  let { beat, haupt, onfertig }: { beat: Beat; haupt: Key; onfertig: (ja: boolean) => void } = $props();

  const neu = $derived(uebernehmeKey(beat, haupt));
  const alle = $derived(keyaenderungen(beat, haupt));
  const sichtbar = $derived(alle.filter((a) => a.sichtbar));
  const rest = $derived(alle.filter((a) => !a.sichtbar));
  const markiert = $derived(new Set(sichtbar.map((a) => a.id)));

  const WAS = { linie: 'andere Linie', kopf: 'anderer Notenkopf', zeichen: 'anderes Zeichen darüber', name: 'anderer Name', neu: 'neu im Key', weg: 'nicht mehr im Key' };
  const was = (a: Keyaenderung) => a.was.map((w) => WAS[w]).join(', ');

  let danach = $state<HTMLDivElement>();
  function springe(takt: number) {
    const zeilen = [...danach!.querySelectorAll<SVGSVGElement>('svg.zeile')];
    zeilen.findLast((z) => Number(z.dataset.takt) <= takt)?.scrollIntoView({ block: 'center' });
  }
</script>

<dialog {@attach (d) => (d as HTMLDialogElement).showModal()} oncancel={(e) => { e.preventDefault(); onfertig(false); }} aria-labelledby="vergleichtitel">
  <h2 id="vergleichtitel">Haupt-Key übernehmen</h2>
  {#if sichtbar.length}
    <p>Die roten Noten sehen danach anders aus.</p>
    <ul>
      {#each sichtbar as a (a.id)}
        <li><b>{a.name}</b> {was(a)}, {a.noten === 1 ? '1 Note' : `${a.noten} Noten`} in <Taktliste {beat} takte={a.takte} onspringe={springe} /></li>
      {/each}
    </ul>
  {:else}
    <p>An den Noten ändert sich nichts, darum ist auch nichts rot. Nur der gespeicherte Key wird aktualisiert.</p>
  {/if}
  {#if rest.length}
    <p class="rest">Ohne Wirkung auf diese Noten: {rest.map((a) => `${a.name} (${was(a)})`).join(', ')}</p>
  {/if}
  <h3>Jetzt</h3>
  <Notenbild {beat} {markiert} taktzahlen />
  {#if sichtbar.length}
    <h3>Danach</h3>
    <div bind:this={danach}><Notenbild beat={neu} {markiert} taktzahlen /></div>
  {/if}
  <div class="knoepfe">
    <button onclick={() => onfertig(false)}>Abbrechen</button>
    <button class="haupt" onclick={() => onfertig(true)}>Haupt-Key übernehmen</button>
  </div>
</dialog>

<style>
  dialog { width: min(78rem, calc(100vw - 2rem)); max-height: calc(100vh - 2rem); padding: 1.6rem; border: 0; border-radius: 10px; }
  dialog::backdrop { background: #0b2a2e80; }
  h2 { margin-bottom: 0.4rem; }
  h3 { margin-top: 1rem; font-size: 1rem; }
  ul { display: grid; gap: 0.4rem; margin: 0.5rem 0; padding: 0; list-style: none; }
  .rest { color: var(--grau); font-size: 0.93rem; }
  .knoepfe { position: sticky; bottom: -1.6rem; display: flex; justify-content: flex-end; gap: 0.5rem; margin: 1rem -1.6rem -1.6rem; padding: 0.8rem 1.6rem; background: var(--papier); }
</style>
