import { cp, mkdir, readdir, readFile, rename, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { leseBeat, leseKey } from '../src/lib/modell.ts';
import { EINSTELLUNGEN, leseEinstellungen } from '../src/lib/schriften.ts';
import type { Inhalt } from '../src/lib/tresor.ts';
import { anzeigename, BEAT, elternpfad, verbinde, type Eintrag, type Gesperrt } from '../src/lib/pfade.ts';

const ORDNER_INFO = '_ordner.json';
const PAPIERKORB = '.papierkorb';
/** Fremde Songs, Beats und Fills erscheinen öffentlich nur als Liste. Sie liegt in Git, die Noten nicht (siehe .gitignore). */
const LISTE = '_platzhalter.json';
/** Pfade der eigenen Stücke. Nur was hier steht, wird mit Noten veröffentlicht. */
const EIGENE = '_eigene.json';
type Platzhalter = Gesperrt & { pfad: string };
/** Diese Dateien gehören zur Library selbst, sie lassen sich weder verschieben noch löschen. */
const FEST = ['key.json', EINSTELLUNGEN];

export class Fehler extends Error {
  status: number;
  constructor(status: number, text: string) { super(text); this.status = status; }
}

/** Alle Dateizugriffe der Library. Kein Pfad kann aus dem Ordner hinausführen. */
export class Library {
  private wurzel: string;
  constructor(wurzel: string) { this.wurzel = wurzel; }

  ort(pfad: string): string {
    if (typeof pfad !== 'string') throw new Fehler(400, 'Pfad fehlt');
    const teile = pfad === '' ? [] : pfad.split('/');
    if (teile.some((t) => !t || t.startsWith('.') || t.startsWith('_') || /[\\\0]/.test(t))) throw new Fehler(400, `Ungültiger Pfad: ${pfad}`);
    return path.join(this.wurzel, ...teile);
  }

  private async reihenfolge(pfad: string): Promise<string[]> {
    try {
      const info = JSON.parse(await readFile(path.join(this.ort(pfad), ORDNER_INFO), 'utf8'));
      return Array.isArray(info.reihenfolge) ? info.reihenfolge : [];
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw new Fehler(500, `${verbinde(pfad, ORDNER_INFO)} ist nicht lesbar: ${(e as Error).message}`);
    }
  }

  async setzeReihenfolge(pfad: string, reihenfolge: string[]) {
    if (!Array.isArray(reihenfolge) || reihenfolge.some((r) => typeof r !== 'string')) throw new Fehler(400, 'Reihenfolge fehlt');
    await writeFile(path.join(this.ort(pfad), ORDNER_INFO), `${JSON.stringify({ reihenfolge }, null, 2)}\n`);
  }

  async baum(pfad = ''): Promise<Eintrag[]> {
    const [inhalt, folge] = await Promise.all([readdir(this.ort(pfad), { withFileTypes: true }), this.reihenfolge(pfad)]);
    const eintraege = await Promise.all(inhalt.map(async (d): Promise<Eintrag | null> => {
      if (/^[._]/.test(d.name)) return null;
      const basis = { name: anzeigename(d.name), datei: d.name, pfad: verbinde(pfad, d.name) };
      if (d.isDirectory()) return { art: 'ordner', ...basis, kinder: await this.baum(basis.pfad) };
      if (d.name.endsWith(BEAT)) return { art: 'beat', ...basis };
      if (/\.pdf$/i.test(d.name)) return { art: 'pdf', ...basis };
      return null;
    }));
    // Unterkapitel stehen immer alphabetisch, von Hand ordnen lassen sich die obersten Kapitel und was darin liegt.
    const platz = (e: Eintrag) => {
      if (pfad && e.art === 'ordner') return -1;
      const i = folge.indexOf(e.datei);
      return i < 0 ? Infinity : i;
    };
    return eintraege.filter((e) => e !== null).sort((a, b) =>
      (platz(a) === platz(b) ? a.name.localeCompare(b.name, 'de', { numeric: true }) : platz(a) - platz(b)));
  }

  private async gibtEs(pfad: string) {
    return stat(this.ort(pfad)).catch(() => null);
  }

  /** Schreibt Beat, Key oder Einstellungen. Nur gültige Dateien kommen auf die Platte. */
  async schreibe(pfad: string, inhalt: string, neu: boolean) {
    if (!FEST.includes(pfad) && !pfad.endsWith(BEAT)) throw new Fehler(400, 'Nur Beats, der Key und die Einstellungen lassen sich schreiben');
    try {
      const daten = JSON.parse(inhalt);
      if (pfad === 'key.json') leseKey(daten); else if (pfad === EINSTELLUNGEN) leseEinstellungen(daten); else leseBeat(daten);
    } catch (e) {
      throw new Fehler(400, `Nicht gespeichert: ${(e as Error).message}`);
    }
    await this.lege(pfad, inhalt, neu);
  }

  async lege(pfad: string, inhalt: string | Uint8Array, neu: boolean) {
    try {
      await writeFile(this.ort(pfad), inhalt, { flag: neu ? 'wx' : 'w' });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'EEXIST') throw new Fehler(409, `«${anzeigename(path.basename(pfad))}» gibt es hier schon`);
      throw e;
    }
  }

  async neuerOrdner(pfad: string) {
    if (!pfad) throw new Fehler(400, 'Name fehlt');
    if (await this.gibtEs(pfad)) throw new Fehler(409, `«${path.basename(pfad)}» gibt es hier schon`);
    await mkdir(this.ort(pfad));
  }

  async verschiebe(von: string, nach: string) {
    if (!von || !nach || FEST.includes(von)) throw new Fehler(400, 'Das lässt sich nicht verschieben');
    if (von === nach) return;
    if (nach.startsWith(`${von}/`)) throw new Fehler(400, 'Ein Ordner kann nicht in sich selbst verschoben werden');
    const alt = await this.gibtEs(von);
    if (!alt) throw new Fehler(404, `«${von}» gibt es nicht mehr`);
    // Nur Gross-/Kleinschreibung geändert: Auf dem Mac ist das dieselbe Datei, also erlaubt.
    const ziel = await this.gibtEs(nach);
    if (ziel && ziel.ino !== alt.ino) throw new Fehler(409, `«${anzeigename(path.basename(nach))}» gibt es dort schon`);
    await rename(this.ort(von), this.ort(nach));
    const [altOrdner, neuOrdner] = [elternpfad(von), elternpfad(nach)];
    const folge = await this.reihenfolge(altOrdner);
    const i = folge.indexOf(path.basename(von));
    if (i >= 0) {
      folge.splice(i, 1, ...(altOrdner === neuOrdner ? [path.basename(nach)] : []));
      await this.setzeReihenfolge(altOrdner, folge);
    }
  }

  /** Löscht nichts endgültig, sondern legt es nach library/.papierkorb/. */
  async wegwerfen(pfad: string) {
    if (!pfad || FEST.includes(pfad)) throw new Fehler(400, 'Das lässt sich nicht löschen');
    if (!(await this.gibtEs(pfad))) throw new Fehler(404, `«${pfad}» gibt es nicht mehr`);
    const korb = path.join(this.wurzel, PAPIERKORB, new Date().toISOString().replace(/[:.]/g, '-'));
    await mkdir(korb, { recursive: true });
    await rename(this.ort(pfad), path.join(korb, path.basename(pfad)));
  }

  private async liste<T>(datei: string): Promise<T[]> {
    try { return JSON.parse(await readFile(path.join(this.wurzel, datei), 'utf8')); }
    catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw e;
    }
  }

  /** Alle Beats, die nicht ausdrücklich eigene sind, in der Reihenfolge der Library. Ein kaputter Beat bricht ab. */
  private async fremde(eintraege: Eintrag[], eigene: Set<string>): Promise<Platzhalter[]> {
    const liste: Platzhalter[] = [];
    for (const e of eintraege) {
      if (e.kinder) liste.push(...await this.fremde(e.kinder, eigene));
      if (e.art !== 'beat') continue;
      try {
        const { song, takte } = leseBeat(JSON.parse(await readFile(this.ort(e.pfad), 'utf8')));
        const angaben = song && { interpret: song.interpret, tempo: song.tempo, drummer: song.drummer };
        if (!eigene.has(e.pfad)) liste.push({ pfad: e.pfad, ...angaben, takte });
      } catch (f) { throw new Error(`library/${e.pfad}: ${(f as Error).message}`); }
    }
    return liste;
  }

  /** Schreibt die öffentliche Liste: als Daten für die Seite und lesbar für alle, die das Projekt auf GitHub ansehen. */
  async schreibeListe(): Promise<{ eigene: string[]; platzhalter: string[] }> {
    const eigene = await this.liste<string>(EIGENE);
    const fremde = await this.fremde(await this.baum(), new Set(eigene));
    const zelle = (t: string | number = '') => String(t).replace(/[\\|<>[\]*_`]/g, '\\$&').replace(/\s+/g, ' ');
    const zeilen = fremde.map((s) => `| ${[elternpfad(s.pfad).split('/').join(' / '), anzeigename(path.basename(s.pfad)), s.interpret, s.drummer, s.tempo, s.takte].map(zelle).join(' | ')} |`);
    await writeFile(path.join(this.wurzel, LISTE), `${JSON.stringify(fremde, null, 2)}\n`);
    await writeFile(path.join(this.wurzel, 'README.md'), [
      '# Library', '', 'An diesen Stücken arbeite ich. Ihre Noten sind wegen des Urheberrechts nicht öffentlich, eigene Beats und Fills liegen in den Ordnern.', '',
      '| Kapitel | Titel | Interpret | Drummer | Tempo | Takte |', '|---|---|---|---|---|---|', ...zeilen, '',
    ].join('\n'));
    return { eigene, platzhalter: fremde.map((s) => s.pfad) };
  }

  /** Alle Beats mit Noten, wie die Seite sie nach dem Entsperren braucht. */
  async inhalt(): Promise<Inhalt> {
    const beats: Inhalt['beats'] = {};
    const nurBeats = async (eintraege: Eintrag[]): Promise<Eintrag[]> => {
      const liste: Eintrag[] = [];
      for (const e of eintraege) {
        if (e.kinder) liste.push({ ...e, kinder: await nurBeats(e.kinder) });
        if (e.art !== 'beat') continue;
        beats[e.pfad] = JSON.parse(await readFile(this.ort(e.pfad), 'utf8'));
        liste.push(e);
      }
      return liste;
    };
    return { baum: await nurBeats(await this.baum()), beats };
  }

  /**
   * Für GitHub Pages: prüft alles und kopiert die Library samt Inhaltsverzeichnis. Mit Noten kommen nur eigene Stücke mit,
   * auch wenn andere auf der Platte liegen. An deren Stelle steht, was in der Liste steht.
   */
  async veroeffentliche(ziel: string) {
    const eigene = new Set(await this.liste<string>(EIGENE));
    const alles = await this.baum();
    await this.fremde(alles, eigene);
    const offen = (eintraege: Eintrag[]): Eintrag[] => eintraege.filter((e) => e.kinder || eigene.has(e.pfad))
      .map((e) => (e.kinder ? { ...e, kinder: offen(e.kinder) } : e));
    const baum = offen(alles);
    for (const { pfad, ...gesperrt } of await this.liste<Platzhalter>(LISTE)) {
      let ebene = baum, ort = '';
      for (const datei of elternpfad(pfad).split('/').filter(Boolean)) {
        ort = verbinde(ort, datei);
        let ordner = ebene.find((e) => e.pfad === ort);
        if (!ordner) ebene.push(ordner = { art: 'ordner', name: anzeigename(datei), datei, pfad: ort, kinder: [] });
        ebene = ordner.kinder!;
      }
      const datei = path.basename(pfad);
      ebene.push({ art: 'beat', name: anzeigename(datei), datei, pfad, gesperrt });
    }
    for (const pfad of [...FEST, ...eigene]) {
      if (await this.gibtEs(pfad)) await cp(this.ort(pfad), path.join(ziel, 'library', pfad));
    }
    await cp(path.join(this.wurzel, '_privat.json'), path.join(ziel, 'privat.json')).catch((e) => { if (e.code !== 'ENOENT') throw e; });
    await writeFile(path.join(ziel, 'library-index.json'), JSON.stringify(baum));
  }
}
