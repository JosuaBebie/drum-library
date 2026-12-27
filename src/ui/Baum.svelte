<script lang="ts">
  import { SvelteMap } from 'svelte/reactivity';
  import type { Eintrag } from '../lib/pfade.ts';
  import { link } from './zustand.svelte.ts';
  import Baum from './Baum.svelte';

  let { eintraege, aktiv }: { eintraege: Eintrag[]; aktiv: string | null } = $props();
  const ordner = $derived(eintraege.filter((e) => e.art === 'ordner'));
  const hatKinder = (e: Eintrag) => e.kinder!.some((k) => k.art === 'ordner');
  const vonHand = new SvelteMap<string, boolean>();
  const istOffen = (e: Eintrag) => vonHand.get(e.pfad) ?? (aktiv === e.pfad || !!aktiv?.startsWith(`${e.pfad}/`));
</script>

<ul>
  {#each ordner as e (e.pfad)}
    <li>
      <div class={{ aktiv: aktiv === e.pfad }}>
        {#if hatKinder(e)}
          <button onclick={() => vonHand.set(e.pfad, !istOffen(e))} aria-expanded={istOffen(e)} aria-label="{e.name} aufklappen">
            <svg viewBox="0 0 10 10" width="10" class={{ offen: istOffen(e) }}><path d="M3 1l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.8" /></svg>
          </button>
        {/if}
        <a href={link('ordner', e.pfad)} aria-current={aktiv === e.pfad ? 'page' : undefined} class={{ ohne: !hatKinder(e) }}>{e.name}</a>
      </div>
      {#if hatKinder(e) && istOffen(e)}<Baum eintraege={e.kinder!} {aktiv} />{/if}
    </li>
  {/each}
</ul>

<style>
  ul { list-style: none; margin: 0; padding: 0; }
  ul :global(ul) { padding-left: 0.95rem; }
  div { display: flex; align-items: center; border-radius: 6px; }
  div:hover { background: #ffffff14; }
  .aktiv, .aktiv:hover { background: var(--gewaehlt); color: #123f45; font-weight: 650; }
  a { flex: 1; min-width: 0; padding: 0.4rem 0.6rem 0.4rem 0.1rem; text-decoration: none; overflow-wrap: anywhere; }
  .ohne { padding-left: 1.7rem; }
  button { width: 1.6rem; min-height: 2rem; padding: 0; border: 0; background: none; color: inherit; }
  .offen { transform: rotate(90deg); }
</style>
