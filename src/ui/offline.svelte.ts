import { LOKAL } from './zustand.svelte.ts';

export const offline = $state({ bereit: false, neueVersion: false });

const version = () => fetch('./version.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.text() : ''), () => '');

/** Lädt die ganze Seite im Hintergrund auf das Gerät und merkt, wenn es eine neue Fassung gibt. */
export function starteOffline() {
  if (LOKAL || !('serviceWorker' in navigator)) return;
  const geladen = version();
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' }).then((reg) => {
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) void reg.update().catch(() => {});
      else if (offline.neueVersion) location.reload();
    });
  }, (e) => console.warn('Offline geht hier nicht', e));
  void navigator.serviceWorker.ready.then(() => (offline.bereit = true));
  navigator.serviceWorker.addEventListener('controllerchange', async () => {
    const [alt, neu] = [await geladen, await version()];
    if (alt && neu && alt !== neu) offline.neueVersion = true;
  });
}
