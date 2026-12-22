<script lang="ts">
  import type { Beat } from '../lib/modell.ts';
  import Notenbild from './Notenbild.svelte';
  import { sichtbar } from './sichtbar.ts';
  import { ladeBeat } from './zustand.svelte.ts';

  let { pfad }: { pfad: string } = $props();
  let beat = $state.raw<Beat | null>(null);
  let fehler = $state('');
  const lade = () => ladeBeat(pfad).then((b) => (beat = b), (e: Error) => (fehler = e.message));
</script>

{#if beat}
  <Notenbild {beat} />
  {#if beat.notiz}<p class="notiz">{beat.notiz}</p>{/if}
{:else if fehler}
  <p class="fehler">Dieser Beat lässt sich nicht lesen. {fehler}</p>
{:else}
  <div class="platz" {@attach sichtbar(lade)}></div>
{/if}

<style>
  .platz { height: 7rem; }
  .notiz { max-width: 70ch; color: var(--grau); }
  .fehler { color: #9d2317; }
</style>
