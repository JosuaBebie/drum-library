<script lang="ts">
  import { offline } from './offline.svelte.ts';
  import { entsperreNoten, link, sperreNoten, zustand } from './zustand.svelte.ts';

  let passwort = $state('');
  let laeuft = $state(false);
  let fehler = $state('');
  async function los(e: SubmitEvent) {
    e.preventDefault();
    laeuft = true;
    fehler = '';
    try {
      await entsperreNoten(passwort);
      passwort = '';
    } catch (f) { fehler = f instanceof TypeError ? 'Keine Verbindung. Zum ersten Entsperren braucht es Internet.' : (f as Error).message; }
    laeuft = false;
  }
</script>

<svelte:head><title>Meine Noten</title></svelte:head>

{#if zustand.entsperrt}
  <h1>Meine Noten</h1>
  <p>Auf diesem Gerät sind alle Songs, Beats und Fills mit Noten sichtbar. <a href={link('ordner', '')}>Zu den Kapiteln</a></p>
  <p role="status">{offline.bereit ? 'Alles ist geladen und geht auch ohne Internet.' : 'Wird für unterwegs geladen, lass die Seite noch kurz offen.'}</p>
  <button onclick={sperreNoten}>Auf diesem Gerät sperren</button>
{:else}
  <h1>Noten entsperren</h1>
  <p>Fremde Songs sind hier wegen des Urheberrechts nur als Platzhalter zu sehen. Mit deinem Passwort erscheinen sie auf diesem Gerät mit Noten.</p>
  <form onsubmit={los}>
    <input type="text" name="username" value="Drum Notebook" autocomplete="username" hidden />
    <label for="passwort">Passwort</label>
    <div>
      <input id="passwort" type="password" autocomplete="current-password" required bind:value={passwort} aria-describedby={fehler ? 'grund' : undefined} />
      <button class="haupt" disabled={laeuft}>{laeuft ? 'Wird geöffnet' : 'Entsperren'}</button>
    </div>
    {#if fehler}<p id="grund" class="fehler" role="alert">{fehler}</p>{/if}
  </form>
{/if}

<style>
  p { max-width: 38rem; margin: 0.6rem 0 1.2rem; }
  label { display: block; margin-bottom: 0.3rem; font-weight: 600; }
  form div { display: flex; flex-wrap: wrap; gap: 0.6rem; max-width: 32rem; }
  form div input { flex: 1; min-width: 14rem; }
  .fehler { margin-top: 0.7rem; color: var(--fehler); }
</style>
