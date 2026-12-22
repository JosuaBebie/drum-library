<script lang="ts">
  import type { Eintrag } from '../lib/pfade.ts';
  import { zustand } from './zustand.svelte.ts';

  const frage = $derived(zustand.frage);
  let wert = $state('');
  $effect(() => { if (frage && frage.art !== 'ja') wert = frage.wert; });

  const ordner = $derived.by(() => {
    if (frage?.art !== 'ordner') return [];
    const { ohne } = frage;
    const sammle = (liste: Eintrag[], tiefe: number): { pfad: string; text: string }[] => liste.flatMap((e) =>
      e.kinder && e.pfad !== ohne ? [{ pfad: e.pfad, text: '\u2003'.repeat(tiefe) + e.name }, ...sammle(e.kinder, tiefe + 1)] : []);
    return [{ pfad: '', text: 'Oberste Ebene' }, ...sammle(zustand.baum, 1)];
  });

  const zeige = (d: HTMLDialogElement) => { d.showModal(); d.querySelector('input')?.select(); };
  function ab(e: SubmitEvent) {
    e.preventDefault();
    if (!frage) return;
    if (frage.art === 'name') { if (wert.trim()) frage.fertig(wert.trim()); }
    else frage.fertig(frage.art === 'ja' ? 'ja' : wert);
  }
</script>

{#if frage}
  <dialog {@attach zeige} oncancel={(e) => { e.preventDefault(); frage.fertig(null); }} aria-labelledby="fragetitel">
    <form onsubmit={ab}>
      <h2 id="fragetitel">{frage.titel}</h2>
      {#if frage.art === 'name'}
        <input bind:value={wert} aria-labelledby="fragetitel" maxlength="100" required />
      {:else if frage.art === 'ordner'}
        <select bind:value={wert} aria-labelledby="fragetitel">
          {#each ordner as o (o.pfad)}<option value={o.pfad}>{o.text}</option>{/each}
        </select>
      {:else}
        <p>{frage.text}</p>
      {/if}
      <div>
        <button type="button" onclick={() => frage.fertig(null)}>Abbrechen</button>
        <button class="haupt">{frage.knopf}</button>
      </div>
    </form>
  </dialog>
{/if}

<style>
  dialog { width: min(28rem, calc(100vw - 2rem)); padding: 1.4rem; border: 0; border-radius: 10px; box-shadow: 0 18px 60px #0b2a2e55; }
  dialog::backdrop { background: #0b2a2e80; }
  form { display: grid; gap: 1rem; }
  div { display: flex; justify-content: flex-end; gap: 0.5rem; }
</style>
