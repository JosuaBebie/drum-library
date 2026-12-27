<script lang="ts">
  import { taktbereiche } from '../lib/ablauf.ts';
  import type { Beat } from '../lib/modell.ts';

  let { beat, takte, onspringe }: { beat: Beat; takte: number[]; onspringe: (takt: number) => void } = $props();
  const HOECHSTENS = 10;
  const alle = $derived(taktbereiche(beat, takte));
  let offen = $state(false);
  const gezeigt = $derived(offen ? alle : alle.slice(0, HOECHSTENS));
</script>

<span class="takte">
  Takt
  {#each gezeigt as b (b.takt)}<button onclick={() => onspringe(b.takt)} title="Zu Takt {b.text} springen">{b.text}</button>{/each}
  {#if alle.length > gezeigt.length}<button class="leise" onclick={() => (offen = true)}>{alle.length - gezeigt.length} weitere</button>{/if}
</span>

<style>
  .takte { display: inline-flex; flex-wrap: wrap; align-items: center; gap: 0.3rem; }
  button:not(.leise) { min-height: 1.8rem; padding: 0.05rem 0.5rem; font-variant-numeric: tabular-nums; }
</style>
