<script lang="ts">
  import { sichtbar } from './sichtbar.ts';
  import { dateiUrl } from './zustand.svelte.ts';

  let { pfad, name }: { pfad: string; name: string } = $props();
  let leinwand = $state<HTMLCanvasElement | null>(null);
  let stand = $state<'laedt' | 'da' | 'fehler'>('laedt');

  async function lade() {
    try {
      const [pdfjs, worker] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]);
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      const auftrag = pdfjs.getDocument({ url: new URL(dateiUrl(pfad), location.href).href });
      const seite = await (await auftrag.promise).getPage(1);
      const viewport = seite.getViewport({ scale: 700 / seite.getViewport({ scale: 1 }).width });
      if (!leinwand) return void auftrag.destroy(); // Seite inzwischen verlassen
      leinwand.width = viewport.width;
      leinwand.height = viewport.height;
      await seite.render({ canvas: leinwand, viewport }).promise;
      stand = 'da';
      await auftrag.destroy();
    } catch (e) {
      console.error(e);
      stand = 'fehler';
    }
  }
</script>

<a href={dateiUrl(pfad)} target="_blank" rel="noopener" aria-label="{name} öffnen" {@attach sichtbar(lade)}>
  <canvas bind:this={leinwand} hidden={stand === 'fehler'}></canvas>
  {#if stand === 'fehler'}<span>Keine Vorschau möglich. PDF öffnen</span>{/if}
</a>

<style>
  a { display: block; width: min(22rem, 100%); aspect-ratio: 210 / 297; overflow: hidden; border: 1px solid var(--blech-dunkel); background: var(--papier); }
  a:hover { border-color: var(--lack); }
  canvas { display: block; width: 100%; }
  span { display: grid; height: 100%; place-items: center; padding: 1rem; text-align: center; color: var(--grau); }
</style>
