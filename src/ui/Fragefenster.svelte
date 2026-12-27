<script lang="ts">
  import { TEMPO, type Song } from '../lib/modell.ts';
  import type { Eintrag } from '../lib/pfade.ts';
  import { zustand } from './zustand.svelte.ts';

  const frage = $derived(zustand.frage);
  let wert = $state('');
  let song = $state<Omit<Song, 'tempo'> & { tempo: number | null }>({ interpret: '', tempo: null, drummer: '', transcriber: '' });
  $effect(() => {
    if (frage && frage.art !== 'ja') wert = frage.wert;
    if (frage?.art === 'song') song = frage.song ? { ...frage.song } : { interpret: '', tempo: null, drummer: '', transcriber: '' };
  });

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
    if (frage.art === 'song') {
      const angaben = { ...song, interpret: song.interpret.trim(), drummer: song.drummer.trim(), transcriber: song.transcriber.trim() };
      if (wert.trim() && angaben.interpret) frage.fertig(JSON.stringify({ titel: wert.trim(), song: angaben }));
    } else if (frage.art === 'name') { if (wert.trim()) frage.fertig(wert.trim()); }
    else frage.fertig(frage.art === 'ja' ? 'ja' : wert);
  }
</script>

{#if frage}
  <dialog {@attach zeige} oncancel={(e) => { e.preventDefault(); frage.fertig(null); }} aria-labelledby="fragetitel">
    <form onsubmit={ab}>
      <h2 id="fragetitel">{frage.titel}</h2>
      {#if frage.art === 'name'}
        <input bind:value={wert} aria-labelledby="fragetitel" maxlength="100" required />
      {:else if frage.art === 'song'}
        {#if frage.text}<p>{frage.text}</p>{/if}
        <label><span>Titel <b>*</b></span> <input bind:value={wert} maxlength="100" required /></label>
        <label><span>Interpret <b>*</b></span> <input bind:value={song.interpret} maxlength="100" required /></label>
        <label><span>Tempo in Vierteln pro Minute <b>*</b></span> <input type="number" min={TEMPO.min} max={TEMPO.max} step="1" bind:value={song.tempo} required /></label>
        <label>Drummer <input bind:value={song.drummer} maxlength="100" /></label>
        <label>Transcriber <input bind:value={song.transcriber} maxlength="100" /></label>
        <p class="pflicht"><b>*</b> Pflichtfeld</p>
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
  label { display: grid; gap: 0.2rem; }
  b { color: var(--kopf); }
  .pflicht { color: var(--grau); font-size: 0.88rem; }
  div { display: flex; justify-content: flex-end; gap: 0.5rem; }
</style>
