<script lang="ts">
  import type { Beat } from '../lib/modell.ts';
  import Notenbild from './Notenbild.svelte';

  let { beat, neu, markiert, onfertig }: { beat: Beat; neu: Beat; markiert: Set<string>; onfertig: (ja: boolean) => void } = $props();
</script>

<dialog {@attach (d) => (d as HTMLDialogElement).showModal()} oncancel={(e) => { e.preventDefault(); onfertig(false); }} aria-labelledby="vergleichtitel">
  <h2 id="vergleichtitel">Haupt-Key übernehmen</h2>
  <p>{markiert.size ? 'Die orangen Noten sehen danach anders aus.' : 'Am Notenbild ändert sich nichts, nur der gespeicherte Key wird aktualisiert.'}</p>
  <h3>Jetzt</h3>
  <Notenbild {beat} {markiert} />
  {#if markiert.size}
    <h3>Danach</h3>
    <Notenbild beat={neu} {markiert} />
  {/if}
  <div>
    <button onclick={() => onfertig(false)}>Abbrechen</button>
    <button class="haupt" onclick={() => onfertig(true)}>Haupt-Key übernehmen</button>
  </div>
</dialog>

<style>
  dialog { width: min(78rem, calc(100vw - 2rem)); max-height: calc(100vh - 2rem); padding: 1.6rem; border: 0; border-radius: 10px; }
  dialog::backdrop { background: #0b2a2e80; }
  h3 { margin-top: 1rem; font-size: 1rem; }
  div { display: flex; justify-content: flex-end; gap: 0.5rem; margin-top: 1rem; }
</style>
