import { neuerBeat, schreibeBeat, type Song } from '../lib/modell.ts';
import { liesDatei } from './pdfimport.ts';
import { BEAT, elternpfad, saubererName, verbinde, type Eintrag } from '../lib/pfade.ts';
import { api, dateiUrl, frage, ladeBaum, ladeBeat, ladeHauptKey, link, melde, merkePruefen, pruefListe, tue, zustand } from './zustand.svelte.ts';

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

const zahl = (n: number, eins: string, viele: string) => `${n} ${n === 1 ? eins : viele}`;

/** Liest Noten aus PDFs, Scans oder Fotos und legt sie als Songs an. Die Dateien selbst werden nicht gespeichert. */
export async function importiere(ordner: string, dateien: { name: string; inhalt: () => Promise<Blob> }[]) {
  let letzter = '';
  for (const d of dateien) {
    const name = d.name.replace(/\.[^.]+$/, '');
    try {
      melde(`Lese «${name}» …`, false, true);
      const key = await ladeHauptKey();
      const e = await liesDatei(await d.inhalt(), key, (text) => melde(`«${name}»: ${text}`, false, true));
      if (!e) { melde(`In «${name}» sind keine Schlagzeugnoten zu erkennen. Bei einem Scan oder Foto hilft es, wenn die Seite gerade, scharf und ganz im Bild ist.`, true); continue; }
      zustand.meldung = null;
      const text = e.eigenes ? 'Dieses PDF kommt aus dem Drum Notebook. Alle Noten sind genau übernommen.' : [
        `Erkannt: ${zahl(e.beat.takte, 'Takt', 'Takte')} mit ${zahl(e.beat.noten.length, 'Note', 'Noten')}.`,
        e.ausBild ? 'Die Noten stammen aus einem Bild. Vergleich sie darum mit dem Original.' : '',
        e.unsicher.length ? `${zahl(e.unsicher.length, 'Takt geht', 'Takte gehen')} im Rhythmus nicht sicher auf. Der Editor zeigt dir, welche.` : '',
        e.neu.length ? `Nicht in deinem Key: ${e.neu.join(', ')}.` : '',
      ].filter(Boolean).join(' ');
      let titel = e.titel || name;
      let song: Song | { interpret: string; tempo: number | null; drummer: string; transcriber: string } = { interpret: e.interpret, tempo: e.tempo, drummer: e.drummer, transcriber: e.transcriber };
      // Gibt es den Titel schon, soll das Erkannte nicht verloren gehen: nochmals fragen.
      for (;;) {
        const antwort = await frage({ art: 'song', titel: 'Noten übernehmen', wert: titel, song, text, knopf: 'Song anlegen' });
        if (!antwort) break;
        ({ titel, song } = JSON.parse(antwort) as { titel: string; song: Song });
        const pfad = verbinde(ordner, alsDatei(titel, BEAT));
        try {
          await api.schreibe(pfad, schreibeBeat({ ...e.beat, titel, song: song as Song }), true);
        } catch (f) { melde((f as Error).message, true); continue; }
        zustand.meldung = null;
        merkePruefen(pfad, e.unsicher);
        letzter = pfad;
        break;
      }
    } catch (f) {
      console.error(f);
      const grund = (f as Error).name === 'PasswordException' ? 'Das PDF ist mit einem Passwort geschützt' : (f as Error).name === 'InvalidPDFException' ? 'Die Datei ist kein lesbares PDF' : (f as Error).message;
      melde(`«${name}» lässt sich nicht einlesen: ${grund}`, true);
    }
  }
  await ladeBaum();
  if (letzter) location.hash = link('beat', letzter);
}
export const importiereDateien = (ordner: string, dateien: File[]) => importiere(ordner, dateien.map((d) => ({ name: d.name, inhalt: async () => d })));
export const importierePdf = (e: Eintrag) => importiere(elternpfad(e.pfad), [{ name: e.datei, inhalt: async () => (await fetch(dateiUrl(e.pfad))).blob() }]);

/** Datei und Titel eines Beats heissen immer gleich. Gibt den neuen Pfad zurück. */
export async function benenneBeatUm(pfad: string, titel: string): Promise<string> {
  const neu = verbinde(elternpfad(pfad), alsDatei(titel, BEAT));
  await api.verschiebe(pfad, neu);
  merkePruefen(neu, pruefListe(pfad));
  merkePruefen(pfad, []);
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
