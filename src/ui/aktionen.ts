import { neuerBeat, schreibeBeat, type Song } from '../lib/modell.ts';
import { BEAT, elternpfad, saubererName, verbinde, type Eintrag } from '../lib/pfade.ts';
import { api, frage, ladeBeat, ladeHauptKey, link, tue } from './zustand.svelte.ts';

const alsDatei = (name: string, endung: string) => {
  const sauber = saubererName(name);
  if (!sauber) throw new Error('Dieser Name enthält kein brauchbares Zeichen');
  return sauber + endung;
};

export async function beatAnlegen(ordner: string) {
  const name = await frage({ art: 'name', titel: 'Name des neuen Beats', wert: '', knopf: 'Beat anlegen' });
  if (!name) return;
  let pfad = '';
  const ok = await tue(async () => {
    pfad = verbinde(ordner, alsDatei(name, BEAT));
    await api.schreibe(pfad, schreibeBeat(neuerBeat(name, await ladeHauptKey())), true);
  });
  if (ok) location.hash = link('beat', pfad);
}

export async function songAnlegen(ordner: string) {
  const antwort = await frage({ art: 'song', titel: 'Neuer Song', wert: '', knopf: 'Song anlegen' });
  if (!antwort) return;
  const { titel, song } = JSON.parse(antwort) as { titel: string; song: Song };
  let pfad = '';
  const ok = await tue(async () => {
    pfad = verbinde(ordner, alsDatei(titel, BEAT));
    await api.schreibe(pfad, schreibeBeat({ ...neuerBeat(titel, await ladeHauptKey()), song }), true);
  });
  if (ok) location.hash = link('beat', pfad);
}

export async function ordnerAnlegen(ordner: string) {
  const name = await frage({ art: 'name', titel: 'Name des neuen Kapitels', wert: '', knopf: 'Kapitel anlegen' });
  if (name) await tue(async () => api.ordner(verbinde(ordner, alsDatei(name, ''))), `«${name}» angelegt`);
}

export async function pdfsHinzufuegen(ordner: string, dateien: File[]) {
  await tue(async () => {
    for (const d of dateien) {
      if (!/\.pdf$/i.test(d.name)) throw new Error(`«${d.name}» ist keine PDF-Datei`);
      await api.pdf(verbinde(ordner, alsDatei(d.name.replace(/\.pdf$/i, ''), '.pdf')), d);
    }
  }, dateien.length === 1 ? 'PDF hinzugefügt' : `${dateien.length} PDFs hinzugefügt`);
}

/** Datei und Titel eines Beats heissen immer gleich. Gibt den neuen Pfad zurück. */
export async function benenneBeatUm(pfad: string, titel: string): Promise<string> {
  const neu = verbinde(elternpfad(pfad), alsDatei(titel, BEAT));
  await api.verschiebe(pfad, neu);
  return neu;
}

export async function umbenennen(e: Eintrag): Promise<string | null> {
  const name = await frage({ art: 'name', titel: `«${e.name}» umbenennen`, wert: e.name, knopf: 'Umbenennen' });
  if (!name || name === e.name) return null;
  let neu = '';
  const ok = await tue(async () => {
    if (e.art === 'beat') {
      const beat = await ladeBeat(e.pfad);
      neu = await benenneBeatUm(e.pfad, name);
      await api.schreibe(neu, schreibeBeat({ ...beat, titel: name }));
    } else {
      neu = verbinde(elternpfad(e.pfad), alsDatei(name, e.art === 'pdf' ? '.pdf' : ''));
      await api.verschiebe(e.pfad, neu);
    }
  }, 'Umbenannt');
  return ok ? neu : null;
}

export async function verschieben(e: Eintrag): Promise<string | null> {
  const ziel = await frage({ art: 'ordner', titel: `«${e.name}» verschieben nach`, wert: elternpfad(e.pfad), ohne: e.pfad, knopf: 'Verschieben' });
  if (ziel === null || ziel === elternpfad(e.pfad)) return null;
  const neu = verbinde(ziel, e.datei);
  return (await tue(() => api.verschiebe(e.pfad, neu), 'Verschoben')) ? neu : null;
}

export async function loeschen(e: Eintrag): Promise<boolean> {
  const text = `${e.art === 'ordner' ? 'Das Kapitel kommt mit allem darin' : 'Die Datei kommt'} in den Ordner library/.papierkorb. Von dort lässt sie sich im Finder zurückholen.`
    .replace('lässt sie sich', e.art === 'ordner' ? 'lässt es sich' : 'lässt sie sich');
  if (!(await frage({ art: 'ja', titel: `«${e.name}» löschen?`, text, knopf: 'Löschen' }))) return false;
  return tue(() => api.wegwerfen(e.pfad), 'In den Papierkorb gelegt');
}
