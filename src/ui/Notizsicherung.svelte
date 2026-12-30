<script lang="ts">
  import { alleNotizen, sicherung, spieleEin } from './notizspeicher.ts';
  import { melde } from './zustand.svelte.ts';

  let anzahl = $state<number | null>(null);
  const zaehle = () => alleNotizen().then((a) => (anzahl = a.size), () => (anzahl = 0));
  void zaehle();
  const songs = (n: number) => `${n} ${n === 1 ? 'Song' : 'Songs'}`;

  async function sichere() {
    try {
      const name = `Drum Notebook Notizen ${new Date().toLocaleDateString('sv')}.json`;
      const datei = new File([await sicherung()], name, { type: 'application/json' });
      // Auf dem iPad führt das Teilen-Menü direkt zu «In Dateien sichern» oder AirDrop.
      if ('ontouchstart' in window && navigator.canShare?.({ files: [datei] })) return await navigator.share({ files: [datei] });
      const adresse = URL.createObjectURL(datei);
      Object.assign(document.createElement('a'), { href: adresse, download: name }).click();
      setTimeout(() => URL.revokeObjectURL(adresse), 60_000);
      melde('Notizen gesichert');
    } catch (e) { if ((e as Error).name !== 'AbortError') melde(`Das Sichern ging nicht: ${(e as Error).message}`, true); }
  }
  async function lade(e: Event & { currentTarget: HTMLInputElement }) {
    const feld = e.currentTarget, datei = feld.files?.[0];
    if (!datei) return;
    try { melde(`Notizen zu ${songs(await spieleEin(await datei.text()))} geladen`); }
    catch (f) { melde((f as Error).message, true); }
    feld.value = '';
    void zaehle();
  }
</script>

<section>
  <h2>Notizen mit dem Stift</h2>
  <p>Sie liegen nur auf diesem Gerät{#if anzahl}, im Moment zu {songs(anzahl)}{/if}. Wer die Browserdaten löscht, löscht auch sie. Geladene Notizen kommen zu den vorhandenen dazu.</p>
  <div>
    <button disabled={!anzahl} onclick={sichere}>Als Datei sichern</button>
    <label class="knopf">Aus Datei laden<input type="file" accept="application/json,.json" onchange={lade} /></label>
  </div>
</section>

<style>
  section { max-width: 40rem; margin-top: 2.2rem; }
  p { margin: 0.2rem 0 0.9rem; color: var(--grau); }
  div { display: flex; flex-wrap: wrap; gap: 0.6rem; }
  input { position: absolute; width: 1px; height: 1px; min-height: 0; opacity: 0; }
  label:focus-within { outline: 3px solid var(--position); outline-offset: 2px; }
</style>
