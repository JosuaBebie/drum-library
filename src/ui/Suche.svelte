<script lang="ts">
  import type { Snippet } from 'svelte';
  import { elternpfad, type Eintrag } from '../lib/pfade.ts';
  import { suche } from '../lib/suche.ts';
  import { ladeBeat, link, zustand } from './zustand.svelte.ts';

  /** Solange nichts gesucht wird, steht an der Stelle der Treffer der Kapitelbaum. */
  let { children }: { children: Snippet } = $props();
  let text = $state('');
  let angaben = $state.raw<Record<string, string[]>>({});
  const funde = $derived(suche(zustand.baum, text, angaben));

  /** Interpret und Drummer stehen in den Stücken selbst. Gelesen werden sie erst, wenn jemand sucht. */
  const sucht = $derived(!!text.trim());
  $effect(() => { if (sucht) void ladeAngaben(zustand.baum); });
  async function ladeAngaben(baum: Eintrag[]) {
    const alle = (liste: Eintrag[]): Eintrag[] => liste.flatMap((e) => (e.kinder ? alle(e.kinder) : e.art === 'beat' && !e.gesperrt ? [e] : []));
    const paare = await Promise.all(alle(baum).map(async (e) => {
      try {
        const { song } = await ladeBeat(e.pfad);
        return song ? [[e.pfad, [song.interpret, song.drummer].filter(Boolean)] as const] : [];
      } catch { return []; }
    }));
    angaben = Object.fromEntries(paare.flat());
  }
  function gehe(e: Eintrag) {
    text = '';
    if (e.art === 'ordner') return;
    zustand.gesucht = { pfad: e.pfad };
  }
</script>

<search>
  <input type="search" placeholder="Suchen" aria-label="Songs, Beats und Kapitel suchen" autocomplete="off" spellcheck="false" bind:value={text}
    onkeydown={(e) => {
      if (e.key === 'Escape') text = '';
      else if (e.key === 'Enter') (e.currentTarget.closest('search')!.querySelector('li a') as HTMLElement | null)?.click();
    }} />
  {#if text.trim()}
    <ul aria-label="Treffer">
      {#each funde as f (f.eintrag.pfad)}
        <li><a href={link('ordner', f.eintrag.art === 'ordner' ? f.eintrag.pfad : elternpfad(f.eintrag.pfad))} onclick={() => gehe(f.eintrag)}>
          <span>{f.eintrag.name}</span>
          <small>{[f.zusatz, f.kapitel || (f.eintrag.art === 'ordner' ? 'Kapitel' : '')].filter(Boolean).join(', ')}</small>
        </a></li>
      {/each}
    </ul>
    <p role="status">{funde.length ? '' : 'Nichts gefunden'}</p>
  {/if}
</search>
{#if !text.trim()}{@render children()}{/if}

<style>
  search { display: block; margin-bottom: 0.9rem; }
  /* Unter 16 Pixeln vergrössert das iPad beim Tippen die ganze Seite. */
  input { width: 100%; min-height: 2.5rem; padding: 0.3rem 0.7rem; border: 1px solid #ffffff50; border-radius: 6px; background: #ffffff14; color: #fff; font-size: max(16px, 1rem); }
  input::placeholder { color: #c9dcdc; opacity: 1; }
  ul { margin: 0.6rem 0 0; padding: 0; list-style: none; }
  a { display: block; padding: 0.45rem 0.6rem; border-radius: 6px; text-decoration: none; overflow-wrap: anywhere; }
  a:hover { background: #ffffff14; }
  span { display: block; font-weight: 600; }
  small { color: #c9dcdc; font-size: 0.88rem; }
  p { margin: 0.6rem; }
  p:empty { display: none; }
</style>
